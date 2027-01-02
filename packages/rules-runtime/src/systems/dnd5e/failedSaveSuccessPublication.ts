import type { AuthoredPublicationDocument } from '@artificer-toolkit/schema/api/authoredPublication'
import type { CreatureAuthoredDto } from '@artificer-toolkit/schema/subjects/creature'
import type { ChargeUseDto } from '@artificer-toolkit/schema/shared/charge'
import type { ModifierGrantDto } from '@artificer-toolkit/schema/grants/modifier'
import { getValueAtPath } from '@artificer-toolkit/shared/utils'

import { normalizeCharacterGrantRestrictions } from '../../character/characterGrantFoldRestrictionFacts.js'
import type { FailedSavePublicationAdapter } from '../../encounterFailedSaveSuccesses.js'
import { resolveFeatureUseMaximum } from './encounterActorPolicy.js'
import { DND5E_SYSTEM_ID } from './identity.js'
import { DND5E_ACTION_CONDITION_KINDS } from './modifierApplicability.js'

type Path = (string | number)[]
type RestrictionCondition = ReturnType<
  typeof normalizeCharacterGrantRestrictions
>[number]['conditions'][number]

/** The collections whose records hold grants for as long as their holder has them. */
const HOLDER_COLLECTIONS: ReadonlySet<string | number> = new Set([
  'features',
  'options',
  'ancestry'
])

/** Conditions about an attack or the Scene, which like the action's own a failed save does not have to read. */
const NOT_READ_BY_A_SAVE: ReadonlySet<RestrictionCondition['kind']> = new Set([
  'ENEMY_NEAR_TARGET',
  'TARGET_HAS_NOT_TAKEN_TURN',
  'HOLDER_IN_BRIGHT_LIGHT'
])

/**
 * Why a document may not publish a grant that turns a failed save into a success: where it would never
 * be offered, because its holder has no uses to spend, its restriction cannot hold when a save fails,
 * or nothing reads it there. `itemCharges` are an item's own or inherited ones.
 */
function failedSaveSuccessRefusals(
  subject: AuthoredPublicationDocument,
  itemCharges?: ChargeUseDto
): ReturnType<FailedSavePublicationAdapter['refusals']> {
  return grantPaths(subject.document).flatMap((path) => {
    const grant = getValueAtPath(subject.document, path) as ModifierGrantDto
    const refuse = (field: string, message: string) => [
      { code: 'custom' as const, path: [...path, field], message }
    ]
    const holder = holderPath(subject, path)
    if (!holder)
      return refuse(
        'valueDomainCode',
        'Only a feature, feat or item can turn a failed save into a success, because it spends one of their uses.'
      )
    const uses = missingUses(subject, holder, itemCharges)
    if (uses) return refuse('valueDomainCode', uses)
    if (grant.scope !== 'GLOBAL')
      return refuse('scope', 'Turning a failed save into a success needs the Global scope.')
    if (!restrictionsCanHold(subject.subjectKind, grant))
      return refuse(
        'restrictions',
        'This restriction never holds when a save fails, so the choice would never be offered.'
      )
    return []
  })
}

export const dnd5eFailedSavePublicationAdapter: FailedSavePublicationAdapter = {
  gameSystemId: DND5E_SYSTEM_ID,
  refusals: failedSaveSuccessRefusals
}

/** Where the document writes the grant, wherever that is. */
function grantPaths(value: unknown, path: Path = []): Path[] {
  if (typeof value !== 'object' || value === null) return []
  if ('valueDomainCode' in value && value.valueDomainCode === 'FAILED_SAVE_SUCCESS') return [path]
  return Array.isArray(value)
    ? value.flatMap((entry, index) => grantPaths(entry, [...path, index]))
    : Object.entries(value).flatMap(([key, entry]) => grantPaths(entry, [...path, key]))
}

/** The record that holds the grant; null for one an effect applies or a kind that makes no saves. */
function holderPath({ subjectKind }: AuthoredPublicationDocument, path: Path): Path | null {
  if (subjectKind === 'SPELL' || subjectKind === 'VEHICLE') return null
  const root = subjectKind === 'EQUIPMENT' && path.length === 2 && path[0] === 'modifiers'
  const holder = path.slice(0, root ? 0 : -3)
  const held = root || (path.at(-3) === 'grants' && path.at(-2) === 'modifiers')
  return held && holder.every((key) => typeof key === 'number' || HOLDER_COLLECTIONS.has(key))
    ? holder
    : null
}

/** Why the holder has no use to spend, or null when it has. */
function missingUses(
  subject: AuthoredPublicationDocument,
  holder: Path,
  itemCharges: ChargeUseDto | undefined
): string | null {
  const isItem = subject.subjectKind === 'EQUIPMENT'
  const isOption = holder.at(-2) === 'options'
  if (isOption && (isItem || subject.subjectKind === 'CREATURE'))
    return 'Put this on the feature itself: an option of an item or creature feature is never offered.'
  const charges =
    isItem && holder.length === 0
      ? itemCharges
      : (getValueAtPath(subject.document, [...holder, 'charges']) as ChargeUseDto | undefined)
  const name = holderName(subject, holder)
  if (!charges) return `${name} needs uses: turning a failed save into a success spends one.`
  if (charges.limitKind === 'SOURCE_CHARGES' && !(isItem && itemCharges))
    return `${name} spends its item's charges, but there are none.`
  if (subject.subjectKind === 'CREATURE' && !hasCreatureUses(subject.document, charges))
    return `${name} needs at least one use, from a fixed amount, an ability modifier or its proficiency bonus.`
  return null
}

/** The lowest proficiency bonus a challenge rating gives: one use is enough, so more changes nothing. */
const LOWEST_PROFICIENCY_BONUS = 2

const hasCreatureUses = (
  { abilityScores, challengeRatingId }: CreatureAuthoredDto,
  charges: ChargeUseDto
) =>
  (resolveFeatureUseMaximum(charges, {
    abilityScores,
    proficiencyBonus: challengeRatingId ? LOWEST_PROFICIENCY_BONUS : undefined
  }) ?? 0) > 0

function holderName({ subjectKind }: AuthoredPublicationDocument, holder: Path): string {
  const position = holder.at(-1)
  if (typeof position !== 'number') return subjectKind === 'FEAT' ? 'This feat' : 'This item'
  return `${holder.at(-2) === 'options' ? 'Option' : 'Feature'} ${position + 1}`
}

/** Whether every alternative of the grant's restriction could hold for its holder when a save fails. */
function restrictionsCanHold(
  subjectKind: AuthoredPublicationDocument['subjectKind'],
  { restrictions }: ModifierGrantDto
): boolean {
  const holderKind = subjectKind === 'CREATURE' ? 'CREATURE' : 'CHARACTER'
  return (
    !restrictions?.groups.some(({ contexts }) =>
      contexts.some(({ subject }) => subject === 'RESOURCE')
    ) &&
    normalizeCharacterGrantRestrictions(restrictions).every(({ conditions }) =>
      conditions.every(
        ({ kind, requiredIds }) =>
          !DND5E_ACTION_CONDITION_KINDS.has(kind) &&
          !NOT_READ_BY_A_SAVE.has(kind) &&
          (kind !== 'HOLDER_KIND' || requiredIds.includes(holderKind)) &&
          (kind !== 'SOURCE_STATE' || subjectKind === 'EQUIPMENT')
      )
    )
  )
}

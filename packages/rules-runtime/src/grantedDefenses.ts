import type {
  CharacterGrantFoldModifier,
  CharacterGrantFoldOutput,
  GrantSourceQualifier
} from '@artificer-toolkit/schema/api/characterGrantFoldRules'
import { grantSourceQualifierKey } from '@artificer-toolkit/schema/api/characterGrantFoldRules'
import {
  sortCharacterTargetDefenses,
  sortSourceDefenses
} from '@artificer-toolkit/schema/api/characterRules'
import type { DamageDefenseKind } from '@artificer-toolkit/shared/core'

import {
  hasHolderStateRestriction,
  holderStateSourceQualifier,
  sourceQualifierAdmits,
  type EncounterHolderState,
  type GrantSource,
  type ModifierRestrictions
} from './grantRestrictions.js'

/** A damage defense its holder has against every source. */
export type DamageDefense = {
  kind: DamageDefenseKind
  damageTypeId: string
  /** Applies only to damage from actions owned by this authored content; absent or empty: any. */
  sourceEffectIds?: string[]
}

/** A damage defense such as "slashing from nonmagical attacks", decided where the damage is dealt. */
export type SourceDamageDefense = DamageDefense & { sourceQualifier: GrantSourceQualifier }

/** A modifier its holder has, with the restrictions nothing has decided yet. */
export type HeldGrant<
  Modifier extends Pick<
    CharacterGrantFoldModifier,
    'modifierKind' | 'valueDomainCode' | 'scope' | 'payload'
  > = Pick<
    CharacterGrantFoldModifier,
    'modifierKind' | 'valueDomainCode' | 'scope' | 'payload' | 'restrictions'
  >
> = { modifier: Modifier; restrictions: ModifierRestrictions }

type FoldedModifier = CharacterGrantFoldOutput['modifiers'][number]

/** A folded modifier as a held grant: what the fold could not decide is what remains of it. */
export const foldedGrant = (modifier: FoldedModifier): HeldGrant<FoldedModifier> => ({
  modifier,
  restrictions: modifier.deferredRequirements
})

const DEFENSE_KIND_BY_DOMAIN: Readonly<Record<string, DamageDefenseKind>> = {
  DAMAGE_RESISTANCE: 'RESISTANCE',
  DAMAGE_IMMUNITY: 'IMMUNITY',
  DAMAGE_VULNERABILITY: 'VULNERABILITY'
}

export const isDamageDefenseDomain = (valueDomainCode: string): boolean =>
  Object.hasOwn(DEFENSE_KIND_BY_DOMAIN, valueDomainCode)

/** The condition types a condition immunity names; empty for any other modifier. */
export function immuneConditionTypeIds(
  modifier: Pick<CharacterGrantFoldModifier, 'valueDomainCode' | 'payload'>
): readonly string[] {
  return modifier.valueDomainCode === 'CONDITION_IMMUNITY' &&
    modifier.payload !== undefined &&
    'conditionTypeIds' in modifier.payload
    ? modifier.payload.conditionTypeIds.filter((id) => id.trim() !== '')
    : []
}

/** The magic schools a spell school immunity names; empty for any other modifier. */
const immuneMagicSchoolIds = ({
  valueDomainCode,
  payload
}: Pick<CharacterGrantFoldModifier, 'valueDomainCode' | 'payload'>): readonly string[] =>
  valueDomainCode === 'SPELL_SCHOOL_IMMUNITY' && payload !== undefined && 'magicSchoolId' in payload
    ? [payload.magicSchoolId].filter((id) => id.trim() !== '')
    : []

/** The damage defenses a modifier names, one for each of its damage types. */
function namedDamageDefenses({
  valueDomainCode,
  payload
}: HeldGrant['modifier'] | FoldedModifier): DamageDefense[] {
  const kind = DEFENSE_KIND_BY_DOMAIN[valueDomainCode]
  if (!kind || payload === undefined || !('damageTypeIds' in payload)) return []
  const sourceEffectIds = [
    ...new Set(
      ('sourceEffectIds' in payload ? (payload.sourceEffectIds ?? []) : []).filter(
        (id) => id.trim() !== ''
      )
    )
  ].sort()
  return payload.damageTypeIds
    .filter((id) => id.trim() !== '')
    .map((damageTypeId) => ({
      kind,
      damageTypeId,
      ...(sourceEffectIds.length > 0 && { sourceEffectIds })
    }))
}

export const defenseKey = ({ kind, damageTypeId, sourceEffectIds }: DamageDefense): string =>
  `${kind}:${damageTypeId}:${(sourceEffectIds ?? []).join(',')}`

const sourceDefenseKey = (defense: SourceDamageDefense): string =>
  `${defenseKey(defense)}:${grantSourceQualifierKey(defense.sourceQualifier)}`

/**
 * The damage defenses and the condition and spell school immunities a holder's grants add and remove, in the order they
 * are given, whoever holds them. A grant applies when the restrictions `holderState` can decide
 * hold; one that still asks about its source goes to `sourceDefenses` with what it asks
 * (`damageDefensesAgainstSource`), and a condition immunity that does is left to
 * `encounterSourceConditionImmunities`. `describe` adds what the caller keeps of the granting
 * modifier, and `held` is what the holder has before its grants.
 */
export function foldGrantedDefenses<Grant extends HeldGrant, Description extends object>(input: {
  grants: readonly Grant[]
  holderState: Partial<EncounterHolderState>
  describe: (modifier: Grant['modifier']) => Description
  held?: {
    defenses: readonly (DamageDefense & Description)[]
    sourceDefenses: readonly (SourceDamageDefense & Description)[]
    conditionImmunityIds: readonly string[]
    spellSchoolImmunityIds: readonly string[]
  }
}): {
  defenses: (DamageDefense & Description)[]
  sourceDefenses: (SourceDamageDefense & Description)[]
  conditionImmunityIds: string[]
  spellSchoolImmunityIds: string[]
} {
  const { held } = input
  const defenses = new Map(held?.defenses.map((defense) => [defenseKey(defense), defense]))
  const sourceDefenses = new Map(
    held?.sourceDefenses.map((defense) => [sourceDefenseKey(defense), defense])
  )
  const conditionImmunityIds = new Set(held?.conditionImmunityIds)
  const spellSchoolImmunityIds = new Set(held?.spellSchoolImmunityIds)
  for (const { modifier, restrictions } of input.grants) {
    const adding = modifier.modifierKind === 'ADD_OPTION'
    if ((!adding && modifier.modifierKind !== 'REMOVE_OPTION') || modifier.scope !== 'GLOBAL')
      continue
    const named = namedDamageDefenses(modifier)
    const conditionIds = immuneConditionTypeIds(modifier)
    const schoolIds = immuneMagicSchoolIds(modifier)
    if (named.length + conditionIds.length + schoolIds.length === 0) continue
    const sourceQualifier = holderStateSourceQualifier(restrictions, input.holderState)
    if (sourceQualifier === null) continue
    if (sourceQualifier.length === 0)
      for (const [immunityIds, ids] of [
        [conditionImmunityIds, conditionIds],
        [spellSchoolImmunityIds, schoolIds]
      ] as const)
        for (const id of ids)
          if (adding) immunityIds.add(id)
          else immunityIds.delete(id)
    for (const defense of named) {
      const described = { ...defense, ...input.describe(modifier) }
      if (sourceQualifier.length === 0) {
        if (adding) defenses.set(defenseKey(defense), described)
        else defenses.delete(defenseKey(defense))
        continue
      }
      const limited = { ...described, sourceQualifier }
      if (adding) sourceDefenses.set(sourceDefenseKey(limited), limited)
      else sourceDefenses.delete(sourceDefenseKey(limited))
    }
  }
  return {
    defenses: sortCharacterTargetDefenses([...defenses.values()]),
    sourceDefenses: sortSourceDefenses([...sourceDefenses.values()]),
    conditionImmunityIds: [...conditionImmunityIds],
    spellSchoolImmunityIds: [...spellSchoolImmunityIds]
  }
}

/** The grants whose damage defense the holder's state decides (Ring of the Split Mind). */
const holderStateDefenseGrants = <Grant extends HeldGrant>(grants: readonly Grant[]): Grant[] =>
  grants.filter(
    ({ modifier, restrictions }) =>
      modifier.modifierKind === 'ADD_OPTION' &&
      isDamageDefenseDomain(modifier.valueDomainCode) &&
      hasHolderStateRestriction(restrictions)
  )

/** Whether a holder's grants carry a damage defense its state decides. */
export const hasHolderStateDefenses = (grants: readonly HeldGrant[]): boolean =>
  holderStateDefenseGrants(grants).length > 0

/**
 * A holder's defenses with those its state decides added while their restrictions hold now. The
 * state is not known when the holder is built, so this is their only path; a defense the holder
 * already has keeps its entry.
 */
export function withHolderStateDefenses(
  held: {
    defenses: readonly DamageDefense[]
    sourceDefenses: readonly SourceDamageDefense[]
  },
  grants: readonly HeldGrant[],
  holderState: EncounterHolderState
): { defenses: readonly DamageDefense[]; sourceDefenses: readonly SourceDamageDefense[] } {
  const added = foldGrantedDefenses({
    grants: holderStateDefenseGrants(grants),
    holderState,
    describe: () => ({})
  })
  const defenseKeys = new Set(held.defenses.map(defenseKey))
  const sourceDefenseKeys = new Set(held.sourceDefenses.map(sourceDefenseKey))
  return {
    defenses: [
      ...held.defenses,
      ...added.defenses.filter((defense) => !defenseKeys.has(defenseKey(defense)))
    ],
    sourceDefenses: [
      ...held.sourceDefenses,
      ...added.sourceDefenses.filter((defense) => !sourceDefenseKeys.has(sourceDefenseKey(defense)))
    ]
  }
}

/**
 * The defenses one damage roll meets. A restriction on a defense means attacks only, whichever way it
 * points: damage that is not from an attack (`fromAttack` false) meets no defense that asks for an
 * attack trait, not even its absence. A defense limited to authored content (`sourceEffectIds`)
 * applies only to damage from an action that content owns (`sourceContentId`).
 */
export function damageDefensesAgainstSource(input: {
  defenses: readonly DamageDefense[]
  sourceDefenses: readonly SourceDamageDefense[]
  source: GrantSource
  fromAttack: boolean
  sourceContentId: string | null
}): { kind: DamageDefenseKind; damageTypeId: string }[] {
  const admitted = input.sourceDefenses.filter(({ sourceQualifier }) => {
    const decidable = input.fromAttack
      ? sourceQualifier
      : sourceQualifier.filter((group) => group.every(({ kind }) => kind !== 'SOURCE_TRAIT'))
    return decidable.length > 0 && sourceQualifierAdmits(decidable, input.source)
  })
  return [
    ...new Map(
      [...input.defenses, ...admitted]
        .filter(
          ({ sourceEffectIds }) =>
            !sourceEffectIds?.length ||
            (input.sourceContentId !== null && sourceEffectIds.includes(input.sourceContentId))
        )
        .map(
          ({ kind, damageTypeId }) => [`${kind}:${damageTypeId}`, { kind, damageTypeId }] as const
        )
    ).values()
  ]
}

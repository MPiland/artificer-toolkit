import type {
  CharacterRulePolicyInput,
  CharacterRulePolicyOutput
} from '@artificer-toolkit/schema/api/characterRules'
import type { CharacterAuthored } from '@artificer-toolkit/shared/subjects/authored'

import { collectCharacterGrantOwners } from './builderEligibility.js'
import { characterBuilderSectionOfSource } from './builderPresentation.js'
import type { CharacterBuilderContext, CharacterFeatGiver } from './builderTypes.js'
import type { CharacterRuleRegistry } from './characterRuleContext.js'
import { listGrantedFeats, type CharacterChosenGrantOwner } from './chosenGrantChoiceResolver.js'
import { compileFeatPrerequisiteRuleFacts, meetsFeatPrerequisite } from './featPrerequisites.js'

/**
 * The Character with one root acquisition for each feat its sources grant, automatic or picked, and
 * nothing of a feat they no longer grant. Feats are followed outward from the other sources, so
 * feats that only grant each other hold nothing. A feat that is granted but absent from the
 * registry is reported in `missingFeatIds` and not acquired. `withheldPicks` are picked feats that
 * grant nothing yet; the picks themselves stay.
 */
export function withGrantedFeatAcquisitions(
  character: CharacterAuthored,
  registry: CharacterRuleRegistry,
  withheldPicks: ReadonlySet<string> = new Set()
): { character: CharacterAuthored; missingFeatIds: string[] } {
  const known = new Set((registry.feats ?? []).map((feat) => feat.id))
  let granted = new Set<string>()
  while (true) {
    const next = withFeats(character, granted, known)
    const taken = withoutFeatPicks(next, withheldPicks)
    const reached = collectCharacterGrantOwners(next, registry).flatMap((owner) =>
      listGrantedFeats(taken, owner).map(({ featId }) => featId)
    )
    const grown = new Set([...granted, ...reached])
    if (grown.size === granted.size)
      return { character: next, missingFeatIds: [...granted].filter((id) => !known.has(id)) }
    granted = grown
  }
}

/**
 * What gives each Feat first. A Feat given by another Feat follows it, so its choices belong to the
 * Builder section of the race, class or background the chain starts from.
 */
export function findFeatGivers(
  character: CharacterAuthored,
  owners: readonly CharacterChosenGrantOwner[]
): ReadonlyMap<string, CharacterFeatGiver> {
  const givers = new Map<string, CharacterFeatGiver>()
  let known: number
  do {
    known = givers.size
    for (const owner of owners) {
      const source = owner.recordSource
      if (source.kind === 'FEAT' && !givers.has(source.featId)) continue
      for (const { featId, choiceId } of listGrantedFeats(character, owner)) {
        if (givers.has(featId)) continue
        givers.set(featId, {
          source,
          featureId: owner.ownerFeatureId,
          choiceId,
          sectionId: characterBuilderSectionOfSource(source, givers)
        })
      }
    }
  } while (givers.size > known)
  return givers
}

function withFeats(
  character: CharacterAuthored,
  granted: ReadonlySet<string>,
  known: ReadonlySet<string>
): CharacterAuthored {
  const { intent } = character
  const dropped = new Set<string>()
  const kept = intent.featureAcquisitions.filter(({ id, source }) => {
    if (source.kind !== 'FEAT' || granted.has(source.featId)) return true
    dropped.add(id)
    return false
  })
  const rooted = new Set(
    kept.flatMap(({ featureId, source }) =>
      source.kind === 'FEAT' && source.featId === featureId ? [featureId] : []
    )
  )
  const chosenGrantSelections = intent.chosenGrantSelections?.filter(({ source }) =>
    source.kind === 'FEAT'
      ? granted.has(source.featId)
      : source.kind !== 'OPTION' || !dropped.has(source.acquiredParentId)
  )
  return {
    ...character,
    intent: {
      ...intent,
      featureAcquisitions: [
        ...kept,
        ...[...granted]
          .filter((featId) => known.has(featId) && !rooted.has(featId))
          .map((featId) => ({
            // Derived from the feat, so play state keyed by the acquisition survives a rebuild.
            id: `feat:${featId}`,
            featureId: featId,
            source: { kind: 'FEAT' as const, featId },
            timing: { kind: 'IMMEDIATE' as const }
          }))
      ],
      chosenGrantSelections: chosenGrantSelections?.length ? chosenGrantSelections : undefined
    }
  }
}

/**
 * The Character holding the feats it is granted, and the picks whose prerequisite it does not meet,
 * which grant nothing. Each pick is judged on the Character as it stands before the feat is taken,
 * so no feat meets its own prerequisite, while one already taken can meet another's.
 */
export async function settleGrantedFeats(
  character: CharacterAuthored,
  context: Pick<CharacterBuilderContext, 'catalog' | 'registry'>,
  evaluate: (
    character: CharacterAuthored,
    eligibilityFacets: CharacterRulePolicyInput['eligibilityFacets']
  ) => Promise<{ output: CharacterRulePolicyOutput }>
): Promise<{ character: CharacterAuthored; unmetPicks: ReadonlySet<string> }> {
  const { feats } = context.catalog
  const picked = new Set(
    (character.intent.chosenGrantSelections ?? []).flatMap((selection) => selection.targetIds)
  )
  const withheld = new Set(
    feats.filter((feat) => feat.prerequisites && picked.has(feat.id)).map((feat) => feat.id)
  )
  while (true) {
    const settled = withGrantedFeatAcquisitions(character, context.registry, withheld).character
    if (withheld.size === 0) return { character: settled, unmetPicks: withheld }
    const { output } = await evaluate(
      withoutFeatPicks(settled, withheld),
      compileFeatPrerequisiteRuleFacts(feats, withheld)
    )
    const eligibilityById = new Map(
      output.eligibilityFacets.map(({ evaluationId, passed }) => [evaluationId, passed])
    )
    const met = [...withheld].filter((featId) => meetsFeatPrerequisite(featId, eligibilityById))
    if (met.length === 0) return { character: settled, unmetPicks: withheld }
    for (const featId of met) withheld.delete(featId)
  }
}

export function withoutFeatPicks(
  character: CharacterAuthored,
  featIds: ReadonlySet<string>
): CharacterAuthored {
  if (featIds.size === 0) return character
  const chosenGrantSelections = character.intent.chosenGrantSelections?.flatMap((selection) => {
    const targetIds = selection.targetIds.filter((targetId) => !featIds.has(targetId))
    if (targetIds.length === selection.targetIds.length) return [selection]
    return targetIds.length ? [{ ...selection, targetIds }] : []
  })
  return {
    ...character,
    intent: {
      ...character.intent,
      chosenGrantSelections: chosenGrantSelections?.length ? chosenGrantSelections : undefined
    }
  }
}

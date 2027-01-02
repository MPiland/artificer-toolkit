import type { CharacterRulePolicyInput } from '@artificer-toolkit/schema/api/characterRules'
import { describePrerequisiteGroups, GRANT_KIND } from '@artificer-toolkit/shared/core'
import { compileCharacterEligibilityRuleFacts } from './characterEligibilityRuleFacts.js'
import type { CharacterBuilderFeatCatalogRecord } from './builderCatalog.js'
import type { CharacterBuilderChosenGrantChoice } from './chosenGrantChoiceResolver.js'
import type { CharacterBuilderContext } from './builderTypes.js'

const evaluationIdOf = (featId: string) => `feat-prerequisite:${featId}`

/** One eligibility facet per feat with a prerequisite, for the feats these choices offer. */
export function compileFeatPrerequisiteRuleFacts(
  feats: readonly CharacterBuilderFeatCatalogRecord[],
  choices: readonly CharacterBuilderChosenGrantChoice[]
): CharacterRulePolicyInput['eligibilityFacets'] {
  const offered = new Set(
    choices.flatMap((choice) =>
      choice.grantKind === GRANT_KIND.FEAT_GRANT ? choice.options.map(({ id }) => id) : []
    )
  )
  return feats.flatMap((feat) =>
    feat.prerequisites && offered.has(feat.id)
      ? [
          compileCharacterEligibilityRuleFacts({
            evaluationId: evaluationIdOf(feat.id),
            facet: feat.prerequisites
          })
        ]
      : []
  )
}

/** A feat whose prerequisite the Character does not meet stays listed, disabled with the reason. */
export function disableUnmetFeatOptions(
  choices: readonly CharacterBuilderChosenGrantChoice[],
  eligibilityById: ReadonlyMap<string, boolean>,
  context: Pick<CharacterBuilderContext, 'catalog' | 'registry'>
): CharacterBuilderChosenGrantChoice[] {
  const { catalog, registry } = context
  const names = new Map(
    [
      ...(registry.system?.abilities ?? []),
      ...(registry.system?.skills ?? []),
      ...(registry.system?.languages ?? []),
      ...catalog.races,
      ...catalog.classes,
      ...catalog.equipment,
      ...catalog.feats,
      ...catalog.spells,
      ...registry.features,
      ...registry.features.flatMap((feature) => feature.options ?? [])
    ].flatMap((row) => [
      [row.id, row.label] as const,
      ...('code' in row && typeof row.code === 'string' ? [[row.code, row.label] as const] : [])
    ])
  )
  const reasons = new Map(
    catalog.feats.flatMap((feat) => {
      if (eligibilityById.get(evaluationIdOf(feat.id)) !== false) return []
      const groups = describePrerequisiteGroups(feat.prerequisites, (id) => names.get(id))
      return [[feat.id, `Requires ${groups.join(', or ')}`] as const]
    })
  )
  return choices.map((choice) =>
    choice.grantKind === GRANT_KIND.FEAT_GRANT
      ? {
          ...choice,
          options: choice.options.map((option) => {
            const disabledReason = reasons.get(option.id)
            return disabledReason ? { ...option, disabled: true, disabledReason } : option
          })
        }
      : choice
  )
}

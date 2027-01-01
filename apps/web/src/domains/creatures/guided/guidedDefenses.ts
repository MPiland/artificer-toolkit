import type { FeatureDto } from '@artificer-toolkit/schema/features/feature'
import type { ModifierGrantDto } from '@artificer-toolkit/schema/grants/modifier'
import { isPrintedAsDefenses } from '@artificer-toolkit/shared/core'

/** The defenses Guided asks for, by the modifier that holds each answer. */
type GuidedDefense =
  | 'DAMAGE_VULNERABILITY'
  | 'DAMAGE_RESISTANCE'
  | 'DAMAGE_IMMUNITY'
  | 'CONDITION_IMMUNITY'

/** What an unrestricted defense modifier names; a restricted one is Advanced-only. */
function plainOptionIds(modifier: ModifierGrantDto, defense: GuidedDefense): string[] | null {
  const { payload, restrictions, valueDomainCode } = modifier
  if (valueDomainCode !== defense || restrictions?.groups.length || !payload) return null
  if ('damageTypeIds' in payload) return payload.damageTypeIds
  return 'conditionTypeIds' in payload ? payload.conditionTypeIds : null
}

/**
 * The features Guided keeps its defense answers in are those the stat block's defense lines print in
 * full. A feature that says or does more is the author's own, and its step lists it.
 */
export function splitGuidedDefenses(features: readonly FeatureDto[]) {
  return {
    defenses: features.filter(isPrintedAsDefenses),
    others: features.filter((feature) => !isPrintedAsDefenses(feature))
  }
}

/** The answer to one question: each option once. */
export function guidedDefenseIds(
  features: readonly FeatureDto[],
  defense: GuidedDefense
): string[] {
  return [
    ...new Set(
      splitGuidedDefenses(features).defenses.flatMap(({ grants }) =>
        (grants?.modifiers ?? []).flatMap((modifier) => plainOptionIds(modifier, defense) ?? [])
      )
    )
  ]
}

function defenseGrant(
  defense: GuidedDefense,
  optionIds: string[],
  order: number
): ModifierGrantDto {
  const common = {
    id: crypto.randomUUID(),
    grantKind: 'MODIFIER_GRANT',
    domain: {},
    modifierKind: 'ADD_OPTION',
    scope: 'GLOBAL',
    selectionKind: 'GRANTED',
    order
  } as const
  return defense === 'CONDITION_IMMUNITY'
    ? { ...common, valueDomainCode: defense, payload: { conditionTypeIds: optionIds } }
    : { ...common, valueDomainCode: defense, payload: { damageTypeIds: optionIds } }
}

/**
 * `features` with one unrestricted modifier for the answer, or none for an empty one. It goes in the
 * feature that already holds the defenses, or in a new one; restricted defenses are kept, and a
 * feature left without any is removed.
 */
export function withGuidedDefense(
  features: readonly FeatureDto[],
  defense: GuidedDefense,
  optionIds: string[]
): FeatureDto[] {
  const { defenses } = splitGuidedDefenses(features)
  const kept = features.flatMap((feature) => {
    if (!defenses.includes(feature)) return [feature]
    const modifiers = (feature.grants?.modifiers ?? []).filter(
      (modifier) => plainOptionIds(modifier, defense) === null
    )
    if (feature === defenses[0] && optionIds.length > 0)
      modifiers.push(
        defenseGrant(defense, optionIds, Math.max(-1, ...modifiers.map(({ order }) => order)) + 1)
      )
    return modifiers.length > 0 ? [{ ...feature, grants: { ...feature.grants, modifiers } }] : []
  })
  return defenses.length > 0 || optionIds.length === 0
    ? kept
    : [
        ...kept,
        {
          id: crypto.randomUUID(),
          label: 'Defenses',
          description: '',
          grants: { modifiers: [defenseGrant(defense, optionIds, 0)] },
          order: Math.max(0, ...kept.map(({ order }) => order)) + 1
        }
      ]
}

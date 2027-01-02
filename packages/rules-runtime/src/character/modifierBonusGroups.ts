import type { CharacterRulePolicyInput } from '@artificer-toolkit/schema/api/characterRules'
import { CHECK_PROFICIENCY_CODES, type CheckProficiencyCode } from '@artificer-toolkit/shared/core'
import { buildModifierDomainKey } from '@artificer-toolkit/shared/character'

type NumericBonus =
  CharacterRulePolicyInput['derivedBaseFacts']['abilities'][number]['bonuses'][number]

const NUMERIC_MODIFIER_KINDS = [
  'ABILITY_MODIFIER_BONUS',
  'BONUS',
  'OPTIONAL_ABILITY_MODIFIER_BONUS',
  'PENALTY',
  'SET_VALUE'
] as const

/** The modifier groups of one value domain and domain a derived statistic adds, one per numeric kind. */
export function modifierBonuses(
  valueDomainCode: string,
  domain: Record<string, string> & { proficiency?: CheckProficiencyCode } = {},
  includeSetValue = true
): NumericBonus[] {
  return NUMERIC_MODIFIER_KINDS.flatMap((modifierKind) => {
    if (!includeSetValue && modifierKind === 'SET_VALUE') return []
    const domainKey = buildModifierDomainKey(valueDomainCode, modifierKind, domain)
    return [
      {
        kind: 'MODIFIER_GROUP' as const,
        sourceId: domainKey,
        domainKey,
        ...(domain.proficiency && { proficiency: domain.proficiency }),
        operation: modifierKind === 'SET_VALUE' ? ('SET' as const) : ('ADD' as const)
      }
    ]
  })
}

/**
 * Every ability-check bonus group a check on `abilityId` can draw from: any check or this ability's,
 * each for checks of any proficiency or of the one it names. A check that names no ability draws only
 * from the groups for any check.
 */
export function abilityCheckBonuses(abilityId: string | null): NumericBonus[] {
  const scopes: Record<string, string>[] = [
    {},
    ...(abilityId === null ? [] : [{ ability: abilityId }])
  ]
  const gates = [{}, ...CHECK_PROFICIENCY_CODES.map((proficiency) => ({ proficiency }))]
  return scopes.flatMap((scope) =>
    gates.flatMap((gate) => modifierBonuses('ABILITY_CHECK', { ...scope, ...gate }, false))
  )
}

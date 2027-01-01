import {
  grantSourceQualifierKey,
  type GrantSourceQualifier
} from '@artificer-toolkit/schema/api/characterGrantFoldRules'
import { printRestrictedOptions, type AttackTraitRestriction } from '@artificer-toolkit/shared/core'

import type {
  CharacterRuleDefense,
  CharacterSheetRuleProjection
} from './characterSheetRuleProjection.js'

/** One line of the Sheet's defenses: a damage type, or all a limited defense covers. */
type SheetDefense = Pick<CharacterRuleDefense, 'kind' | 'source'> & {
  damageTypeIds: string[]
  label: string
}

/** The attack restriction a stat block has words for; null for one it has none for. */
function printableRestriction(qualifier: GrantSourceQualifier): AttackTraitRestriction | null {
  const [condition, ...rest] = qualifier.flat()
  return condition?.kind === 'SOURCE_TRAIT' && condition.mode === 'SELECTED' && rest.length === 0
    ? { constraint: condition.constraint, traits: condition.requiredIds }
    : null
}

/**
 * A Character's defenses as its Sheet lists them: each damage type it defends against from every
 * source, then each limited defense printed as a stat block prints it.
 */
export function sheetDefenses(
  { defenses, sourceDefenses }: Pick<CharacterSheetRuleProjection, 'defenses' | 'sourceDefenses'>,
  damageTypeLabel: (damageTypeId: string) => string
): SheetDefense[] {
  const limited = new Map<
    string,
    Omit<SheetDefense, 'label'> & { sourceQualifier: GrantSourceQualifier }
  >()
  for (const { kind, damageTypeId, source, sourceQualifier } of sourceDefenses) {
    const key = JSON.stringify([kind, source, grantSourceQualifierKey(sourceQualifier)])
    const line = limited.get(key)
    if (line) line.damageTypeIds.push(damageTypeId)
    else
      limited.set(key, {
        kind,
        damageTypeIds: [damageTypeId],
        sourceQualifier,
        ...(source && { source })
      })
  }
  return [
    ...defenses.map(({ kind, damageTypeId, source }) => ({
      kind,
      damageTypeIds: [damageTypeId],
      label: damageTypeLabel(damageTypeId),
      ...(source && { source })
    })),
    ...[...limited.values()].map(({ sourceQualifier, ...line }) => ({
      ...line,
      label: printRestrictedOptions(
        line.damageTypeIds.map(damageTypeLabel).sort(),
        printableRestriction(sourceQualifier)
      )
    }))
  ]
}

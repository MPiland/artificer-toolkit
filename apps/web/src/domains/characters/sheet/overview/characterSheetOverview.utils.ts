import type { CharacterSheetCommonDto } from '@artificer-toolkit/schema/api/characterSheetSlices'

export function formatHitDiceSummary(
  hitDice: CharacterSheetCommonDto['overview']['hitDice']
): string {
  if (!hitDice.length) return 'None'

  return hitDice.map((die) => `${die.remaining}/${die.total}d${die.die}`).join(', ')
}

export function formatProficiencyLevel(
  proficiency: CharacterSheetCommonDto['overview']['skills'][number]['proficiency']
): string {
  switch (proficiency) {
    case 'DOUBLE':
      return 'Expertise'
    case 'FULL':
      return 'Proficient'
    case 'HALF':
      return 'Half proficiency'
    default:
      return 'Not proficient'
  }
}

const PROFICIENCY_GROUPS = [
  { kind: 'ARMOR', label: 'Armor' },
  { kind: 'WEAPON', label: 'Weapons' },
  { kind: 'TOOL', label: 'Tools' },
  { kind: 'LANGUAGE', label: 'Languages' }
] as const

/** Groups proficiencies under the Armor, Weapons, Tools and Languages headings, omitting empty groups. */
export function groupProficiencies<T extends { kind: (typeof PROFICIENCY_GROUPS)[number]['kind'] }>(
  proficiencies: readonly T[]
) {
  return PROFICIENCY_GROUPS.map((group) => ({
    ...group,
    items: proficiencies.filter((proficiency) => proficiency.kind === group.kind)
  })).filter((group) => group.items.length)
}

export function formatProficiencySummaryLabel(
  proficiency: CharacterSheetCommonDto['reference']['proficiencies'][number]
): string {
  if (proficiency.kind === 'ARMOR') {
    return proficiency.label.replace(/\s+Armor$/i, '')
  }

  if (proficiency.kind === 'WEAPON') {
    return proficiency.label.replace(/\s+Weapons?$/i, '')
  }

  return proficiency.label
}

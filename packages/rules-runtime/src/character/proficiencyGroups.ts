import { PROFICIENCY_KIND } from '@artificer-toolkit/shared/core'

/** The Builder's proficiency groups, in display order. */
export const PROFICIENCY_GROUPS = [
  { category: 'ARMOR', label: 'Armor' },
  { category: 'WEAPONS', label: 'Weapons' },
  { category: 'TOOLS', label: 'Tools' },
  { category: 'SAVING_THROWS', label: 'Saving Throws' },
  { category: 'SKILLS', label: 'Skills' },
  { category: 'LANGUAGES', label: 'Languages' },
  { category: 'OTHER', label: 'Other' }
] as const

export type ProficiencyGroupCategory = (typeof PROFICIENCY_GROUPS)[number]['category']

/** The group a proficiency entry is shown in; equipment entries group by their equipment category. */
export function getProficiencyGroupCategory(
  proficiencyKind: string,
  equipmentCategory?: string | null
): ProficiencyGroupCategory {
  if (proficiencyKind === PROFICIENCY_KIND.SAVE_ABILITY) return 'SAVING_THROWS'
  if (proficiencyKind === PROFICIENCY_KIND.SKILL) return 'SKILLS'
  if (proficiencyKind === PROFICIENCY_KIND.LANGUAGE) return 'LANGUAGES'
  if (equipmentCategory === 'ARMOR' || equipmentCategory === 'SHIELD') return 'ARMOR'
  if (equipmentCategory === 'WEAPON') return 'WEAPONS'
  if (equipmentCategory === 'TOOL') return 'TOOLS'
  return 'OTHER'
}

/**
 * The one group a chosen proficiency grant is shown in, so its "Choose N" instruction and its
 * choice control land together: the grant's own equipment category, else its first listed item's.
 */
export function getChosenProficiencyGroupCategory(
  grant: { proficiencyKind: string; category?: string | null; equipmentIds?: readonly string[] },
  equipmentCategoryOf: (equipmentId: string) => string | null | undefined
): ProficiencyGroupCategory {
  const firstEquipmentId = grant.equipmentIds?.[0]
  return getProficiencyGroupCategory(
    grant.proficiencyKind,
    grant.category ?? (firstEquipmentId ? equipmentCategoryOf(firstEquipmentId) : undefined)
  )
}

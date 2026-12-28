import type { ProficiencyGrantDto } from '@artificer-toolkit/schema/grants/proficiency'

/** The part of a proficiency grant a Guided picker owns. */
export type GuidedProficiencyContent =
  | { authoringModeKind: 'SELECTED'; proficiencyKind: 'SKILL'; skillIds: string[] }
  | { authoringModeKind: 'SELECTED'; proficiencyKind: 'LANGUAGE'; languageIds: string[] }
  | {
      authoringModeKind: 'SELECTED'
      proficiencyKind: 'EQUIPMENT'
      equipmentIds: string[]
      category: string
    }
  | {
      authoringModeKind: 'ALL'
      proficiencyKind: 'SKILL' | 'LANGUAGE' | 'EQUIPMENT'
      category?: string
      selectionKind: 'CHOSEN'
      count: number
      selectionDuplicatePolicy: 'UNIQUE'
    }

/**
 * Rewrites the one grant a Guided picker edits and leaves every other grant as it was. `existing`
 * keeps its id, order and other authored fields; no `content` removes it.
 */
export function replaceGuidedProficiency(
  proficiencies: ProficiencyGrantDto[],
  existing: ProficiencyGrantDto | undefined,
  content: GuidedProficiencyContent | undefined
): ProficiencyGrantDto[] {
  const remaining = proficiencies.filter((grant) => grant !== existing)
  if (!content) return remaining
  const next: ProficiencyGrantDto = {
    ...(existing ?? {
      grantKind: 'PROFICIENCY_GRANT',
      id: crypto.randomUUID(),
      order: Math.max(0, ...proficiencies.map((grant) => grant.order)) + 1,
      selectionKind: 'GRANTED',
      scalingKind: 'NONE',
      level: 'FULL'
    }),
    ...content
  }
  return [...remaining, next]
}

export function isSelectedSkillGrant(grant: ProficiencyGrantDto) {
  return grant.proficiencyKind === 'SKILL' && grant.authoringModeKind === 'SELECTED'
}

import type { CharacterProficiencyLevelDto } from '@artificer-toolkit/schema/api/characterSheet'
import type { CheckProficiencyCode } from '@artificer-toolkit/shared/core'

/**
 * Whether an ability check adding `level` of proficiency is one a modifier covers. Half proficiency
 * is neither proficient nor not; a modifier that names neither covers every check.
 */
export function checkProficiencyHolds(
  required: CheckProficiencyCode | undefined,
  level: CharacterProficiencyLevelDto
): boolean {
  if (required === undefined) return true
  return required === 'NOT_PROFICIENT' ? level === 'NONE' : level === 'FULL' || level === 'DOUBLE'
}

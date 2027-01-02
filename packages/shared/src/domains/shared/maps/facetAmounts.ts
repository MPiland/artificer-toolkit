/** Predicates whose Min and Max amounts are plain numbers. */
export const NUMERIC_PREDICATE_CODES = [
  'SPELL_LEVEL',
  'HOLDER_CONCENTRATION_COUNT',
  'CHARACTER_LEVEL',
  'CLASS_LEVEL',
  'ABILITY_SCORE'
] as const

/** Proficiency predicates that compare a proficiency level. */
export const LEVELLED_PROFICIENCY_CODES = [
  'EQUIPMENT_PROFICIENCY',
  'SAVE_ABILITY_PROFICIENCY',
  'SKILL_PROFICIENCY',
  'LANGUAGE_PROFICIENCY'
] as const

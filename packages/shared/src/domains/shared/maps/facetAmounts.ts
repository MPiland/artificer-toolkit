import type { ConditionIfBuilder, Logic, NormalizeForAccess } from '#utils'
import type { PredicateConditionAuthored } from '#authored'

/** Predicates whose Min and Max amounts are plain numbers. */
const NUMERIC_PREDICATE_CODES = [
  'SPELL_LEVEL',
  'SAVING_THROW_DC',
  'ARMOR_CLASS',
  'HOLDER_CONCENTRATION_COUNT',
  'CHARACTER_LEVEL',
  'CLASS_LEVEL',
  'ABILITY_SCORE',
  'SAVING_THROW_ABILITY_BONUS'
] as const

/** When a facet predicate takes its Min or its Max amount. */
export function createFacetAmountShowIf(
  cond: ConditionIfBuilder<NormalizeForAccess<PredicateConditionAuthored>>,
  { and, or, not }: Logic
) {
  const local = cond.local()
  const predicateCode = local.field(['predicateCode'])

  return (field: 'min' | 'max') =>
    or([
      and([
        predicateCode.eq('RANGE'),
        or([
          and([
            local.field(['rangeKind']).contains(['DISTANCE']),
            local.field(['authoringModeKind']).eq('SELECTED')
          ]),
          local.field(['authoringModeKind']).eq('ALL')
        ])
      ]),
      and([
        predicateCode.eq('DURATION'),
        or([
          and([
            not(local.field(['durationKind']).onlyValues(['INSTANTANEOUS'])),
            // A "not equals" rule holds while its control is blank. A held value stays shown.
            or([not(local.field(['durationKind']).empty()), local.holds([field])]),
            local.field(['authoringModeKind']).eq('SELECTED')
          ]),
          local.field(['authoringModeKind']).eq('ALL')
        ])
      ]),
      ...NUMERIC_PREDICATE_CODES.map((code) => predicateCode.eq(code))
    ])
}

/** Proficiency predicates that compare a proficiency level. */
export const LEVELLED_PROFICIENCY_CODES = [
  'EQUIPMENT_PROFICIENCY',
  'SAVE_ABILITY_PROFICIENCY',
  'SKILL_PROFICIENCY',
  'LANGUAGE_PROFICIENCY'
] as const

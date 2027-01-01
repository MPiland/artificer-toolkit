import type {
  CharacterGrantFoldInput,
  CharacterGrantFoldRestriction
} from '@artificer-toolkit/schema/api/characterGrantFoldRules'

type ClassEntries = CharacterGrantFoldInput['base']['classes']

/** Whether a subclass the Character has stores one of the specializations the condition names. */
export function hasSubclassSpecialization(
  condition: Pick<
    CharacterGrantFoldRestriction[number]['conditions'][number],
    'mode' | 'requiredIds' | 'secondaryRequiredIds'
  >,
  classes: ClassEntries
): boolean {
  return classes.some(
    ({ subclassId, specializationId }) =>
      subclassId !== null &&
      (condition.requiredIds.length === 0 || condition.requiredIds.includes(subclassId)) &&
      specializationId !== null &&
      (condition.mode === 'ALL' || condition.secondaryRequiredIds.includes(specializationId))
  )
}

/** Whether a spell grant's restrictions hold: they ask only for a subclass specialization. */
export function subclassRestrictionsHold(
  restrictions: CharacterGrantFoldRestriction,
  classes: ClassEntries
): boolean {
  return (
    restrictions.length === 0 ||
    restrictions.some(({ conditions }) =>
      conditions.every(
        (condition) =>
          condition.kind === 'SUBCLASS_SPECIALIZATION' &&
          hasSubclassSpecialization(condition, classes) === (condition.constraint === 'INCLUDE')
      )
    )
  )
}

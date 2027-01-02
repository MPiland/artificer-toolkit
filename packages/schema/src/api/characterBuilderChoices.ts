/**
 * Ids of the choices a Character makes once, or once for each Class. Chosen grants, feature options
 * and Spell lists carry their own id in the Builder view.
 */
export const CHARACTER_BUILDER_CHOICE_ID = {
  NAME: 'name',
  RACE: 'race',
  ANCESTRY: 'ancestry',
  CLASSES: 'classes',
  BACKGROUND: 'background',
  ABILITIES: 'abilities',
  HIT_POINTS: 'hit-points',
  CLASS_EQUIPMENT: 'class-equipment',
  BACKGROUND_EQUIPMENT: 'background-equipment'
} as const

export const characterClassChoiceId = (classId: string) => `class:${classId}`
export const characterSubclassChoiceId = (classId: string) => `subclass:${classId}`
export const characterSpecializationChoiceId = (classId: string) => `specialization:${classId}`

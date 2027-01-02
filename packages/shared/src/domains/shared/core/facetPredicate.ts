import type {
  ActivationCode,
  CoreMeta,
  DamageDefenseBypassCode,
  EquipmentCategoryCode,
  EquipmentPropertyCode,
  MeasurementAuthored,
  ScalingAmountKind
} from '#core'
import { valuesOf, type EmptyObject, type Selectable } from '#utils'
import type { FACET_PLACES, FacetPlace } from './facetPlace.js'
import type { NodeSubjectCode } from './facetSubject.js'

export type PredicatePayloadByCode = {
  SUBCLASS_SPECIALIZATION: Selectable<{ specializationIds: string[] }>
  CONCENTRATION: EmptyObject
  RITUAL: EmptyObject
  SIZE: Selectable<{ sizes: string[] }>
  FEATURE_OBTAINED: {
    featureIds: string[]
  }
  OPTION_OBTAINED: {
    featureIds?: string[]
    optionIds: string[]
  }
  MAGIC_SCHOOL: Selectable<{ magicSchoolIds: string[] }>
  SPELL_LEVEL: {
    min: number
    max?: number
  }
  EQUIPMENT_CATEGORY: {
    category: EquipmentCategoryCode
  }
  EQUIPMENT_PROPERTY: Selectable<
    { properties: EquipmentPropertyCode[] },
    { category?: EquipmentCategoryCode }
  >
  SOLE_WIELDED_WEAPON: EmptyObject
  /**
   * The item is bound by a live active effect of its holder authored as one of `effectIds`
   * (Pact of the Blade).
   */
  BOUND_BY_EFFECT: {
    effectIds: string[]
  }
  ATTACK_ABILITY: {
    ability: string
  }
  /** The attack is made with this activation: the bonus action of an off-hand attack. */
  ATTACK_ACTIVATION: {
    activation: ActivationCode
  }
  /** The attack's net roll mode, a System `rollMode` code; `negated` matches every other mode. */
  ATTACK_ROLL_MODE: {
    rollMode: string
    negated?: boolean
  }
  /** Another creature hostile to the target, able to act, stands within `distance` of the target. */
  ENEMY_NEAR_TARGET: {
    distance: MeasurementAuthored
  }
  /** The target has not taken a turn in the Encounter yet: its Round-1 initiative turn is still to come. */
  TARGET_HAS_NOT_TAKEN_TURN: EmptyObject
  /** The attack's target is below its hit point maximum. */
  TARGET_BELOW_MAXIMUM_HIT_POINTS: EmptyObject
  /**
   * The attacker's latest voluntary move this turn closed its distance to the target by at least
   * `distance` (D164). On the grid that is a move of at least that far straight toward the target.
   */
  MOVED_TOWARD_TARGET: {
    distance: MeasurementAuthored
  }
  /**
   * The holder stands in bright light on its Scene. `requiresDaylight` narrows that to a Scene
   * lit by the sun (D189): daylight reaches the square and no darkness covers it.
   */
  HOLDER_IN_BRIGHT_LIGHT: {
    requiresDaylight: boolean
  }
  /** The saving throw being rolled is one made to keep Concentration. */
  CONCENTRATION_SAVE: EmptyObject
  /**
   * The damage behind a Concentration save exceeds `over` plus `perSpellLevel` times the level of
   * the spell whose Concentration is saved for.
   */
  CONCENTRATION_DAMAGE_OVER: {
    over: number
    perSpellLevel: number
  }
  EQUIPMENT_PROFICIENCY: Selectable<
    { equipmentIds: string[] },
    {
      category?: EquipmentCategoryCode
      properties?: EquipmentPropertyCode[]
      level: ScalingAmountKind
    }
  >
  EQUIPMENT_PROPERTY_PROFICIENCY: Selectable<
    { properties: EquipmentPropertyCode[] },
    { category?: EquipmentCategoryCode }
  >
  SAVE_ABILITY_PROFICIENCY: Selectable<{ abilities: string }, { level: ScalingAmountKind }>
  LANGUAGE_PROFICIENCY: Selectable<{ languageIds: string[] }, { level: ScalingAmountKind }>
  EQUIPMENT_EQUIPPED: Selectable<
    { equipmentIds: string[] },
    {
      category?: EquipmentCategoryCode
      properties?: EquipmentPropertyCode[]
    }
  >
  DAMAGE_TYPE: Selectable<{ damageTypeIds: string[] }>
  CAN_CAST_SPELL: EmptyObject
  CAN_ACT: EmptyObject
  SPEED_ABOVE_ZERO: EmptyObject
  FREE_HAND: EmptyObject
  /**
   * The holder has moved no more than `distance` this turn and/or no more than `maxSpeedFraction`
   * of its speed (both when both are given). Decided live in an Encounter.
   */
  TURN_MOVEMENT: {
    distance?: MeasurementAuthored
    maxSpeedFraction?: number
  }
  /**
   * The holder carries a live active effect authored as one of `effectIds` (while it rages).
   * Decided live in an Encounter.
   */
  HOLDER_ACTIVE_EFFECT: {
    effectIds: string[]
  }
  /**
   * The holder keeps `min` to `max` Concentrations now (the ring that gives vulnerability while two
   * are held). Decided live in an Encounter.
   */
  HOLDER_CONCENTRATION_COUNT: {
    min: number
    max?: number
  }
  /**
   * The holder took the Attack action this turn with a weapon that has every listed property
   * (any weapon when not selected), other than the item the requirement belongs to.
   */
  ATTACK_ACTION_OTHER_WEAPON: Selectable<{ properties: EquipmentPropertyCode[] }>
  CHARACTER_LEVEL: {
    min: number
    max?: number
  }
  CLASS_LEVEL: {
    classIds: string[]
    min: number
    max?: number
  }
  SPELL_OBTAINED: {
    spellIds: string[]
  }
  FEAT_OBTAINED: {
    featIds: string[]
  }
  HERITAGE: Selectable<{
    heritageIds: string[]
  }>
  SKILL_PROFICIENCY: Selectable<{ skillIds: string[] }, { level: ScalingAmountKind }>
  ABILITY_SCORE: {
    abilities: string
    min: number
    max?: number
  }
  WHILE_SOURCE_CARRIED: EmptyObject
  WHILE_SOURCE_EQUIPPED: EmptyObject
  WHILE_SOURCE_ATTUNED: EmptyObject
  CREATURE_TYPE: Selectable<{ creatureTypeIds: string[] }>
  SOURCE_CREATURE_TYPE: Selectable<{ creatureTypeIds: string[] }>
  SOURCE_TRAIT: Selectable<{ traits: DamageDefenseBypassCode[] }>
  CREATURE_SIZE: Selectable<{ sizes: string[] }>
  /** The attacked or saving creature holds one of the System's conditions (D247). */
  CREATURE_CONDITION: Selectable<{ conditionIds: string[] }>
}

type SelectablePredicateCode = {
  [C in PredicateCode]: PredicatePayloadByCode[C] extends Selectable<infer _Base, infer _Extra>
    ? C
    : never
}[PredicateCode]

export const SELECTABLE_PREDICATE_CODES = [
  'SUBCLASS_SPECIALIZATION',
  'SIZE',
  'MAGIC_SCHOOL',
  'EQUIPMENT_PROPERTY',
  'ATTACK_ACTION_OTHER_WEAPON',
  'EQUIPMENT_PROFICIENCY',
  'EQUIPMENT_PROPERTY_PROFICIENCY',
  'SAVE_ABILITY_PROFICIENCY',
  'LANGUAGE_PROFICIENCY',
  'EQUIPMENT_EQUIPPED',
  'DAMAGE_TYPE',
  'HERITAGE',
  'SKILL_PROFICIENCY',
  'CREATURE_TYPE',
  'SOURCE_CREATURE_TYPE',
  'SOURCE_TRAIT',
  'CREATURE_SIZE',
  'CREATURE_CONDITION'
] as const satisfies readonly SelectablePredicateCode[]

export type PredicateCode = keyof PredicatePayloadByCode

/** The places that read a predicate asked of one subject; a predicate no place reads does not exist. */
type PredicatePlaces = readonly [FacetPlace, ...FacetPlace[]]

export type PredicateOption<C extends PredicateCode = PredicateCode> = CoreMeta<C> & {
  subjects: { readonly [S in NodeSubjectCode]?: PredicatePlaces }
}

/** Facts of a built Character, which the grant fold and Builder both read. */
const BUILT_CHARACTER = [
  'MODIFIER_GRANT',
  'FEATURE',
  'FEATURE_OPTION',
  'ITEM',
  'STARTING_EQUIPMENT',
  'FEAT_PREREQUISITE'
] as const satisfies PredicatePlaces

/** What only the grant fold reads: the holder's size and the state of the item that grants. */
const GRANT_FOLD = ['MODIFIER_GRANT', 'FEATURE', 'ITEM'] as const satisfies PredicatePlaces

/** The holder's state in an Encounter. */
const LIVE_HOLDER = [
  'MODIFIER_GRANT',
  'USE_PATH',
  'BASIC_ACTION'
] as const satisfies PredicatePlaces

const LIVE_CREATURE = ['MODIFIER_GRANT', 'BASIC_ACTION'] as const satisfies PredicatePlaces

/** What an attack or a saving throw knows of its target. */
const RESULT_TARGET = ['ATTACK_PATH', 'SAVE_PATH'] as const satisfies PredicatePlaces

export const PREDICATE_REGISTRY = {
  SUBCLASS_SPECIALIZATION: {
    code: 'SUBCLASS_SPECIALIZATION',
    label: 'Subclass Specialization',
    description: 'Narrows selection to subclass-defined specialization choice.',
    subjects: { SUBCLASS: ['MODIFIER_GRANT', 'FEATURE', 'SPELL_GRANT'] }
  },

  CONCENTRATION: {
    code: 'CONCENTRATION',
    label: 'Concentration',
    description: 'Narrows selection to spells with concentration',
    subjects: { SPELL: ['SPELL_FILTER'] }
  },

  RITUAL: {
    code: 'RITUAL',
    label: 'Ritual',
    description: 'Narrows selection to ritual spells',
    subjects: { SPELL: ['SPELL_FILTER'] }
  },

  SIZE: {
    code: 'SIZE',
    label: 'Size',
    description: 'Narrows selection to creature size(s).',
    subjects: { CHARACTER: GRANT_FOLD }
  },

  MAGIC_SCHOOL: {
    code: 'MAGIC_SCHOOL',
    label: 'Magic School',
    description: 'Narrows selection to spell school.',
    subjects: { SPELL: ['MODIFIER_GRANT', 'SPELL_FILTER'] }
  },

  SPELL_LEVEL: {
    code: 'SPELL_LEVEL',
    label: 'Spell Level',
    description: 'Narrows selection to spell level.',
    subjects: { SPELL: ['MODIFIER_GRANT', 'SPELL_FILTER'] }
  },

  EQUIPMENT_CATEGORY: {
    code: 'EQUIPMENT_CATEGORY',
    label: 'Category',
    description: 'Narrows selection to category.',
    subjects: { EQUIPMENT: ['MODIFIER_GRANT', 'ATTACK_PATH'] }
  },

  EQUIPMENT_PROPERTY: {
    code: 'EQUIPMENT_PROPERTY',
    label: 'Property',
    description: 'Narrows selection to property.',
    subjects: { EQUIPMENT: ['MODIFIER_GRANT', 'ATTACK_PATH'] }
  },

  SOLE_WIELDED_WEAPON: {
    code: 'SOLE_WIELDED_WEAPON',
    label: 'Only Weapon Wielded',
    description: 'Requires the item to be the only weapon wielded.',
    subjects: { EQUIPMENT: ['MODIFIER_GRANT', 'ATTACK_PATH'] }
  },

  BOUND_BY_EFFECT: {
    code: 'BOUND_BY_EFFECT',
    label: 'Bound By Effect',
    description:
      'Requires the item to be bound by one of the selected effects active on its holder.',
    subjects: { EQUIPMENT: ['ATTACK_PATH'] }
  },

  ATTACK_ABILITY: {
    code: 'ATTACK_ABILITY',
    label: 'Attack Ability',
    description: 'Requires the attack to use the ability.',
    subjects: { EQUIPMENT: ['MODIFIER_GRANT'] }
  },

  ATTACK_ACTIVATION: {
    code: 'ATTACK_ACTIVATION',
    label: 'Attack Activation',
    description: 'Requires the attack to be made with the activation, such as a bonus action.',
    subjects: { EQUIPMENT: ['MODIFIER_GRANT'] }
  },

  ATTACK_ROLL_MODE: {
    code: 'ATTACK_ROLL_MODE',
    label: 'Attack Roll Mode',
    description: 'Requires the attack to have advantage, or not to have disadvantage.',
    subjects: { EQUIPMENT: ['ATTACK_PATH'] }
  },

  ENEMY_NEAR_TARGET: {
    code: 'ENEMY_NEAR_TARGET',
    label: 'Enemy Near Target',
    description:
      'Requires another creature hostile to the target, and not incapacitated, within the distance of the target.',
    subjects: { EQUIPMENT: ['MODIFIER_GRANT', 'ATTACK_PATH'] }
  },

  TARGET_HAS_NOT_TAKEN_TURN: {
    code: 'TARGET_HAS_NOT_TAKEN_TURN',
    label: 'Target Has Not Taken a Turn',
    description: 'Requires the attack target not to have taken a turn in the Encounter yet.',
    subjects: { EQUIPMENT: ['MODIFIER_GRANT'] }
  },

  TARGET_BELOW_MAXIMUM_HIT_POINTS: {
    code: 'TARGET_BELOW_MAXIMUM_HIT_POINTS',
    label: 'Target Below Maximum Hit Points',
    description: 'Requires the attack target to be below its hit point maximum.',
    subjects: { CREATURE: RESULT_TARGET }
  },

  MOVED_TOWARD_TARGET: {
    code: 'MOVED_TOWARD_TARGET',
    label: 'Moved Toward Target',
    description:
      'Requires the attacker, in its latest move this turn, to have closed its distance to the target by at least the number of feet.',
    subjects: { EQUIPMENT: ['ATTACK_PATH'] }
  },

  HOLDER_IN_BRIGHT_LIGHT: {
    code: 'HOLDER_IN_BRIGHT_LIGHT',
    label: 'Holder in Bright Light',
    description:
      'Requires the holder to stand in bright light on its Scene, or in daylight when the Scene must be lit by the sun.',
    subjects: { EQUIPMENT: ['MODIFIER_GRANT'] }
  },

  CONCENTRATION_SAVE: {
    code: 'CONCENTRATION_SAVE',
    label: 'Concentration Save',
    description: 'Requires the saving throw to be one made to keep Concentration.',
    subjects: { CHARACTER: ['MODIFIER_GRANT'] }
  },

  CONCENTRATION_DAMAGE_OVER: {
    code: 'CONCENTRATION_DAMAGE_OVER',
    label: 'Concentration Damage Over',
    description:
      'Requires the damage behind a Concentration save to exceed an amount plus an amount per level of the spell saved for.',
    subjects: { EQUIPMENT: ['MODIFIER_GRANT'] }
  },

  DAMAGE_TYPE: {
    code: 'DAMAGE_TYPE',
    label: 'Damage Type',
    description: 'Narrows selection to damage type.',
    subjects: { SPELL: ['MODIFIER_GRANT'], EQUIPMENT: ['ATTACK_PATH'] }
  },

  CAN_CAST_SPELL: {
    code: 'CAN_CAST_SPELL',
    label: 'Can Cast Spells',
    description: 'Requires spellcasting.',
    subjects: { CHARACTER: BUILT_CHARACTER }
  },

  CAN_ACT: {
    code: 'CAN_ACT',
    label: 'Can Act',
    description: 'Requires the holder to be able to take actions.',
    subjects: { CHARACTER: LIVE_HOLDER, CREATURE: LIVE_CREATURE }
  },

  SPEED_ABOVE_ZERO: {
    code: 'SPEED_ABOVE_ZERO',
    label: 'Speed Above Zero',
    description: 'Requires the holder to have a speed above 0.',
    subjects: { CHARACTER: LIVE_HOLDER, CREATURE: LIVE_CREATURE }
  },

  FREE_HAND: {
    code: 'FREE_HAND',
    label: 'Free Hand',
    description: 'Requires the holder to have a hand free.',
    subjects: { CHARACTER: LIVE_HOLDER, CREATURE: LIVE_CREATURE }
  },

  TURN_MOVEMENT: {
    code: 'TURN_MOVEMENT',
    label: 'Turn Movement',
    description:
      'Requires the holder to have moved no more than a number of feet, or a fraction of its speed, this turn.',
    subjects: { CHARACTER: LIVE_HOLDER, CREATURE: LIVE_CREATURE }
  },

  HOLDER_ACTIVE_EFFECT: {
    code: 'HOLDER_ACTIVE_EFFECT',
    label: 'Holder Has Active Effect',
    description: 'Requires the holder to have one of the selected effects active on it.',
    subjects: { CHARACTER: LIVE_HOLDER, CREATURE: LIVE_CREATURE }
  },

  HOLDER_CONCENTRATION_COUNT: {
    code: 'HOLDER_CONCENTRATION_COUNT',
    label: 'Holder Concentration Count',
    description:
      'Requires the holder to keep a number of Concentrations, within a minimum and an optional maximum.',
    subjects: { EQUIPMENT: ['MODIFIER_GRANT'], CHARACTER: LIVE_HOLDER }
  },

  ATTACK_ACTION_OTHER_WEAPON: {
    code: 'ATTACK_ACTION_OTHER_WEAPON',
    label: 'Attack Action With Another Weapon',
    description:
      'Requires the holder to have taken the Attack action this turn with a different weapon that has the selected properties.',
    subjects: { CHARACTER: ['ITEM_EFFECT'] }
  },

  CHARACTER_LEVEL: {
    code: 'CHARACTER_LEVEL',
    label: 'Character Level',
    description: 'Requires a minimum or maximum total character level.',
    subjects: { CHARACTER: BUILT_CHARACTER }
  },

  CLASS_LEVEL: {
    code: 'CLASS_LEVEL',
    label: 'Class Level',
    description: 'Requires a minimum or maximum class level.',
    subjects: { CHARACTER: BUILT_CHARACTER }
  },

  SPELL_OBTAINED: {
    code: 'SPELL_OBTAINED',
    label: 'Spell Obtained',
    description: 'Requires access to a specific spell.',
    subjects: { CHARACTER: BUILT_CHARACTER }
  },

  FEAT_OBTAINED: {
    code: 'FEAT_OBTAINED',
    label: 'Feat Obtained',
    description: 'Requires a feat to already be obtained.',
    subjects: { CHARACTER: BUILT_CHARACTER }
  },

  HERITAGE: {
    code: 'HERITAGE',
    label: 'Heritage',
    description: 'Requires a character heritage membership.',
    subjects: { CHARACTER: BUILT_CHARACTER }
  },

  FEATURE_OBTAINED: {
    code: 'FEATURE_OBTAINED',
    label: 'Feature Obtained',
    description: 'Requires a feature to already be obtained.',
    subjects: { CHARACTER: BUILT_CHARACTER }
  },

  OPTION_OBTAINED: {
    code: 'OPTION_OBTAINED',
    label: 'Feature Option Obtained',
    description: 'Narrows selection to feature option selection.',
    subjects: { CHARACTER: BUILT_CHARACTER }
  },

  EQUIPMENT_PROFICIENCY: {
    code: 'EQUIPMENT_PROFICIENCY',
    label: 'Equipment Proficiency',
    description: 'Narrows selection to proficiency with specific equipment.',
    subjects: { CHARACTER: BUILT_CHARACTER }
  },

  EQUIPMENT_PROPERTY_PROFICIENCY: {
    code: 'EQUIPMENT_PROPERTY_PROFICIENCY',
    label: 'Equipment Property Proficiency',
    description: 'Narrows selection to proficiency with equipment that has certain properties.',
    subjects: { CHARACTER: BUILT_CHARACTER }
  },

  LANGUAGE_PROFICIENCY: {
    code: 'LANGUAGE_PROFICIENCY',
    label: 'Language Proficiency',
    description: 'Narrows selection to proficiency in one or more languages.',
    subjects: { CHARACTER: BUILT_CHARACTER }
  },

  SAVE_ABILITY_PROFICIENCY: {
    code: 'SAVE_ABILITY_PROFICIENCY',
    label: 'Save Ability Proficiency',
    description: 'Narrows selection to proficiency in one or more save abilities.',
    subjects: { CHARACTER: BUILT_CHARACTER }
  },

  SKILL_PROFICIENCY: {
    code: 'SKILL_PROFICIENCY',
    label: 'Skill Proficiency',
    description: 'Narrows selection to proficiency in one or more skills.',
    subjects: { CHARACTER: BUILT_CHARACTER }
  },

  EQUIPMENT_EQUIPPED: {
    code: 'EQUIPMENT_EQUIPPED',
    label: 'Equipment Equipped',
    description: 'Requires specific equipment to be equipped.',
    subjects: { CHARACTER: BUILT_CHARACTER }
  },

  ABILITY_SCORE: {
    code: 'ABILITY_SCORE',
    label: 'Ability Score',
    description: 'Requires a minimum or maximum ability score.',
    subjects: { CHARACTER: BUILT_CHARACTER }
  },

  WHILE_SOURCE_CARRIED: {
    code: 'WHILE_SOURCE_CARRIED',
    label: 'While Carried',
    description: 'Applies while the item is carried by the character.',
    // Not on an item: its own restrictions are read only while it is carried.
    subjects: { CHARACTER: ['MODIFIER_GRANT', 'FEATURE'] }
  },

  WHILE_SOURCE_EQUIPPED: {
    code: 'WHILE_SOURCE_EQUIPPED',
    label: 'While Equipped',
    description: 'Applies only while the item is equipped.',
    subjects: { CHARACTER: GRANT_FOLD }
  },

  WHILE_SOURCE_ATTUNED: {
    code: 'WHILE_SOURCE_ATTUNED',
    label: 'While Attuned',
    description: 'Applies only while the item is attuned.',
    subjects: { CHARACTER: GRANT_FOLD }
  },

  CREATURE_TYPE: {
    code: 'CREATURE_TYPE',
    label: 'Creature Type',
    description: 'Narrows selection to creature types.',
    subjects: { CREATURE: ['MODIFIER_GRANT', 'BASIC_ACTION', 'ATTACK_PATH', 'SAVE_PATH'] }
  },

  SOURCE_CREATURE_TYPE: {
    code: 'SOURCE_CREATURE_TYPE',
    label: 'Source Creature Type',
    description:
      'Narrows the grant to the creature that is its source: the attacker for attacks against the holder, the effect source for saves, conditions and ended effects.',
    subjects: { CREATURE: ['MODIFIER_GRANT'] }
  },

  SOURCE_TRAIT: {
    code: 'SOURCE_TRAIT',
    label: 'Attack Trait',
    description:
      'Narrows the grant to a source with an attack trait (magical, silvered, adamantine), or without one: the attack against the holder, or the attack the effect or condition comes from. A damage resistance, immunity or vulnerability with it applies to attacks only, so damage from a saving throw such as Fireball never meets it.',
    subjects: { CREATURE: ['MODIFIER_GRANT'] }
  },

  CREATURE_SIZE: {
    code: 'CREATURE_SIZE',
    label: 'Creature Size',
    description: 'Narrows selection to creature sizes.',
    subjects: { CREATURE: RESULT_TARGET }
  },

  CREATURE_CONDITION: {
    code: 'CREATURE_CONDITION',
    label: 'Condition',
    description: 'Narrows selection to creatures with a condition.',
    subjects: { CREATURE: RESULT_TARGET }
  }
} as const satisfies { readonly [C in PredicateCode]: PredicateOption<C> }

export const PREDICATE_OPTIONS: readonly PredicateOption[] = valuesOf(PREDICATE_REGISTRY)

type PredicateRegistry = typeof PREDICATE_REGISTRY

export type SubjectPredicateCode<S extends NodeSubjectCode> = {
  [K in PredicateCode]: Extract<S, keyof PredicateRegistry[K]['subjects']> extends never ? never : K
}[PredicateCode]

/** The predicates asked of `subject` that `place` reads; of every place when none is named. */
export function getPredicateOptionsForSubject<S extends NodeSubjectCode>(
  subject: S,
  place?: FacetPlace
): readonly PredicateOption<SubjectPredicateCode<S>>[] {
  return PREDICATE_OPTIONS.filter((option): option is PredicateOption<SubjectPredicateCode<S>> => {
    const places = option.subjects[subject]
    return places !== undefined && (place === undefined || places.includes(place))
  })
}

type PlacesHolding<S> = {
  [P in FacetPlace]: S extends keyof (typeof FACET_PLACES)[P]['subjects'] ? P : never
}[FacetPlace]

/** Every place a predicate names, and every one it names under a subject that place does not hold. */
type NamedPlaces<Misplaced extends boolean> = {
  [C in PredicateCode]: {
    [
      S in keyof PredicateRegistry[C]['subjects']
    ]: PredicateRegistry[C]['subjects'][S] extends infer Places extends PredicatePlaces
      ? Exclude<Places[number], Misplaced extends true ? PlacesHolding<S> : never>
      : never
  }[keyof PredicateRegistry[C]['subjects']]
}[PredicateCode]

type Overlap = Extract<NodeSubjectCode, PredicateCode>
type AssertNever<T extends never> = T
type _NoSubjectPredicateOverlap = AssertNever<Overlap>
type _NoPredicateOutsideItsPlace = AssertNever<NamedPlaces<true>>
type _NoPlaceWithoutPredicates = AssertNever<Exclude<FacetPlace, NamedPlaces<false>>>

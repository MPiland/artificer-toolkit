import type {
  ActivationCode,
  ChargeLimitKind,
  ChargeResetKind,
  CoreMeta,
  CreatureCategoryCode,
  DamageDefenseBypassCode,
  DurationKind,
  EquipmentCategoryCode,
  EquipmentPropertyCode,
  LengthUnitCode,
  RangeKind,
  ScalingAmountKind,
  VehicleCategoryCode
} from '#core'
import { valuesOf, type EmptyObject, type Selectable } from '#utils'
import type { NodeSubjectCode } from './facetSubject.js'

export const OWNER_KIND = {
  EQUIPMENT: 'EQUIPMENT',
  SPELL_GRANT: 'SPELL_GRANT'
} as const

export type OwnerKind = keyof typeof OWNER_KIND

export type PredicatePayloadByCode = {
  SUBCLASS_SPECIALIZATION: Selectable<{ specializationIds: string[] }>
  SPELLCASTING: EmptyObject
  RANGE:
    | Selectable<{ rangeKind: Exclude<RangeKind, 'DISTANCE'>[] }>
    | Selectable<
        { rangeKind: Extract<RangeKind, 'DISTANCE'>[] },
        {
          min: number
          max?: number
          unit: LengthUnitCode
        }
      >
  DURATION:
    | Selectable<{ durationKind: Extract<DurationKind, 'INSTANTANEOUS'>[] }>
    | Selectable<
        { durationKind: Exclude<DurationKind, 'INSTANTANEOUS'>[] },
        {
          min: number
          max?: number
        }
      >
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
  SPELLCASTING_ABILITY: Selectable<{ abilities: string[] }>
  SPELL_LEVEL: {
    min: number
    max?: number
  }
  SAVING_THROW_ABILITY: Selectable<{ abilities: string[] }>
  SAVING_THROW_DC: {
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
  /** Another creature hostile to the target, able to act, stands within `feet` of the target. */
  ENEMY_NEAR_TARGET: {
    feet: number
  }
  /** The target has not taken a turn in the Encounter yet: its Round-1 initiative turn is still to come. */
  TARGET_HAS_NOT_TAKEN_TURN: EmptyObject
  /** The attack's target is below its hit point maximum. */
  TARGET_BELOW_MAXIMUM_HIT_POINTS: EmptyObject
  /**
   * The attacker's latest voluntary move this turn closed its distance to the target by at least
   * `minFeet` (D164). On the grid that is a move of at least that far straight toward the target.
   */
  MOVED_TOWARD_TARGET: {
    minFeet: number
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
  ARMOR_CLASS: {
    min: number
    max?: number
  }
  DAMAGE_TYPE: Selectable<{ damageTypeIds: string[] }>
  CONDITION_TYPE: Selectable<{ conditionTypeIds: string[] }>
  CHARGE_LIMIT_KIND: Selectable<{ chargeLimitKind: ChargeLimitKind[] }>
  CHARGE_RESET_KIND: Selectable<{ chargeResetKind: ChargeResetKind[] }>
  CAN_CAST_SPELL: EmptyObject
  CAN_ACT: EmptyObject
  SPEED_ABOVE_ZERO: EmptyObject
  FREE_HAND: EmptyObject
  /**
   * The holder has moved no more than `maxFeet` this turn and/or no more than `maxSpeedFraction`
   * of its speed (both when both are given). Decided live in an Encounter.
   */
  TURN_MOVEMENT: {
    maxFeet?: number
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
  SKILL_SCORE: Selectable<{ skillIds: string[] }>
  ABILITY_SCORE: Selectable<{ abilities: string }, { min: number; max?: number }>
  SAVING_THROW_ABILITY_BONUS: Selectable<{ abilities: string }, { min: number; max?: number }>
  WHILE_SOURCE_CARRIED: EmptyObject
  WHILE_SOURCE_EQUIPPED: EmptyObject
  WHILE_SOURCE_ATTUNED: EmptyObject
  CREATURE_CATEGORY: Selectable<{ categories: CreatureCategoryCode[] }>
  CREATURE_TYPE: Selectable<{ creatureTypeIds: string[] }>
  SOURCE_CREATURE_TYPE: Selectable<{ creatureTypeIds: string[] }>
  SOURCE_TRAIT: Selectable<{ traits: DamageDefenseBypassCode[] }>
  CREATURE_SIZE: Selectable<{ sizes: string[] }>
  CREATURE_IS_MOUNT: EmptyObject
  CREATURE_IS_COMPANION: EmptyObject
  VEHICLE_CATEGORY: Selectable<{ categories: VehicleCategoryCode[] }>
  VEHICLE_SIZE: Selectable<{ sizes: string[] }>
}

type SelectablePredicateCode = {
  [C in PredicateCode]: PredicatePayloadByCode[C] extends Selectable<infer _Base, infer _Extra>
    ? C
    : never
}[PredicateCode]

/** What a saving throw knows about each creature that makes it, which its result paths may check. */
export const SAVE_TARGET_PREDICATE_CODES: readonly PredicateCode[] = [
  'CREATURE_TYPE',
  'CREATURE_SIZE',
  'TARGET_BELOW_MAXIMUM_HIT_POINTS'
]

export const SELECTABLE_PREDICATE_CODES = [
  'SUBCLASS_SPECIALIZATION',
  'RANGE',
  'DURATION',
  'SIZE',
  'MAGIC_SCHOOL',
  'SPELLCASTING_ABILITY',
  'SAVING_THROW_ABILITY',
  'EQUIPMENT_PROPERTY',
  'ATTACK_ACTION_OTHER_WEAPON',
  'EQUIPMENT_PROFICIENCY',
  'EQUIPMENT_PROPERTY_PROFICIENCY',
  'SAVE_ABILITY_PROFICIENCY',
  'LANGUAGE_PROFICIENCY',
  'EQUIPMENT_EQUIPPED',
  'DAMAGE_TYPE',
  'CONDITION_TYPE',
  'CHARGE_LIMIT_KIND',
  'CHARGE_RESET_KIND',
  'HERITAGE',
  'SKILL_PROFICIENCY',
  'SKILL_SCORE',
  'ABILITY_SCORE',
  'SAVING_THROW_ABILITY_BONUS',
  'CREATURE_CATEGORY',
  'CREATURE_TYPE',
  'SOURCE_CREATURE_TYPE',
  'SOURCE_TRAIT',
  'CREATURE_SIZE',
  'VEHICLE_CATEGORY',
  'VEHICLE_SIZE'
] as const satisfies readonly SelectablePredicateCode[]

export type PredicateCode = keyof PredicatePayloadByCode

export type PredicateOption<
  C extends PredicateCode = PredicateCode,
  S extends NodeSubjectCode = NodeSubjectCode
> = CoreMeta<C> & {
  subjects: readonly S[]
  owners?: readonly OwnerKind[]
}

export const PREDICATE_REGISTRY = {
  SUBCLASS_SPECIALIZATION: {
    code: 'SUBCLASS_SPECIALIZATION',
    label: 'Subclass Specialization',
    description: 'Narrows selection to subclass-defined specialization choice.',
    subjects: ['SUBCLASS']
  },

  SPELLCASTING: {
    code: 'SPELLCASTING',
    label: 'Spellcasting',
    description: 'Narrows to spellcasting classes.',
    subjects: ['CLASS', 'SUBCLASS']
  },

  RANGE: {
    code: 'RANGE',
    label: 'Range',
    description: 'Narrows selection to range(s).',
    subjects: ['FEATURE', 'FEAT', 'SPELL', 'EQUIPMENT', 'OPTION']
  },

  DURATION: {
    code: 'DURATION',
    label: 'Duration',
    description: 'Narrows selection to duration(s).',
    subjects: ['FEATURE', 'FEAT', 'SPELL', 'EQUIPMENT', 'OPTION']
  },

  CONCENTRATION: {
    code: 'CONCENTRATION',
    label: 'Concentration',
    description: 'Narrows selection to spells with concentration',
    subjects: ['SPELL']
  },

  RITUAL: {
    code: 'RITUAL',
    label: 'Ritual',
    description: 'Narrows selection to ritual spells',
    subjects: ['SPELL']
  },

  SIZE: {
    code: 'SIZE',
    label: 'Size',
    description: 'Narrows selection to creature size(s).',
    subjects: ['RACE', 'CHARACTER']
  },

  MAGIC_SCHOOL: {
    code: 'MAGIC_SCHOOL',
    label: 'Magic School',
    description: 'Narrows selection to spell school.',
    subjects: ['SPELL']
  },

  SPELLCASTING_ABILITY: {
    code: 'SPELLCASTING_ABILITY',
    label: 'Spellcasting ability',
    description: 'Narrows selection to spellcastinga abilities.',
    subjects: ['CLASS', 'SUBCLASS']
  },

  SPELL_LEVEL: {
    code: 'SPELL_LEVEL',
    label: 'Spell Level',
    description: 'Narrows selection to spell level.',
    subjects: ['SPELL']
  },

  SAVING_THROW_ABILITY: {
    code: 'SAVING_THROW_ABILITY',
    label: 'Saving Throw Ability',
    description: 'Narrows selection to saving throw ability.',
    subjects: ['CHARACTER']
  },

  SAVING_THROW_DC: {
    code: 'SAVING_THROW_DC',
    label: 'Saving Throw DC',
    description: 'Narrows selection to saving throw DC.',
    subjects: ['SPELL']
  },

  EQUIPMENT_CATEGORY: {
    code: 'EQUIPMENT_CATEGORY',
    label: 'Category',
    description: 'Narrows selection to category.',
    subjects: ['EQUIPMENT']
  },

  EQUIPMENT_PROPERTY: {
    code: 'EQUIPMENT_PROPERTY',
    label: 'Property',
    description: 'Narrows selection to property.',
    subjects: ['EQUIPMENT']
  },

  SOLE_WIELDED_WEAPON: {
    code: 'SOLE_WIELDED_WEAPON',
    label: 'Only Weapon Wielded',
    description: 'Requires the item to be the only weapon wielded.',
    subjects: ['EQUIPMENT']
  },

  BOUND_BY_EFFECT: {
    code: 'BOUND_BY_EFFECT',
    label: 'Bound By Effect',
    description:
      'Requires the item to be bound by one of the selected effects active on its holder.',
    subjects: ['EQUIPMENT']
  },

  ATTACK_ABILITY: {
    code: 'ATTACK_ABILITY',
    label: 'Attack Ability',
    description: 'Requires the attack to use the ability.',
    subjects: ['EQUIPMENT']
  },

  ATTACK_ACTIVATION: {
    code: 'ATTACK_ACTIVATION',
    label: 'Attack Activation',
    description: 'Requires the attack to be made with the activation, such as a bonus action.',
    subjects: ['EQUIPMENT']
  },

  ATTACK_ROLL_MODE: {
    code: 'ATTACK_ROLL_MODE',
    label: 'Attack Roll Mode',
    description: 'Requires the attack to have advantage, or not to have disadvantage.',
    subjects: ['EQUIPMENT']
  },

  ENEMY_NEAR_TARGET: {
    code: 'ENEMY_NEAR_TARGET',
    label: 'Enemy Near Target',
    description:
      'Requires another creature hostile to the target, and not incapacitated, within the distance of the target.',
    subjects: ['EQUIPMENT']
  },

  TARGET_HAS_NOT_TAKEN_TURN: {
    code: 'TARGET_HAS_NOT_TAKEN_TURN',
    label: 'Target Has Not Taken a Turn',
    description: 'Requires the attack target not to have taken a turn in the Encounter yet.',
    subjects: ['EQUIPMENT']
  },

  TARGET_BELOW_MAXIMUM_HIT_POINTS: {
    code: 'TARGET_BELOW_MAXIMUM_HIT_POINTS',
    label: 'Target Below Maximum Hit Points',
    description: 'Requires the attack target to be below its hit point maximum.',
    subjects: ['CREATURE']
  },

  MOVED_TOWARD_TARGET: {
    code: 'MOVED_TOWARD_TARGET',
    label: 'Moved Toward Target',
    description:
      'Requires the attacker, in its latest move this turn, to have closed its distance to the target by at least the number of feet.',
    subjects: ['EQUIPMENT']
  },

  HOLDER_IN_BRIGHT_LIGHT: {
    code: 'HOLDER_IN_BRIGHT_LIGHT',
    label: 'Holder in Bright Light',
    description:
      'Requires the holder to stand in bright light on its Scene, or in daylight when the Scene must be lit by the sun.',
    subjects: ['EQUIPMENT']
  },

  CONCENTRATION_SAVE: {
    code: 'CONCENTRATION_SAVE',
    label: 'Concentration Save',
    description: 'Requires the saving throw to be one made to keep Concentration.',
    subjects: ['EQUIPMENT', 'CHARACTER']
  },

  CONCENTRATION_DAMAGE_OVER: {
    code: 'CONCENTRATION_DAMAGE_OVER',
    label: 'Concentration Damage Over',
    description:
      'Requires the damage behind a Concentration save to exceed an amount plus an amount per level of the spell saved for.',
    subjects: ['EQUIPMENT']
  },

  ARMOR_CLASS: {
    code: 'ARMOR_CLASS',
    label: 'Armor Class',
    description: 'Narrows selection to armor class within a range.',
    subjects: ['EQUIPMENT']
  },

  DAMAGE_TYPE: {
    code: 'DAMAGE_TYPE',
    label: 'Damage Type',
    description: 'Narrows selection to damage type.',
    subjects: ['FEATURE', 'FEAT', 'SPELL', 'EQUIPMENT', 'OPTION']
  },

  CONDITION_TYPE: {
    code: 'CONDITION_TYPE',
    label: 'Condition',
    description: 'Narrows selection to condition type.',
    subjects: ['FEATURE', 'FEAT', 'SPELL', 'EQUIPMENT', 'OPTION']
  },

  CHARGE_LIMIT_KIND: {
    code: 'CHARGE_LIMIT_KIND',
    label: 'Charge Limit',
    description: 'Narrows selection to charge limit kind.',
    subjects: ['FEATURE', 'FEAT', 'EQUIPMENT', 'OPTION', 'RESOURCE']
  },

  CHARGE_RESET_KIND: {
    code: 'CHARGE_RESET_KIND',
    label: 'Charge Reset',
    description: 'Narrows selection to charge reset type.',
    subjects: ['FEATURE', 'FEAT', 'EQUIPMENT', 'OPTION', 'RESOURCE']
  },

  CAN_CAST_SPELL: {
    code: 'CAN_CAST_SPELL',
    label: 'Can Cast Spells',
    description: 'Requires spellcasting.',
    subjects: ['CHARACTER'],
    owners: ['SPELL_GRANT']
  },

  CAN_ACT: {
    code: 'CAN_ACT',
    label: 'Can Act',
    description: 'Requires the holder to be able to take actions.',
    subjects: ['CHARACTER', 'CREATURE']
  },

  SPEED_ABOVE_ZERO: {
    code: 'SPEED_ABOVE_ZERO',
    label: 'Speed Above Zero',
    description: 'Requires the holder to have a speed above 0.',
    subjects: ['CHARACTER', 'CREATURE']
  },

  FREE_HAND: {
    code: 'FREE_HAND',
    label: 'Free Hand',
    description: 'Requires the holder to have a hand free.',
    subjects: ['CHARACTER', 'CREATURE']
  },

  TURN_MOVEMENT: {
    code: 'TURN_MOVEMENT',
    label: 'Turn Movement',
    description:
      'Requires the holder to have moved no more than a number of feet, or a fraction of its speed, this turn.',
    subjects: ['CHARACTER', 'CREATURE']
  },

  HOLDER_ACTIVE_EFFECT: {
    code: 'HOLDER_ACTIVE_EFFECT',
    label: 'Holder Has Active Effect',
    description: 'Requires the holder to have one of the selected effects active on it.',
    subjects: ['CHARACTER', 'CREATURE']
  },

  HOLDER_CONCENTRATION_COUNT: {
    code: 'HOLDER_CONCENTRATION_COUNT',
    label: 'Holder Concentration Count',
    description:
      'Requires the holder to keep a number of Concentrations, within a minimum and an optional maximum.',
    subjects: ['EQUIPMENT', 'CHARACTER']
  },

  ATTACK_ACTION_OTHER_WEAPON: {
    code: 'ATTACK_ACTION_OTHER_WEAPON',
    label: 'Attack Action With Another Weapon',
    description:
      'Requires the holder to have taken the Attack action this turn with a different weapon that has the selected properties.',
    subjects: ['CHARACTER']
  },

  CHARACTER_LEVEL: {
    code: 'CHARACTER_LEVEL',
    label: 'Character Level',
    description: 'Requires a minimum or maximum total character level.',
    subjects: ['CHARACTER']
  },

  CLASS_LEVEL: {
    code: 'CLASS_LEVEL',
    label: 'Class Level',
    description: 'Requires a minimum or maximum class level.',
    subjects: ['CHARACTER']
  },

  SPELL_OBTAINED: {
    code: 'SPELL_OBTAINED',
    label: 'Spell Obtained',
    description: 'Requires access to a specific spell.',
    subjects: ['CHARACTER']
  },

  FEAT_OBTAINED: {
    code: 'FEAT_OBTAINED',
    label: 'Feat Obtained',
    description: 'Requires a feat to already be obtained.',
    subjects: ['CHARACTER']
  },

  HERITAGE: {
    code: 'HERITAGE',
    label: 'Heritage',
    description: 'Requires a character heritage membership.',
    subjects: ['CHARACTER']
  },

  FEATURE_OBTAINED: {
    code: 'FEATURE_OBTAINED',
    label: 'Feature Obtained',
    description: 'Requires a feature to already be obtained.',
    subjects: ['CHARACTER']
  },

  OPTION_OBTAINED: {
    code: 'OPTION_OBTAINED',
    label: 'Feature Option Obtained',
    description: 'Narrows selection to feature option selection.',
    subjects: ['CHARACTER']
  },

  EQUIPMENT_PROFICIENCY: {
    code: 'EQUIPMENT_PROFICIENCY',
    label: 'Equipment Proficiency',
    description: 'Narrows selection to proficiency with specific equipment.',
    subjects: ['CHARACTER', 'CLASS', 'FEAT', 'FEATURE', 'OPTION']
  },

  EQUIPMENT_PROPERTY_PROFICIENCY: {
    code: 'EQUIPMENT_PROPERTY_PROFICIENCY',
    label: 'Equipment Property Proficiency',
    description: 'Narrows selection to proficiency with equipment that has certain properties.',
    subjects: ['CHARACTER', 'CLASS', 'FEAT', 'FEATURE', 'OPTION']
  },

  LANGUAGE_PROFICIENCY: {
    code: 'LANGUAGE_PROFICIENCY',
    label: 'Language Proficiency',
    description: 'Narrows selection to proficiency in one or more languages.',
    subjects: ['CHARACTER', 'FEAT', 'FEATURE', 'OPTION']
  },

  SAVE_ABILITY_PROFICIENCY: {
    code: 'SAVE_ABILITY_PROFICIENCY',
    label: 'Save Ability Proficiency',
    description: 'Narrows selection to proficiency in one or more save abilities.',
    subjects: ['CHARACTER', 'CLASS', 'FEAT', 'FEATURE', 'OPTION']
  },

  SKILL_PROFICIENCY: {
    code: 'SKILL_PROFICIENCY',
    label: 'Skill Proficiency',
    description: 'Narrows selection to proficiency in one or more skills.',
    subjects: ['CHARACTER', 'CLASS', 'FEAT', 'FEATURE', 'OPTION']
  },

  EQUIPMENT_EQUIPPED: {
    code: 'EQUIPMENT_EQUIPPED',
    label: 'Equipment Equipped',
    description: 'Requires specific equipment to be equipped.',
    subjects: ['CHARACTER']
  },

  SKILL_SCORE: {
    code: 'SKILL_SCORE',
    label: 'Skill Score',
    description: 'Requires a minimum or maximum skill bonus.',
    subjects: ['CHARACTER']
  },

  ABILITY_SCORE: {
    code: 'ABILITY_SCORE',
    label: 'Ability Score',
    description: 'Requires a minimum or maximum ability score.',
    subjects: ['CHARACTER']
  },

  SAVING_THROW_ABILITY_BONUS: {
    code: 'SAVING_THROW_ABILITY_BONUS',
    label: 'Saving Throw Ability Bonus',
    description: 'Ability bonus score of the character.',
    subjects: ['CHARACTER']
  },

  WHILE_SOURCE_CARRIED: {
    code: 'WHILE_SOURCE_CARRIED',
    label: 'While Carried',
    description: 'Applies while the item is carried by the character.',
    subjects: ['CHARACTER'],
    owners: ['EQUIPMENT']
  },

  WHILE_SOURCE_EQUIPPED: {
    code: 'WHILE_SOURCE_EQUIPPED',
    label: 'While Equipped',
    description: 'Applies only while the item is equipped.',
    subjects: ['CHARACTER'],
    owners: ['EQUIPMENT']
  },

  WHILE_SOURCE_ATTUNED: {
    code: 'WHILE_SOURCE_ATTUNED',
    label: 'While Attuned',
    description: 'Applies only while the item is attuned.',
    subjects: ['CHARACTER'],
    owners: ['EQUIPMENT']
  },

  CREATURE_CATEGORY: {
    code: 'CREATURE_CATEGORY',
    label: 'Creature Category',
    description: 'Narrows selection to creature categories.',
    subjects: ['CREATURE']
  },

  CREATURE_TYPE: {
    code: 'CREATURE_TYPE',
    label: 'Creature Type',
    description: 'Narrows selection to creature types.',
    subjects: ['CREATURE']
  },

  SOURCE_CREATURE_TYPE: {
    code: 'SOURCE_CREATURE_TYPE',
    label: 'Source Creature Type',
    description:
      'Narrows the grant to the creature that is its source: the attacker for attacks against the holder, the effect source for saves, conditions and ended effects.',
    subjects: ['CREATURE']
  },

  SOURCE_TRAIT: {
    code: 'SOURCE_TRAIT',
    label: 'Source Trait',
    description:
      'Narrows the grant to a source with an attack trait (magical, silvered, adamantine), or without one: the attack against the holder, or the attack the effect or condition comes from. A damage resistance, immunity or vulnerability with it applies to attacks only, so damage from a saving throw such as Fireball never meets it.',
    subjects: ['CREATURE']
  },

  CREATURE_SIZE: {
    code: 'CREATURE_SIZE',
    label: 'Creature Size',
    description: 'Narrows selection to creature sizes.',
    subjects: ['CREATURE']
  },

  CREATURE_IS_MOUNT: {
    code: 'CREATURE_IS_MOUNT',
    label: 'Is Mount',
    description: 'Requires mount-capable creatures.',
    subjects: ['CREATURE']
  },

  CREATURE_IS_COMPANION: {
    code: 'CREATURE_IS_COMPANION',
    label: 'Is Companion',
    description: 'Requires companion-capable creatures.',
    subjects: ['CREATURE']
  },

  VEHICLE_CATEGORY: {
    code: 'VEHICLE_CATEGORY',
    label: 'Vehicle Category',
    description: 'Narrows selection to vehicle categories.',
    subjects: ['VEHICLE']
  },

  VEHICLE_SIZE: {
    code: 'VEHICLE_SIZE',
    label: 'Vehicle Size',
    description: 'Narrows selection to vehicle sizes.',
    subjects: ['VEHICLE']
  }
} as const satisfies Record<PredicateCode, PredicateOption>

export const PREDICATE_OPTIONS = valuesOf(PREDICATE_REGISTRY)

type PredicateRegistry = typeof PREDICATE_REGISTRY

export type SubjectPredicateCode<S extends NodeSubjectCode> = {
  [K in keyof PredicateRegistry]: Extract<S, PredicateRegistry[K]['subjects'][number]> extends never
    ? never
    : K
}[keyof PredicateRegistry] &
  PredicateCode
function isAllowed<S extends NodeSubjectCode>(
  subject: S,
  owner: OwnerKind | undefined,
  p: PredicateOption
): p is PredicateOption<SubjectPredicateCode<S>> {
  if (!p.subjects.includes(subject)) return false
  if (p.owners) {
    // When owner context is available, owner-scoped predicates are narrowed to it.
    if (!owner) return true
    if (!p.owners.includes(owner)) return false
  }
  return true
}

export function getPredicateOptionsForSubject<S extends NodeSubjectCode>(
  subject: S,
  opts?: { owner?: OwnerKind }
): readonly PredicateOption<SubjectPredicateCode<S>>[] {
  const owner = opts?.owner
  return PREDICATE_OPTIONS.filter((p) => isAllowed(subject, owner, p))
}

type Overlap = Extract<NodeSubjectCode, PredicateCode>
type AssertNever<T extends never> = T
type _NoSubjectPredicateOverlap = AssertNever<Overlap>

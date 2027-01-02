import type { FacetAuthored } from '@artificer-toolkit/shared/authored'
import {
  CONTEXT_SELECTION,
  type NodeSubjectCode,
  type PredicateCode,
  type PredicatePayloadByCode
} from '@artificer-toolkit/shared/core'
import {
  SRD_DWARVEN_HERITAGE_ID,
  SRD_LANGUAGES,
  SRD_SKILLS
} from '@artificer-toolkit/source-data/srd/vocabulary.js'

import { SRD, srdByLabel } from './dnd5eSrdCharacter.js'
import { testUuid } from './dnd5eSrdEncounter.js'

const sorcerer = srdByLabel(SRD.classes, 'Sorcerer')
const bloodline = srdByLabel(SRD.classes, 'Draconic Bloodline')
const metamagic = srdByLabel(sorcerer.features ?? [], 'Metamagic')
const specializations = bloodline.category === 'SUBCLASS' ? (bloodline.specializations ?? []) : []

export const SAMPLE_EFFECT_ID = testUuid(0xfa01)
export const SAMPLE_RESOURCE_ID = testUuid(0xfa02)
export const SAMPLE_DAMAGE_TYPE_ID = testUuid(0xfa03)
export const SAMPLE_CREATURE_TYPE_ID = testUuid(0xfa04)
export const SAMPLE_CONDITION_ID = testUuid(0xfa0b)
export const SAMPLE_SPELL = SRD.spells[0]!
export const SAMPLE_FEAT = SRD.feats[0]!
export const SAMPLE_WEAPON = srdByLabel(SRD.equipment, 'Rapier')
export const SAMPLE_SUBCLASS_ID = bloodline.id
export const SAMPLE_SPECIALIZATION_ID = srdByLabel(specializations, 'Red Dragon').id
export const SAMPLE_OPTION = { feature: metamagic, option: metamagic.options![0]! }
export const SAMPLE_HERITAGE_ID = SRD_DWARVEN_HERITAGE_ID

/** One payload of every facet condition, each met by one world: the guard tests make that world. */
export const FACET_CONDITION_SAMPLES: {
  readonly [C in PredicateCode]: { readonly predicateCode: C } & PredicatePayloadByCode[C]
} = {
  SUBCLASS_SPECIALIZATION: {
    predicateCode: 'SUBCLASS_SPECIALIZATION',
    authoringModeKind: 'SELECTED',
    specializationIds: [SAMPLE_SPECIALIZATION_ID]
  },
  CONCENTRATION: { predicateCode: 'CONCENTRATION' },
  RITUAL: { predicateCode: 'RITUAL' },
  SIZE: { predicateCode: 'SIZE', authoringModeKind: 'SELECTED', sizes: ['MEDIUM'] },
  FEATURE_OBTAINED: {
    predicateCode: 'FEATURE_OBTAINED',
    featureIds: [SAMPLE_OPTION.feature.id]
  },
  OPTION_OBTAINED: {
    predicateCode: 'OPTION_OBTAINED',
    featureIds: [SAMPLE_OPTION.feature.id],
    optionIds: [SAMPLE_OPTION.option.id]
  },
  MAGIC_SCHOOL: {
    predicateCode: 'MAGIC_SCHOOL',
    authoringModeKind: 'SELECTED',
    magicSchoolIds: [SAMPLE_SPELL.magicSchoolId]
  },
  SPELL_LEVEL: { predicateCode: 'SPELL_LEVEL', min: SAMPLE_SPELL.level },
  EQUIPMENT_CATEGORY: { predicateCode: 'EQUIPMENT_CATEGORY', category: 'WEAPON' },
  EQUIPMENT_PROPERTY: {
    predicateCode: 'EQUIPMENT_PROPERTY',
    authoringModeKind: 'SELECTED',
    properties: ['FINESSE']
  },
  SOLE_WIELDED_WEAPON: { predicateCode: 'SOLE_WIELDED_WEAPON' },
  BOUND_BY_EFFECT: { predicateCode: 'BOUND_BY_EFFECT', effectIds: [SAMPLE_EFFECT_ID] },
  ATTACK_ABILITY: { predicateCode: 'ATTACK_ABILITY', ability: 'STRENGTH' },
  ATTACK_ACTIVATION: { predicateCode: 'ATTACK_ACTIVATION', activation: 'BONUS_ACTION' },
  ATTACK_ROLL_MODE: { predicateCode: 'ATTACK_ROLL_MODE', rollMode: 'ADVANTAGE' },
  ENEMY_NEAR_TARGET: { predicateCode: 'ENEMY_NEAR_TARGET', distance: { amount: 5, unit: 'FEET' } },
  TARGET_HAS_NOT_TAKEN_TURN: { predicateCode: 'TARGET_HAS_NOT_TAKEN_TURN' },
  TARGET_BELOW_MAXIMUM_HIT_POINTS: { predicateCode: 'TARGET_BELOW_MAXIMUM_HIT_POINTS' },
  MOVED_TOWARD_TARGET: {
    predicateCode: 'MOVED_TOWARD_TARGET',
    distance: { amount: 20, unit: 'FEET' }
  },
  HOLDER_IN_BRIGHT_LIGHT: { predicateCode: 'HOLDER_IN_BRIGHT_LIGHT', requiresDaylight: true },
  CONCENTRATION_SAVE: { predicateCode: 'CONCENTRATION_SAVE' },
  CONCENTRATION_DAMAGE_OVER: {
    predicateCode: 'CONCENTRATION_DAMAGE_OVER',
    over: 10,
    perSpellLevel: 1
  },
  EQUIPMENT_PROFICIENCY: {
    predicateCode: 'EQUIPMENT_PROFICIENCY',
    authoringModeKind: 'SELECTED',
    equipmentIds: [SAMPLE_WEAPON.id],
    level: 'FULL'
  },
  EQUIPMENT_PROPERTY_PROFICIENCY: {
    predicateCode: 'EQUIPMENT_PROPERTY_PROFICIENCY',
    authoringModeKind: 'SELECTED',
    properties: ['FINESSE']
  },
  SAVE_ABILITY_PROFICIENCY: {
    predicateCode: 'SAVE_ABILITY_PROFICIENCY',
    authoringModeKind: 'SELECTED',
    abilities: 'CHARISMA',
    level: 'FULL'
  },
  LANGUAGE_PROFICIENCY: {
    predicateCode: 'LANGUAGE_PROFICIENCY',
    authoringModeKind: 'SELECTED',
    languageIds: [SRD_LANGUAGES[0]!.id],
    level: 'FULL'
  },
  EQUIPMENT_EQUIPPED: {
    predicateCode: 'EQUIPMENT_EQUIPPED',
    authoringModeKind: 'SELECTED',
    equipmentIds: [SAMPLE_WEAPON.id]
  },
  DAMAGE_TYPE: {
    predicateCode: 'DAMAGE_TYPE',
    authoringModeKind: 'SELECTED',
    damageTypeIds: [SAMPLE_DAMAGE_TYPE_ID]
  },
  CAN_CAST_SPELL: { predicateCode: 'CAN_CAST_SPELL' },
  CAN_ACT: { predicateCode: 'CAN_ACT' },
  SPEED_ABOVE_ZERO: { predicateCode: 'SPEED_ABOVE_ZERO' },
  FREE_HAND: { predicateCode: 'FREE_HAND' },
  TURN_MOVEMENT: { predicateCode: 'TURN_MOVEMENT', distance: { amount: 10, unit: 'FEET' } },
  HOLDER_ACTIVE_EFFECT: { predicateCode: 'HOLDER_ACTIVE_EFFECT', effectIds: [SAMPLE_EFFECT_ID] },
  HOLDER_CONCENTRATION_COUNT: { predicateCode: 'HOLDER_CONCENTRATION_COUNT', min: 2 },
  ATTACK_ACTION_OTHER_WEAPON: {
    predicateCode: 'ATTACK_ACTION_OTHER_WEAPON',
    authoringModeKind: 'SELECTED',
    properties: ['LIGHT']
  },
  CHARACTER_LEVEL: { predicateCode: 'CHARACTER_LEVEL', min: 3 },
  CLASS_LEVEL: { predicateCode: 'CLASS_LEVEL', classIds: [sorcerer.id], min: 3 },
  SPELL_OBTAINED: { predicateCode: 'SPELL_OBTAINED', spellIds: [SAMPLE_SPELL.id] },
  FEAT_OBTAINED: { predicateCode: 'FEAT_OBTAINED', featIds: [SAMPLE_FEAT.id] },
  HERITAGE: {
    predicateCode: 'HERITAGE',
    authoringModeKind: 'SELECTED',
    heritageIds: [SAMPLE_HERITAGE_ID]
  },
  SKILL_PROFICIENCY: {
    predicateCode: 'SKILL_PROFICIENCY',
    authoringModeKind: 'SELECTED',
    skillIds: [SRD_SKILLS[0]!.id],
    level: 'FULL'
  },
  ABILITY_SCORE: {
    predicateCode: 'ABILITY_SCORE',
    abilities: 'STRENGTH',
    min: 15
  },
  WHILE_SOURCE_CARRIED: { predicateCode: 'WHILE_SOURCE_CARRIED' },
  WHILE_SOURCE_EQUIPPED: { predicateCode: 'WHILE_SOURCE_EQUIPPED' },
  WHILE_SOURCE_ATTUNED: { predicateCode: 'WHILE_SOURCE_ATTUNED' },
  CREATURE_TYPE: {
    predicateCode: 'CREATURE_TYPE',
    authoringModeKind: 'SELECTED',
    creatureTypeIds: [SAMPLE_CREATURE_TYPE_ID]
  },
  SOURCE_CREATURE_TYPE: {
    predicateCode: 'SOURCE_CREATURE_TYPE',
    authoringModeKind: 'SELECTED',
    creatureTypeIds: [SAMPLE_CREATURE_TYPE_ID]
  },
  SOURCE_TRAIT: {
    predicateCode: 'SOURCE_TRAIT',
    authoringModeKind: 'SELECTED',
    traits: ['MAGICAL']
  },
  CREATURE_SIZE: {
    predicateCode: 'CREATURE_SIZE',
    authoringModeKind: 'SELECTED',
    sizes: ['LARGE']
  },
  CREATURE_CONDITION: {
    predicateCode: 'CREATURE_CONDITION',
    authoringModeKind: 'SELECTED',
    conditionIds: [SAMPLE_CONDITION_ID]
  }
}

/** A facet of one context, asking the sample condition of `predicateCode` or none. */
export function sampleFacet(
  subject: NodeSubjectCode,
  predicateCode?: PredicateCode,
  constraint: 'INCLUDE' | 'EXCLUDE' = 'INCLUDE'
): FacetAuthored {
  return {
    id: testUuid(0xfa10),
    groups: [
      {
        id: testUuid(0xfa11),
        order: 1,
        contexts: [
          {
            id: testUuid(0xfa12),
            order: 1,
            subject,
            ...(CONTEXT_SELECTION[subject] === 'ALL_OR_NAMED' && { authoringModeKind: 'ALL' }),
            ...(subject === 'SUBCLASS' && { subclassIds: [SAMPLE_SUBCLASS_ID] }),
            ...(subject === 'RESOURCE' && { resourceIds: [SAMPLE_RESOURCE_ID] }),
            ...(predicateCode && {
              conditions: [
                {
                  id: testUuid(0xfa13),
                  order: 1,
                  kind: 'PREDICATE',
                  constraint,
                  ...FACET_CONDITION_SAMPLES[predicateCode]
                }
              ]
            })
          } as FacetAuthored['groups'][number]['contexts'][number]
        ]
      }
    ]
  }
}

/** A facet of one context that names which spells, items or resources it covers, and asks nothing else. */
export function sampleSelection(subject: NodeSubjectCode): FacetAuthored {
  const facet = sampleFacet(subject)
  return {
    ...facet,
    groups: facet.groups.map((group) => ({
      ...group,
      contexts: group.contexts.map((context) => ({
        ...context,
        authoringModeKind: 'SELECTED',
        ...(subject === 'SPELL' && { spellIds: [SAMPLE_SPELL.id] }),
        ...(subject === 'EQUIPMENT' && { equipmentIds: [SAMPLE_WEAPON.id] })
      })) as FacetAuthored['groups'][number]['contexts']
    }))
  }
}

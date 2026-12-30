import { SRD_ABILITY_DEFINITION_IDS as SRD_EFFECT_ABILITY_DEFINITION_IDS } from '../vocabulary.js'
import {
  ACTIVATION_CODE,
  PATH_CODE,
  PATH_GROUP_TYPE,
  CASTING_TIME_UNIT_CODE,
  EFFECT_KIND,
  SCALING,
  SCALING_AMOUNT_KIND,
  MEASUREMENT_UNIT_CODE,
  RANGE_KIND,
  SHAPE_KIND,
  SUBJECT,
  TARGET_SELECTION_KIND,
  TARGET_DISPOSITION_KIND,
  TRIGGER,
  SPELL_COMPONENT,
  type SpellAuthored
} from '@artificer-toolkit/shared'
import { CLASS_IDS, SPELL_IDS } from '../ids.js'
import { SRD_MAGIC_SCHOOLS, SRD_SYSTEM_ID, SRD_USER_ID } from '../vocabulary.js'
import { damageTypeId, spellChildId } from './shared.js'
function schoolId(code: string): string {
  const entry = SRD_MAGIC_SCHOOLS.find((s) => s.code === code)
  if (!entry)
    throw new Error(`SRD magic school vocabulary entry for ${code} required for spell source data.`)
  return entry.id
}
export const flameStrike: SpellAuthored = {
  kind: SUBJECT.SPELL,
  id: SPELL_IDS.FLAME_STRIKE,
  label: 'Flame Strike',
  description:
    '<p>A vertical column of divine fire roars down from the heavens in a location you specify. Each creature in a 10-foot-radius, 40-foot-high cylinder centered on a point within range must make a Dexterity saving throw. A creature takes 4d6 fire damage and 4d6 radiant damage on a failed save, or half as much damage on a successful one. At Higher Levels. When you cast this spell using a spell slot of 6th level or higher, the fire damage or the radiant damage (your choice) increases by 1d6 for each slot level above 5th.</p>',
  castingTime: { unit: CASTING_TIME_UNIT_CODE.ROUND, amount: 1 },
  classIds: [CLASS_IDS.CLERIC],
  components: [SPELL_COMPONENT.VERBAL, SPELL_COMPONENT.SOMATIC, SPELL_COMPONENT.MATERIAL],
  materialDescription: 'pinch of sulfur',
  magicSchoolId: schoolId('EVOCATION'),
  level: 5,
  effects: [
    {
      id: spellChildId(SPELL_IDS.FLAME_STRIKE, 0x210, 1),
      order: 1,
      invocation: {
        kind: 'ACTION' as const,
        triggerCode: TRIGGER.SAVING_THROW,
        savingThrow: {
          id: spellChildId(SPELL_IDS.FLAME_STRIKE, 0x211, 1),
          dcMethod: 'SOURCE_SAVE_DC',
          abilityDefinitionId: SRD_EFFECT_ABILITY_DEFINITION_IDS.DEXTERITY
        },
        activation: {
          code: ACTIVATION_CODE.ACTION,
          amount: 1
        },
        range: {
          id: spellChildId(SPELL_IDS.FLAME_STRIKE, 0x212, 1),
          rangeKind: RANGE_KIND.DISTANCE,
          amount: 60,
          unit: MEASUREMENT_UNIT_CODE.FEET
        },
        targeting: {
          selectionKind: TARGET_SELECTION_KIND.AREA_CONTENTS,
          dispositionKind: TARGET_DISPOSITION_KIND.ANY
        },
        shape: {
          id: spellChildId(SPELL_IDS.FLAME_STRIKE, 0x215, 1),
          shapeKind: SHAPE_KIND.CYLINDER,
          radius: { amount: 10, unit: MEASUREMENT_UNIT_CODE.FEET },
          height: { amount: 40, unit: MEASUREMENT_UNIT_CODE.FEET }
        }
      },
      paths: [
        {
          id: spellChildId(SPELL_IDS.FLAME_STRIKE, 0x213, 1),
          order: 1,
          pathCode: PATH_CODE.ON_SAVE_FAIL,
          groupType: PATH_GROUP_TYPE.SEQUENTIAL,
          originKind: 'SOURCE' as const,
          selectionKind: 'FIXED' as const,
          results: [
            {
              id: spellChildId(SPELL_IDS.FLAME_STRIKE, 0x213, 1) + '__result',
              order: 1,
              resultKind: 'SEQUENCE' as const,
              outcomes: [
                {
                  id: spellChildId(SPELL_IDS.FLAME_STRIKE, 0x213, 1),
                  effectKind: EFFECT_KIND.DAMAGE,
                  damageTypeId: damageTypeId('FIRE'),
                  valueKind: 'DICE',
                  scalingKind: SCALING.NONE,
                  diceConfig: '4d6'
                }
              ]
            }
          ]
        },
        {
          id: spellChildId(SPELL_IDS.FLAME_STRIKE, 0x213, 2),
          order: 2,
          pathCode: PATH_CODE.ON_SAVE_FAIL,
          groupType: PATH_GROUP_TYPE.SEQUENTIAL,
          originKind: 'SOURCE' as const,
          selectionKind: 'FIXED' as const,
          results: [
            {
              id: spellChildId(SPELL_IDS.FLAME_STRIKE, 0x213, 2) + '__result',
              order: 1,
              resultKind: 'SEQUENCE' as const,
              outcomes: [
                {
                  id: spellChildId(SPELL_IDS.FLAME_STRIKE, 0x213, 2),
                  effectKind: EFFECT_KIND.DAMAGE,
                  damageTypeId: damageTypeId('RADIANT'),
                  valueKind: 'DICE',
                  scalingKind: SCALING.NONE,
                  diceConfig: '4d6'
                }
              ]
            }
          ]
        },
        {
          id: spellChildId(SPELL_IDS.FLAME_STRIKE, 0x214, 1),
          order: 3,
          pathCode: PATH_CODE.ON_SAVE_SUCCESS,
          groupType: PATH_GROUP_TYPE.SEQUENTIAL,
          originKind: 'SOURCE' as const,
          selectionKind: 'FIXED' as const,
          results: [
            {
              id: spellChildId(SPELL_IDS.FLAME_STRIKE, 0x214, 1) + '__result',
              order: 1,
              resultKind: 'SEQUENCE' as const,
              outcomes: [
                {
                  id: spellChildId(SPELL_IDS.FLAME_STRIKE, 0x214, 1),
                  effectKind: EFFECT_KIND.DAMAGE,
                  damageTypeId: damageTypeId('FIRE'),
                  amountKind: SCALING_AMOUNT_KIND.HALF,
                  valueKind: 'DICE',
                  scalingKind: SCALING.NONE,
                  diceConfig: '4d6'
                }
              ]
            }
          ]
        },
        {
          id: spellChildId(SPELL_IDS.FLAME_STRIKE, 0x214, 2),
          order: 4,
          pathCode: PATH_CODE.ON_SAVE_SUCCESS,
          groupType: PATH_GROUP_TYPE.SEQUENTIAL,
          originKind: 'SOURCE' as const,
          selectionKind: 'FIXED' as const,
          results: [
            {
              id: spellChildId(SPELL_IDS.FLAME_STRIKE, 0x214, 2) + '__result',
              order: 1,
              resultKind: 'SEQUENCE' as const,
              outcomes: [
                {
                  id: spellChildId(SPELL_IDS.FLAME_STRIKE, 0x214, 2),
                  effectKind: EFFECT_KIND.DAMAGE,
                  damageTypeId: damageTypeId('RADIANT'),
                  amountKind: SCALING_AMOUNT_KIND.HALF,
                  valueKind: 'DICE',
                  scalingKind: SCALING.NONE,
                  diceConfig: '4d6'
                }
              ]
            }
          ]
        }
      ]
    }
  ],
  userId: SRD_USER_ID,
  systemId: SRD_SYSTEM_ID
}

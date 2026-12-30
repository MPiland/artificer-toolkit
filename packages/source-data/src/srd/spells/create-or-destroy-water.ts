import {
  ACTIVATION_CODE,
  PATH_CODE,
  PATH_GROUP_TYPE,
  CASTING_TIME_UNIT_CODE,
  EFFECT_KIND,
  MEASUREMENT_UNIT_CODE,
  RANGE_KIND,
  SCALABLE_SCALING_KIND,
  SCALING_SOURCE,
  SHAPE_KIND,
  SUBJECT,
  TARGET_SELECTION_KIND,
  TARGET_DISPOSITION_KIND,
  TRIGGER,
  SPELL_COMPONENT,
  type SpellAuthored
} from '@artificer-toolkit/shared'
import { CLASS_IDS, SPELL_IDS } from '../ids.js'
import { schoolId, spellChildId, SRD_SYSTEM_ID, SRD_USER_ID } from './shared.js'
export const createOrDestroyWater: SpellAuthored = {
  kind: SUBJECT.SPELL,
  id: SPELL_IDS.CREATE_OR_DESTROY_WATER,
  label: 'Create or Destroy Water',
  description:
    '<p>You either create or destroy water. Create Water. You create up to 10 gallons of clean water within range in an open container. Alternatively, the water falls as rain in a 30-foot cube within range, extinguishing exposed flames in the area. Destroy Water. You destroy up to 10 gallons of water in an open container within range. Alternatively, you destroy fog in a 30-foot cube within range. At Higher Levels. When you cast this spell using a spell slot of 2nd level or higher, you create or destroy 10 additional gallons of water, or the size of the cube increases by 5 feet, for each slot level above 1st.</p>',
  castingTime: { unit: CASTING_TIME_UNIT_CODE.ROUND, amount: 1 },
  level: 1,
  classIds: [CLASS_IDS.CLERIC, CLASS_IDS.DRUID],
  components: [SPELL_COMPONENT.VERBAL, SPELL_COMPONENT.SOMATIC, SPELL_COMPONENT.MATERIAL],
  materialDescription: 'a drop of water if creating water or a few grains of sand if destroying it',
  magicSchoolId: schoolId('TRANSMUTATION'),
  effects: [
    {
      id: spellChildId(SPELL_IDS.CREATE_OR_DESTROY_WATER, 0x210, 1),
      order: 1,
      invocation: {
        kind: 'ACTION' as const,
        triggerCode: TRIGGER.ACTIVATED,
        activation: {
          code: ACTIVATION_CODE.ACTION,
          amount: 1
        },
        range: {
          id: spellChildId(SPELL_IDS.CREATE_OR_DESTROY_WATER, 0x211, 1),
          rangeKind: RANGE_KIND.DISTANCE,
          amount: 30,
          unit: MEASUREMENT_UNIT_CODE.FEET
        },
        targeting: {
          selectionKind: TARGET_SELECTION_KIND.AREA_CONTENTS,
          dispositionKind: TARGET_DISPOSITION_KIND.ANY
        },
        // A 30-foot cube within range, 5 feet larger for each slot level above 1st (SRD 5.1, Create
        // or Destroy Water).
        shape: {
          id: spellChildId(SPELL_IDS.CREATE_OR_DESTROY_WATER, 0x214, 1),
          shapeKind: SHAPE_KIND.CUBE,
          edgeLength: {
            amount: 30,
            unit: MEASUREMENT_UNIT_CODE.FEET,
            scaling: {
              scalingKind: SCALABLE_SCALING_KIND.BREAKPOINTS,
              scalingSource: SCALING_SOURCE.SPELL_CAST_LEVEL,
              breakpoints: Array.from({ length: 8 }, (_, index) => ({
                id: spellChildId(SPELL_IDS.CREATE_OR_DESTROY_WATER, 0x215, index + 1),
                level: index + 2,
                order: index + 1,
                value: { amount: 35 + index * 5, unit: MEASUREMENT_UNIT_CODE.FEET }
              }))
            }
          }
        }
      },
      paths: [
        {
          id: spellChildId(SPELL_IDS.CREATE_OR_DESTROY_WATER, 0x212, 1),
          order: 1,
          pathCode: PATH_CODE.ON_USE,
          groupType: PATH_GROUP_TYPE.SINGLE,
          originKind: 'SOURCE' as const,
          selectionKind: 'FIXED' as const,
          results: [
            {
              id: spellChildId(SPELL_IDS.CREATE_OR_DESTROY_WATER, 0x212, 1) + '__result',
              order: 1,
              resultKind: 'SINGLE' as const,
              outcomes: [
                {
                  id: spellChildId(SPELL_IDS.CREATE_OR_DESTROY_WATER, 0x212, 1),
                  effectKind: EFFECT_KIND.MANUAL_ADJUDICATION,
                  label: 'Resolve Water in the Area',
                  reasonCode: 'EXTERNAL_WORLD_STATE' as const,
                  instructions: 'You either create or destroy water.'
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

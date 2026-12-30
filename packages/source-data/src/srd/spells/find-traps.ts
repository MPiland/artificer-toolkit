import {
  TARGET_DISPOSITION_KIND,
  ACTIVATION_CODE,
  PATH_CODE,
  PATH_GROUP_TYPE,
  CASTING_TIME_UNIT_CODE,
  EFFECT_KIND,
  MEASUREMENT_UNIT_CODE,
  RANGE_KIND,
  SHAPE_KIND,
  SUBJECT,
  TRIGGER,
  SPELL_COMPONENT,
  type SpellAuthored
} from '@artificer-toolkit/shared'
import { CLASS_IDS, SPELL_IDS } from '../ids.js'
import { schoolId, spellChildId, SRD_SYSTEM_ID, SRD_USER_ID } from './shared.js'
export const findTraps: SpellAuthored = {
  kind: SUBJECT.SPELL,
  id: SPELL_IDS.FIND_TRAPS,
  label: 'Find Traps',
  description:
    "<p>You sense the presence of any trap within range that is within line of sight. A trap, for the purpose of this spell, includes anything that would inflict a sudden or unexpected effect you consider harmful or undesirable, which was specifically intended as such by its creator. Thus, the spell would sense an area affected by the alarm spell, a glyph of warding, or a mechanical pit trap, but it would not reveal a natural weakness in the floor, an unstable ceiling, or a hidden sinkhole. This spell merely reveals that a trap is present. You don't learn the location of each trap, but you do learn the general nature of the danger posed by a trap you sense.</p>",
  castingTime: { unit: CASTING_TIME_UNIT_CODE.ROUND, amount: 1 },
  level: 2,
  classIds: [CLASS_IDS.CLERIC, CLASS_IDS.DRUID, CLASS_IDS.RANGER],
  components: [SPELL_COMPONENT.VERBAL, SPELL_COMPONENT.SOMATIC],
  magicSchoolId: schoolId('DIVINATION'),
  effects: [
    {
      id: spellChildId(SPELL_IDS.FIND_TRAPS, 0x210, 1),
      order: 1,
      invocation: {
        kind: 'ACTION' as const,
        triggerCode: TRIGGER.ACTIVATED,
        activation: {
          code: ACTIVATION_CODE.ACTION,
          amount: 1
        },
        range: {
          id: spellChildId(SPELL_IDS.FIND_TRAPS, 0x211, 1),
          rangeKind: RANGE_KIND.DISTANCE,
          amount: 120,
          unit: MEASUREMENT_UNIT_CODE.FEET
        },
        targeting: {
          selectionKind: 'AREA_CONTENTS',
          dispositionKind: TARGET_DISPOSITION_KIND.ANY
        },
        // "Any trap within range": the range is a sphere around the caster.
        shape: {
          id: spellChildId(SPELL_IDS.FIND_TRAPS, 0x213, 1),
          shapeKind: SHAPE_KIND.SPHERE,
          radius: {
            amount: 120,
            unit: MEASUREMENT_UNIT_CODE.FEET
          },
          centeredOnUser: true
        }
      },
      paths: [
        {
          id: spellChildId(SPELL_IDS.FIND_TRAPS, 0x212, 1),
          order: 1,
          pathCode: PATH_CODE.ON_USE,
          groupType: PATH_GROUP_TYPE.SINGLE,
          originKind: 'SOURCE' as const,
          selectionKind: 'FIXED' as const,
          results: [
            {
              id: spellChildId(SPELL_IDS.FIND_TRAPS, 0x212, 1) + '__result',
              order: 1,
              resultKind: 'SINGLE' as const,
              outcomes: [
                {
                  id: spellChildId(SPELL_IDS.FIND_TRAPS, 0x212, 1),
                  effectKind: EFFECT_KIND.MANUAL_ADJUDICATION,
                  label: 'Reveal Nearby Traps',
                  reasonCode: 'EXTERNAL_WORLD_STATE' as const,
                  instructions:
                    'You sense the presence of any trap within range that is within line of sight.'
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

import {
  ACTIVATION_CODE,
  PATH_CODE,
  PATH_GROUP_TYPE,
  CASTING_TIME_UNIT_CODE,
  DURATION_KIND,
  EFFECT_KIND,
  MANIFEST_KIND,
  MEASUREMENT_UNIT_CODE,
  RANGE_KIND,
  SHAPE_KIND,
  SUBJECT,
  TARGET_SELECTION_KIND,
  TARGET_DISPOSITION_KIND,
  TRIGGER,
  SPELL_ATTRIBUTE,
  SPELL_COMPONENT,
  type SpellAuthored
} from '@artificer-toolkit/shared'
import { CLASS_IDS, SPELL_IDS } from '../ids.js'
import { schoolId, spellChildId, SRD_SYSTEM_ID, SRD_USER_ID } from './shared.js'
export const wallOfForce: SpellAuthored = {
  kind: SUBJECT.SPELL,
  id: SPELL_IDS.WALL_OF_FORCE,
  label: 'Wall of Force',
  description:
    "<p>An invisible wall of force springs into existence at a point you choose within range. The wall appears in any orientation you choose, as a horizontal or vertical barrier or at an angle. It can be free floating or resting on a solid surface. You can form it into a hemispherical dome or a sphere with a radius of up to 10 feet, or you can shape a flat surface made up of ten 10-foot-by-10-foot panels. Each panel must be contiguous with another panel. In any form, the wall is 1/4 inch thick. It lasts for the duration. If the wall cuts through a creature's space when it appears, the creature is pushed to one side of the wall (your choice which side). Nothing can physically pass through the wall. It is immune to all damage and can't be dispelled by dispel magic. A disintegrate spell destroys the wall instantly, however. The wall also extends into the Ethereal Plane, blocking ethereal travel through the wall.</p>",
  castingTime: { unit: CASTING_TIME_UNIT_CODE.ROUND, amount: 1 },
  level: 5,
  classIds: [CLASS_IDS.WIZARD],
  components: [SPELL_COMPONENT.VERBAL, SPELL_COMPONENT.SOMATIC, SPELL_COMPONENT.MATERIAL],
  materialDescription: 'a pinch of powder made by crushing a clear gemstone',
  magicSchoolId: schoolId('EVOCATION'),
  attributes: [SPELL_ATTRIBUTE.CONCENTRATION],
  effects: [
    {
      id: spellChildId(SPELL_IDS.WALL_OF_FORCE, 0x210, 1),
      order: 1,
      invocation: {
        kind: 'ACTION' as const,
        triggerCode: TRIGGER.ACTIVATED,
        activation: {
          code: ACTIVATION_CODE.ACTION,
          amount: 1
        },
        range: {
          id: spellChildId(SPELL_IDS.WALL_OF_FORCE, 0x201, 1),
          rangeKind: RANGE_KIND.DISTANCE,
          amount: 120,
          unit: MEASUREMENT_UNIT_CODE.FEET
        },
        targeting: {
          selectionKind: TARGET_SELECTION_KIND.AREA_CONTENTS,
          dispositionKind: TARGET_DISPOSITION_KIND.ANY
        }
      },
      paths: [
        {
          id: spellChildId(SPELL_IDS.WALL_OF_FORCE, 0x212, 1),
          order: 1,
          pathCode: PATH_CODE.ON_USE,
          groupType: PATH_GROUP_TYPE.SINGLE,
          originKind: 'SOURCE' as const,
          selectionKind: 'FIXED' as const,
          results: [
            {
              id: spellChildId(SPELL_IDS.WALL_OF_FORCE, 0x212, 1) + '__result',
              order: 1,
              resultKind: 'SINGLE' as const,
              duration: {
                id: spellChildId(SPELL_IDS.WALL_OF_FORCE, 0x202, 1),
                durationKind: DURATION_KIND.MINUTE,
                amount: 10
              },
              outcomes: [
                {
                  id: spellChildId(SPELL_IDS.WALL_OF_FORCE, 0x212, 1),
                  effectKind: EFFECT_KIND.MANIFEST,
                  manifestKind: MANIFEST_KIND.ZONE,
                  attachmentKind: 'PLACED_SPACE',
                  label: 'Wall of Force',
                  // "a flat surface made up of ten 10-foot-by-10-foot panels", "1/4 inch thick"
                  shape: {
                    id: spellChildId(SPELL_IDS.WALL_OF_FORCE, 0x214, 1),
                    shapeKind: SHAPE_KIND.WALL,
                    length: { amount: 100, unit: MEASUREMENT_UNIT_CODE.FEET },
                    height: { amount: 10, unit: MEASUREMENT_UNIT_CODE.FEET },
                    thickness: { amount: 0.25, unit: MEASUREMENT_UNIT_CODE.INCHES }
                  },
                  // "Nothing can physically pass through the wall."
                  components: [
                    {
                      id: spellChildId(SPELL_IDS.WALL_OF_FORCE, 0x215, 1),
                      order: 1,
                      label: 'Wall of Force',
                      blockingRules: ['CREATURE_MOVEMENT']
                    }
                  ]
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

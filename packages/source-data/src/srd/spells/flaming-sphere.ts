import {
  ACTIVATION_CODE,
  PATH_CODE,
  PATH_GROUP_TYPE,
  CASTING_TIME_UNIT_CODE,
  DAMAGE_VALUE_KIND,
  EFFECT_KIND,
  MANIFEST_KIND,
  MEASUREMENT_UNIT_CODE,
  RANGE_KIND,
  SCALING,
  SCALING_AMOUNT_KIND,
  SCALING_SOURCE,
  SHAPE_KIND,
  SPELL_ATTRIBUTE,
  SUBJECT,
  TARGET_SELECTION_KIND,
  TARGET_DISPOSITION_KIND,
  TRIGGER,
  SPELL_COMPONENT,
  type SpellAuthored
} from '@artificer-toolkit/shared'
import { CLASS_IDS, SPELL_IDS } from '../ids.js'
import { SRD_ABILITY_DEFINITION_IDS } from '../vocabulary.js'
import { damageTypeId, schoolId, spellChildId, SRD_SYSTEM_ID, SRD_USER_ID } from './shared.js'
/**
 * The space within 5 feet of the 5-foot sphere: on the grid, the sphere's square and every square
 * around it, a 15-foot cube centered on the sphere.
 */
const reach = (kind: number) => ({
  id: spellChildId(SPELL_IDS.FLAMING_SPHERE, kind, 1),
  shapeKind: SHAPE_KIND.CUBE,
  edgeLength: { amount: 15, unit: MEASUREMENT_UNIT_CODE.FEET }
})
/** The sphere's fire damage: 2d6 cast at the 2nd level, and 1d6 more for each slot level above it. */
const sphereDamage = (kind: number) => ({
  id: spellChildId(SPELL_IDS.FLAMING_SPHERE, kind, 1),
  effectKind: EFFECT_KIND.DAMAGE,
  damageTypeId: damageTypeId('FIRE'),
  valueKind: DAMAGE_VALUE_KIND.DICE,
  scalingKind: SCALING.PER_LEVEL,
  scalingSource: SCALING_SOURCE.SPELL_CAST_LEVEL,
  levels: Array.from({ length: 8 }, (_, index) => ({
    id: spellChildId(SPELL_IDS.FLAMING_SPHERE, kind, index + 2),
    level: index + 2,
    order: index + 1,
    diceConfig: `${index + 2}d6`
  }))
})
export const flamingSphere: SpellAuthored = {
  kind: SUBJECT.SPELL,
  id: SPELL_IDS.FLAMING_SPHERE,
  label: 'Flaming Sphere',
  description:
    "<p>A 5-foot-diameter sphere of fire appears in an unoccupied space of your choice within range and lasts for the duration. Any creature that ends its turn within 5 feet of the sphere must make a Dexterity saving throw. The creature takes 2d6 fire damage on a failed save, or half as much damage on a successful one. As a bonus action, you can move the sphere up to 30 feet. If you ram the sphere into a creature, that creature must make the saving throw against the sphere's damage, and the sphere stops moving this turn. When you move the sphere, you can direct it over barriers up to 5 feet tall and jump it across pits up to 10 feet wide. The sphere ignites flammable objects not being worn or carried, and it sheds bright light in a 20-foot radius and dim light for an additional 20 feet. At Higher Levels. When you cast this spell using a spell slot of 3rd level or higher, the damage increases by 1d6 for each slot level above 2nd.</p>",
  castingTime: { unit: CASTING_TIME_UNIT_CODE.ROUND, amount: 1 },
  level: 2,
  classIds: [CLASS_IDS.DRUID, CLASS_IDS.WIZARD],
  components: [SPELL_COMPONENT.VERBAL, SPELL_COMPONENT.SOMATIC, SPELL_COMPONENT.MATERIAL],
  materialDescription: 'a bit of tallow, a pinch of brimstone, and a dusting of powdered iron',
  magicSchoolId: schoolId('CONJURATION'),
  attributes: [SPELL_ATTRIBUTE.CONCENTRATION],
  effects: [
    {
      id: spellChildId(SPELL_IDS.FLAMING_SPHERE, 0x210, 1),
      order: 1,
      invocation: {
        kind: 'ACTION' as const,
        triggerCode: TRIGGER.ACTIVATED,
        activation: {
          code: ACTIVATION_CODE.ACTION,
          amount: 1
        },
        range: {
          id: spellChildId(SPELL_IDS.FLAMING_SPHERE, 0x211, 1),
          rangeKind: RANGE_KIND.DISTANCE,
          amount: 60,
          unit: MEASUREMENT_UNIT_CODE.FEET
        },
        shape: reach(0x215),
        targeting: {
          selectionKind: TARGET_SELECTION_KIND.AREA_CONTENTS,
          dispositionKind: TARGET_DISPOSITION_KIND.ANY
        }
      },
      paths: [
        {
          id: spellChildId(SPELL_IDS.FLAMING_SPHERE, 0x212, 1),
          order: 1,
          pathCode: PATH_CODE.ON_USE,
          groupType: PATH_GROUP_TYPE.SINGLE,
          originKind: 'SOURCE' as const,
          selectionKind: 'FIXED' as const,
          results: [
            {
              id: spellChildId(SPELL_IDS.FLAMING_SPHERE, 0x212, 1) + '__result',
              order: 1,
              resultKind: 'SINGLE' as const,
              duration: {
                id: spellChildId(SPELL_IDS.FLAMING_SPHERE, 0x214, 1),
                durationKind: 'MINUTE',
                amount: 1
              },
              outcomes: [
                {
                  id: spellChildId(SPELL_IDS.FLAMING_SPHERE, 0x212, 1),
                  effectKind: EFFECT_KIND.MANIFEST,
                  manifestKind: MANIFEST_KIND.ZONE,
                  attachmentKind: 'PLACED_SPACE',
                  label: 'Flaming Sphere',
                  shape: reach(0x220),
                  move: {
                    activation: ACTIVATION_CODE.BONUS_ACTION,
                    maxDistance: { amount: 30, unit: MEASUREMENT_UNIT_CODE.FEET }
                  },
                  components: [
                    {
                      id: spellChildId(SPELL_IDS.FLAMING_SPHERE, 0x221, 1),
                      order: 1,
                      label: 'End a turn beside the sphere',
                      interactionKinds: ['END_TURN_IN_SPACE' as const],
                      behaviors: [
                        {
                          id: spellChildId(SPELL_IDS.FLAMING_SPHERE, 0x222, 1),
                          order: 1,
                          invocation: {
                            kind: 'PASSIVE' as const,
                            triggerCode: TRIGGER.SAVING_THROW,
                            savingThrow: {
                              id: spellChildId(SPELL_IDS.FLAMING_SPHERE, 0x223, 1),
                              dcMethod: 'SOURCE_SAVE_DC' as const,
                              abilityDefinitionId: SRD_ABILITY_DEFINITION_IDS.DEXTERITY
                            },
                            range: {
                              id: spellChildId(SPELL_IDS.FLAMING_SPHERE, 0x224, 1),
                              rangeKind: RANGE_KIND.SELF
                            }
                          },
                          paths: [
                            {
                              id: spellChildId(SPELL_IDS.FLAMING_SPHERE, 0x225, 1),
                              order: 1,
                              pathCode: PATH_CODE.ON_SAVE_FAIL,
                              groupType: PATH_GROUP_TYPE.SINGLE,
                              originKind: 'SOURCE' as const,
                              selectionKind: 'FIXED' as const,
                              results: [
                                {
                                  id: `${spellChildId(SPELL_IDS.FLAMING_SPHERE, 0x225, 1)}__result`,
                                  order: 1,
                                  resultKind: 'SINGLE' as const,
                                  outcomes: [sphereDamage(0x226)]
                                }
                              ]
                            },
                            {
                              id: spellChildId(SPELL_IDS.FLAMING_SPHERE, 0x227, 1),
                              order: 2,
                              pathCode: PATH_CODE.ON_SAVE_SUCCESS,
                              groupType: PATH_GROUP_TYPE.SINGLE,
                              originKind: 'SOURCE' as const,
                              selectionKind: 'FIXED' as const,
                              results: [
                                {
                                  id: `${spellChildId(SPELL_IDS.FLAMING_SPHERE, 0x227, 1)}__result`,
                                  order: 1,
                                  resultKind: 'SINGLE' as const,
                                  outcomes: [
                                    { ...sphereDamage(0x228), amountKind: SCALING_AMOUNT_KIND.HALF }
                                  ]
                                }
                              ]
                            }
                          ]
                        }
                      ]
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

import {
  ACTIVATION_CODE,
  PATH_CODE,
  PATH_GROUP_TYPE,
  CASTING_TIME_UNIT_CODE,
  EFFECT_KIND,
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
import { schoolId, spellChildId, SRD_SYSTEM_ID, SRD_USER_ID } from './shared.js'
export const fabricate: SpellAuthored = {
  kind: SUBJECT.SPELL,
  id: SPELL_IDS.FABRICATE,
  label: 'Fabricate',
  description:
    "<p>You convert raw materials into products of the same material. For example, you can fabricate a wooden bridge from a clump of trees, a rope from a patch of hemp, and clothes from flax or wool. Choose raw materials that you can see within range. You can fabricate a Large or smaller object (contained within a 10-foot cube, or eight connected 5-foot cubes), given a sufficient quantity of raw material. If you are working with metal, stone, or another mineral substance, however, the fabricated object can be no larger than Medium (contained within a single 5-foot cube). The quality of objects made by the spell is commensurate with the quality of the raw materials. Creatures or magic items can't be created or transmuted by this spell. You also can't use it to create items that ordinarily require a high degree of craftsmanship, such as jewelry, weapons, glass, or armor, unless you have proficiency with the type of artisan's tools used to craft such objects.</p>",
  castingTime: { unit: CASTING_TIME_UNIT_CODE.MINUTE, amount: 10 },
  level: 4,
  classIds: [CLASS_IDS.WIZARD],
  components: [SPELL_COMPONENT.VERBAL, SPELL_COMPONENT.SOMATIC],
  magicSchoolId: schoolId('TRANSMUTATION'),
  userId: SRD_USER_ID,
  systemId: SRD_SYSTEM_ID,
  effects: [
    {
      id: spellChildId(SPELL_IDS.FABRICATE, 0x210, 1),
      order: 1,
      invocation: {
        kind: 'ACTION' as const,
        triggerCode: TRIGGER.ACTIVATED,
        activation: {
          code: ACTIVATION_CODE.ACTION,
          amount: 1
        },
        range: {
          id: spellChildId(SPELL_IDS.FABRICATE, 0x211, 1),
          // "Range: 120 feet"
          rangeKind: RANGE_KIND.DISTANCE,
          amount: 120,
          unit: MEASUREMENT_UNIT_CODE.FEET
        },
        // "a Large or smaller object (contained within a 10-foot cube"
        shape: {
          id: spellChildId(SPELL_IDS.FABRICATE, 0x213, 1),
          shapeKind: SHAPE_KIND.CUBE,
          edgeLength: { amount: 10, unit: MEASUREMENT_UNIT_CODE.FEET }
        },
        targeting: {
          selectionKind: TARGET_SELECTION_KIND.AREA_CONTENTS,
          dispositionKind: TARGET_DISPOSITION_KIND.ANY
        }
      },
      paths: [
        {
          id: spellChildId(SPELL_IDS.FABRICATE, 0x212, 1),
          order: 1,
          pathCode: PATH_CODE.ON_USE,
          groupType: PATH_GROUP_TYPE.SINGLE,
          originKind: 'SOURCE' as const,
          selectionKind: 'FIXED' as const,
          results: [
            {
              id: spellChildId(SPELL_IDS.FABRICATE, 0x212, 1) + '__result',
              order: 1,
              resultKind: 'SINGLE' as const,
              outcomes: [
                {
                  id: spellChildId(SPELL_IDS.FABRICATE, 0x212, 1),
                  effectKind: EFFECT_KIND.MANUAL_ADJUDICATION,
                  label: 'Choose the Fabricated Product',
                  reasonCode: 'PLAYER_DECLARATION' as const,
                  instructions: 'You convert raw materials into products of the same material.'
                }
              ]
            }
          ]
        }
      ]
    }
  ]
}

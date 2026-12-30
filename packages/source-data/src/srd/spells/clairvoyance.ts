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
  SPELL_ATTRIBUTE,
  SUBJECT,
  TARGET_SELECTION_KIND,
  TARGET_DISPOSITION_KIND,
  TRIGGER,
  SPELL_COMPONENT,
  type SpellAuthored
} from '@artificer-toolkit/shared'
import { CLASS_IDS, SPELL_IDS } from '../ids.js'
import { SIZE_CODE } from '../sizes.js'
import { schoolId, spellChildId, SRD_SYSTEM_ID, SRD_USER_ID } from './shared.js'
export const clairvoyance: SpellAuthored = {
  kind: SUBJECT.SPELL,
  id: SPELL_IDS.CLAIRVOYANCE,
  label: 'Clairvoyance',
  description:
    "<p>You create an invisible sensor within range in a location familiar to you (a place you have visited or seen before) or in an obvious location that is unfamiliar to you (such as behind a door, around a corner, or in a grove of trees). The sensor remains in place for the duration, and it can't be attacked or otherwise interacted with. When you cast the spell, you choose seeing or hearing. You can use the chosen sense through the sensor as if you were in its space. As your action, you can switch between seeing and hearing.</p><p>A creature that can see the sensor (such as a creature benefiting from see invisibility or truesight) sees a luminous, intangible orb about the size of your fist.</p>",
  castingTime: { unit: CASTING_TIME_UNIT_CODE.MINUTE, amount: 10 },
  level: 3,
  classIds: [CLASS_IDS.BARD, CLASS_IDS.CLERIC, CLASS_IDS.SORCERER, CLASS_IDS.WIZARD],
  components: [SPELL_COMPONENT.VERBAL, SPELL_COMPONENT.SOMATIC, SPELL_COMPONENT.MATERIAL],
  materialDescription:
    'a focus worth at least 100 gp, either a jeweled horn for hearing or a glass eye for seeing',
  magicSchoolId: schoolId('DIVINATION'),
  attributes: [SPELL_ATTRIBUTE.CONCENTRATION],
  effects: [
    {
      id: spellChildId(SPELL_IDS.CLAIRVOYANCE, 0x210, 1),
      order: 1,
      invocation: {
        kind: 'ACTION' as const,
        triggerCode: TRIGGER.ACTIVATED,
        activation: {
          code: ACTIVATION_CODE.ACTION,
          amount: 1
        },
        range: {
          id: spellChildId(SPELL_IDS.CLAIRVOYANCE, 0x211, 1),
          rangeKind: RANGE_KIND.DISTANCE,
          amount: 1,
          unit: MEASUREMENT_UNIT_CODE.MILES
        },
        targeting: {
          selectionKind: TARGET_SELECTION_KIND.AREA_CONTENTS,
          dispositionKind: TARGET_DISPOSITION_KIND.ANY
        }
      },
      paths: [
        {
          id: spellChildId(SPELL_IDS.CLAIRVOYANCE, 0x212, 1),
          order: 1,
          pathCode: PATH_CODE.ON_USE,
          groupType: PATH_GROUP_TYPE.SINGLE,
          originKind: 'SOURCE' as const,
          selectionKind: 'FIXED' as const,
          results: [
            {
              id: spellChildId(SPELL_IDS.CLAIRVOYANCE, 0x212, 1) + '__result',
              order: 1,
              resultKind: 'SINGLE' as const,
              duration: {
                id: spellChildId(SPELL_IDS.CLAIRVOYANCE, 0x213, 1),
                durationKind: DURATION_KIND.MINUTE,
                amount: 10
              },
              outcomes: [
                {
                  id: spellChildId(SPELL_IDS.CLAIRVOYANCE, 0x212, 1),
                  effectKind: EFFECT_KIND.MANIFEST,
                  // The sensor is an unmoving token held by Concentration; the seeing or hearing choice and
                  // perceiving through it are the GM's from the description.
                  manifestKind: MANIFEST_KIND.SUMMON,
                  label: 'Sensor',
                  statBlock: {
                    size: SIZE_CODE.TINY,
                    damageabilityKind: 'INVULNERABLE',
                    visibilityKind: 'INVISIBLE',
                    occupiesSpace: false
                  }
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

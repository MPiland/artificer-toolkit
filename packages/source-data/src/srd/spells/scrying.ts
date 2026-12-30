import {
  TARGET_DISPOSITION_KIND,
  ACTIVATION_CODE,
  PATH_CODE,
  PATH_GROUP_TYPE,
  CASTING_TIME_UNIT_CODE,
  DURATION_KIND,
  EFFECT_KIND,
  MANIFEST_KIND,
  RANGE_KIND,
  SUBJECT,
  TARGET_SELECTION_KIND,
  TRIGGER,
  SPELL_ATTRIBUTE,
  SPELL_COMPONENT,
  type SpellAuthored
} from '@artificer-toolkit/shared'
import { CLASS_IDS, SPELL_IDS } from '../ids.js'
import { SIZE_CODE } from '../sizes.js'
import { schoolId, spellChildId, SRD_SYSTEM_ID, SRD_USER_ID } from './shared.js'
export const scrying: SpellAuthored = {
  kind: SUBJECT.SPELL,
  id: SPELL_IDS.SCRYING,
  label: 'Scrying',
  description:
    "<p>You can see and hear a particular creature you choose that is on the same plane of existence as you. The target must make a Wisdom saving throw, which is modified by how well you know the target and the sort of physical connection you have to it. If a target knows you're casting this spell, it can fail the saving throw voluntarily if it wants to be observed. Knowledge Save Modifier</p><p>Firsthand (you have met the target) +0</p><p>Connection Save Modifier</p><p>Possession or garment -4</p><p>On a successful save, the target isn't affected, and you can't use this spell against it again for 24 hours. On a failed save, the spell creates an invisible sensor within 10 feet of the target. You can see and hear through the sensor as if you were there. The sensor moves with the target, remaining within 10 feet of it for the duration. A creature that can see invisible objects sees the sensor as a luminous orb about the size of your fist. Instead of targeting a creature, you can choose a location you have seen before as the target of this spell. When you do, the sensor appears at that location and doesn't move.</p>",
  castingTime: { unit: CASTING_TIME_UNIT_CODE.MINUTE, amount: 10 },
  level: 5,
  classIds: [
    CLASS_IDS.BARD,
    CLASS_IDS.CLERIC,
    CLASS_IDS.DRUID,
    CLASS_IDS.WARLOCK,
    CLASS_IDS.WIZARD
  ],
  components: [SPELL_COMPONENT.VERBAL, SPELL_COMPONENT.SOMATIC, SPELL_COMPONENT.MATERIAL],
  materialDescription:
    'a focus worth at least 1,000 gp, such as a crystal ball, a silver mirror, or a font filled with holy water',
  magicSchoolId: schoolId('DIVINATION'),
  attributes: [SPELL_ATTRIBUTE.CONCENTRATION],
  effects: [
    {
      id: spellChildId(SPELL_IDS.SCRYING, 0x210, 1),
      order: 1,
      invocation: {
        kind: 'ACTION' as const,
        triggerCode: TRIGGER.ACTIVATED,
        activation: {
          code: ACTIVATION_CODE.ACTION,
          amount: 1
        },
        range: {
          id: spellChildId(SPELL_IDS.SCRYING, 0x211, 1),
          rangeKind: RANGE_KIND.UNLIMITED
        },
        targeting: {
          selectionKind: TARGET_SELECTION_KIND.AREA_CONTENTS,
          dispositionKind: TARGET_DISPOSITION_KIND.ANY
        }
      },
      paths: [
        {
          id: spellChildId(SPELL_IDS.SCRYING, 0x212, 1),
          order: 1,
          pathCode: PATH_CODE.ON_USE,
          groupType: PATH_GROUP_TYPE.SEQUENTIAL,
          originKind: 'SOURCE' as const,
          selectionKind: 'FIXED' as const,
          results: [
            {
              id: spellChildId(SPELL_IDS.SCRYING, 0x212, 1) + '__result',
              order: 1,
              resultKind: 'SEQUENCE' as const,
              duration: {
                id: spellChildId(SPELL_IDS.SCRYING, 0x213, 1),
                durationKind: DURATION_KIND.MINUTE,
                amount: 10
              },
              outcomes: [
                {
                  id: spellChildId(SPELL_IDS.SCRYING, 0x212, 1),
                  effectKind: EFFECT_KIND.MANIFEST,
                  // The caster places the sensor near the target; the Wisdom save, familiarity modifiers and
                  // seeing and hearing through it are the GM's from the description.
                  manifestKind: MANIFEST_KIND.SUMMON,
                  label: 'Sensor',
                  statBlock: {
                    size: SIZE_CODE.TINY,
                    damageabilityKind: 'INVULNERABLE',
                    visibilityKind: 'INVISIBLE',
                    occupiesSpace: false
                  }
                },
                {
                  id: spellChildId(SPELL_IDS.SCRYING, 0x2f0, 1),
                  effectKind: EFFECT_KIND.MANUAL_ADJUDICATION,
                  label: "The target's saving throw",
                  reasonCode: 'GM_CHOICE' as const,
                  instructions:
                    "The game places the sensor without a saving throw. A creature chosen as the target first makes a Wisdom saving throw against the spell save DC, modified by the caster's knowledge of it and connection to it as the spell's tables list (a target can choose to fail). On a success the spell has no effect: the GM removes the sensor, and the caster can't use this spell against that target again for 24 hours. A location seen before needs no save."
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

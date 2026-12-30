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
import { CLASS_IDS, CREATURE_IDS, SPELL_IDS } from '../ids.js'
import { conjuredCreatureForms } from './conjuredCreatureForms.js'
import { schoolId, spellChildId, SRD_SYSTEM_ID, SRD_USER_ID } from './shared.js'
const elementalForms = [
  [CREATURE_IDS.AZER, 'Azer', 1],
  [CREATURE_IDS.DUST_MEPHIT, 'Dust Mephit', 4],
  [CREATURE_IDS.GARGOYLE, 'Gargoyle', 1],
  [CREATURE_IDS.ICE_MEPHIT, 'Ice Mephit', 4],
  [CREATURE_IDS.MAGMA_MEPHIT, 'Magma Mephit', 4],
  [CREATURE_IDS.MAGMIN, 'Magmin', 4],
  [CREATURE_IDS.STEAM_MEPHIT, 'Steam Mephit', 8]
] as const
export const conjureMinorElementals: SpellAuthored = {
  kind: SUBJECT.SPELL,
  id: SPELL_IDS.CONJURE_MINOR_ELEMENTALS,
  label: 'Conjure Minor Elementals',
  description:
    "<p>You summon elementals that appear in unoccupied spaces that you can see within range. You choose one the following options for what appears: * One elemental of challenge rating 2 or lower * Two elementals of challenge rating 1 or lower * Four elementals of challenge rating 1/2 or lower * Eight elementals of challenge rating 1/4 or lower. An elemental summoned by this spell disappears when it drops to 0 hit points or when the spell ends. The summoned creatures are friendly to you and your companions. Roll initiative for the summoned creatures as a group, which has its own turns. They obey any verbal commands that you issue to them</p><p>(no action required by you). If you don't issue any commands to them, they defend themselves from hostile creatures, but otherwise take no actions. The GM has the creatures' statistics. At Higher Levels. When you cast this spell using certain higher-level spell slots, you choose one of the summoning options above, and more creatures appear: twice as many with a 6th-level slot and three times as many with an 8th-level slot.</p>",
  castingTime: { unit: CASTING_TIME_UNIT_CODE.MINUTE, amount: 1 },
  level: 4,
  classIds: [CLASS_IDS.DRUID, CLASS_IDS.WIZARD],
  components: [SPELL_COMPONENT.VERBAL, SPELL_COMPONENT.SOMATIC],
  magicSchoolId: schoolId('CONJURATION'),
  attributes: [SPELL_ATTRIBUTE.CONCENTRATION],
  effects: [
    {
      id: spellChildId(SPELL_IDS.CONJURE_MINOR_ELEMENTALS, 0x210, 1),
      order: 1,
      invocation: {
        kind: 'ACTION' as const,
        triggerCode: TRIGGER.ACTIVATED,
        activation: {
          code: ACTIVATION_CODE.ACTION,
          amount: 1
        },
        range: {
          id: spellChildId(SPELL_IDS.CONJURE_MINOR_ELEMENTALS, 0x211, 1),
          rangeKind: RANGE_KIND.DISTANCE,
          amount: 90,
          unit: MEASUREMENT_UNIT_CODE.FEET
        },
        targeting: {
          selectionKind: TARGET_SELECTION_KIND.AREA_CONTENTS,
          dispositionKind: TARGET_DISPOSITION_KIND.ANY
        }
      },
      paths: [
        {
          id: spellChildId(SPELL_IDS.CONJURE_MINOR_ELEMENTALS, 0x212, 1),
          order: 1,
          pathCode: PATH_CODE.ON_USE,
          groupType: PATH_GROUP_TYPE.SINGLE,
          originKind: 'SOURCE' as const,
          selectionKind: 'FIXED' as const,
          results: [
            {
              id: spellChildId(SPELL_IDS.CONJURE_MINOR_ELEMENTALS, 0x212, 1) + '__result',
              order: 1,
              resultKind: 'SINGLE' as const,
              duration: {
                id: spellChildId(SPELL_IDS.CONJURE_MINOR_ELEMENTALS, 0x213, 1),
                durationKind: DURATION_KIND.HOUR,
                amount: 1
              },
              outcomes: [
                {
                  id: spellChildId(SPELL_IDS.CONJURE_MINOR_ELEMENTALS, 0x212, 1),
                  effectKind: EFFECT_KIND.MANIFEST,
                  manifestKind: MANIFEST_KIND.SUMMON,
                  // The group acts on one shared turn of its own (D200).
                  turnTiming: 'OWN_INITIATIVE',
                  forms: conjuredCreatureForms(SPELL_IDS.CONJURE_MINOR_ELEMENTALS, elementalForms, [
                    { level: 6, multiplier: 2 },
                    { level: 8, multiplier: 3 }
                  ])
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

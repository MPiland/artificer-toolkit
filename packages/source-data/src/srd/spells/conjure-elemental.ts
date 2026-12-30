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
/** The SRD elementals of challenge rating 5 or lower: one is conjured. */
const elementalForms = [
  [CREATURE_IDS.AIR_ELEMENTAL, 'Air Elemental', 1],
  [CREATURE_IDS.AZER, 'Azer', 1],
  [CREATURE_IDS.DUST_MEPHIT, 'Dust Mephit', 1],
  [CREATURE_IDS.EARTH_ELEMENTAL, 'Earth Elemental', 1],
  [CREATURE_IDS.FIRE_ELEMENTAL, 'Fire Elemental', 1],
  [CREATURE_IDS.GARGOYLE, 'Gargoyle', 1],
  [CREATURE_IDS.ICE_MEPHIT, 'Ice Mephit', 1],
  [CREATURE_IDS.MAGMA_MEPHIT, 'Magma Mephit', 1],
  [CREATURE_IDS.MAGMIN, 'Magmin', 1],
  [CREATURE_IDS.SALAMANDER, 'Salamander', 1],
  [CREATURE_IDS.STEAM_MEPHIT, 'Steam Mephit', 1],
  [CREATURE_IDS.WATER_ELEMENTAL, 'Water Elemental', 1],
  [CREATURE_IDS.XORN, 'Xorn', 1]
] as const
export const conjureElemental: SpellAuthored = {
  kind: SUBJECT.SPELL,
  id: SPELL_IDS.CONJURE_ELEMENTAL,
  label: 'Conjure Elemental',
  description:
    "<p>You call forth an elemental servant. Choose an area of air, earth, fire, or water that fills a 10-foot cube within range. An elemental of challenge rating 5 or lower appropriate to the area you chose appears in an unoccupied space within 10 feet of it. For example, a fire elemental emerges from a bonfire, and an earth elemental rises up from the ground. The elemental disappears when it drops to 0 hit points or when the spell ends. The elemental is friendly to you and your companions for the duration. Roll initiative for the elemental, which has its own turns. It obeys any verbal commands that you issue to it (no action required by you). If you don't issue any commands to the elemental, it defends itself from hostile creatures but otherwise takes no actions. If your concentration is broken, the elemental doesn't disappear. Instead, you lose control of the elemental, it becomes hostile toward you and your companions, and it might attack. An uncontrolled elemental can't be dismissed by you, and it disappears 1 hour after you summoned it. The GM has the elemental's statistics. At Higher Levels. When you cast this spell using a spell slot of 6th level or higher, the challenge rating increases by 1 for each slot level above 5th.</p>",
  castingTime: { unit: CASTING_TIME_UNIT_CODE.MINUTE, amount: 1 },
  level: 5,
  classIds: [CLASS_IDS.DRUID, CLASS_IDS.WIZARD],
  components: [SPELL_COMPONENT.VERBAL, SPELL_COMPONENT.SOMATIC, SPELL_COMPONENT.MATERIAL],
  materialDescription:
    'burning incense for air, soft clay for earth, sulfur and phosphorus for fire, or water and sand for water',
  magicSchoolId: schoolId('CONJURATION'),
  attributes: [SPELL_ATTRIBUTE.CONCENTRATION],
  effects: [
    {
      id: spellChildId(SPELL_IDS.CONJURE_ELEMENTAL, 0x210, 1),
      order: 1,
      invocation: {
        kind: 'ACTION' as const,
        triggerCode: TRIGGER.ACTIVATED,
        activation: {
          code: ACTIVATION_CODE.ACTION,
          amount: 1
        },
        range: {
          id: spellChildId(SPELL_IDS.CONJURE_ELEMENTAL, 0x211, 1),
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
          id: spellChildId(SPELL_IDS.CONJURE_ELEMENTAL, 0x212, 1),
          order: 1,
          pathCode: PATH_CODE.ON_USE,
          groupType: PATH_GROUP_TYPE.SINGLE,
          originKind: 'SOURCE' as const,
          selectionKind: 'FIXED' as const,
          results: [
            {
              id: spellChildId(SPELL_IDS.CONJURE_ELEMENTAL, 0x212, 1) + '__result',
              order: 1,
              resultKind: 'SINGLE' as const,
              duration: {
                id: spellChildId(SPELL_IDS.CONJURE_ELEMENTAL, 0x213, 1),
                durationKind: DURATION_KIND.HOUR,
                amount: 1
              },
              outcomes: [
                {
                  id: spellChildId(SPELL_IDS.CONJURE_ELEMENTAL, 0x212, 1),
                  effectKind: EFFECT_KIND.MANIFEST,
                  manifestKind: MANIFEST_KIND.SUMMON,
                  // The elemental has its own initiative and turns (D200); when Concentration breaks
                  // it stays and turns hostile. Which elemental suits the chosen area, its 1-hour
                  // limit once uncontrolled and the higher slots' challenge rating are GM rulings.
                  turnTiming: 'OWN_INITIATIVE',
                  turnsHostileOnRelease: true,
                  forms: conjuredCreatureForms(SPELL_IDS.CONJURE_ELEMENTAL, elementalForms)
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

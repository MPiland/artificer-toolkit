import { SRD_ABILITY_DEFINITION_IDS as SRD_EFFECT_ABILITY_DEFINITION_IDS } from '../vocabulary.js'
import {
  ACTIVATION_CODE,
  PATH_CODE,
  PATH_GROUP_TYPE,
  CASTING_TIME_UNIT_CODE,
  DURATION_KIND,
  EFFECT_KIND,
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
import {
  creatureTypeId,
  conditionTypeId,
  schoolId,
  spellChildId,
  SRD_SYSTEM_ID,
  SRD_USER_ID
} from './shared.js'
export const dominatePerson: SpellAuthored = {
  kind: SUBJECT.SPELL,
  id: SPELL_IDS.DOMINATE_PERSON,
  label: 'Dominate Person',
  description:
    "<p>You attempt to beguile a humanoid that you can see within range. It must succeed on a Wisdom saving throw or be charmed by you for the duration. If you or creatures that are friendly to you are fighting it, it has advantage on the saving throw. While the target is charmed, you have a telepathic link with it as long as the two of you are on the same plane of existence. You can use this telepathic link to issue commands to the creature while you are conscious (no action required), which it does its best to obey. You can specify a simple and general course of action, such as &quot;Attack that creature,&quot; &quot;Run over there,&quot; or &quot;Fetch that object.&quot; If the creature completes the order and doesn't receive further direction from you, it defends and preserves itself to the best of its ability. You can use your action to take total and precise control of the target. Until the end of your next turn, the creature takes only the actions you choose, and doesn't do anything that you don't allow it to do. During this time you can also cause the creature to use a reaction, but this requires you to use your own reaction as well. Each time the target takes damage, it makes a new Wisdom saving throw against the spell. If the saving throw succeeds, the spell ends. At Higher Levels. When you cast this spell using a 6th-level spell slot, the duration is concentration, up to 10 minutes. When you use a 7th-level spell slot, the duration is concentration, up to 1 hour. When you use a spell slot of 8th level or higher, the duration is concentration, up to 8 hours.</p>",
  castingTime: { unit: CASTING_TIME_UNIT_CODE.ROUND, amount: 1 },
  level: 5,
  classIds: [CLASS_IDS.BARD, CLASS_IDS.SORCERER, CLASS_IDS.WIZARD],
  components: [SPELL_COMPONENT.VERBAL, SPELL_COMPONENT.SOMATIC],
  magicSchoolId: schoolId('ENCHANTMENT'),
  attributes: [SPELL_ATTRIBUTE.CONCENTRATION],
  effects: [
    {
      id: spellChildId(SPELL_IDS.DOMINATE_PERSON, 0x210, 1),
      order: 1,
      invocation: {
        kind: 'ACTION' as const,
        triggerCode: TRIGGER.SAVING_THROW,
        savingThrow: {
          id: spellChildId(SPELL_IDS.DOMINATE_PERSON, 0x211, 1),
          dcMethod: 'SOURCE_SAVE_DC',
          abilityDefinitionId: SRD_EFFECT_ABILITY_DEFINITION_IDS.WISDOM
        },
        activation: {
          code: ACTIVATION_CODE.ACTION,
          amount: 1
        },
        range: {
          id: spellChildId(SPELL_IDS.DOMINATE_PERSON, 0x212, 1),
          rangeKind: RANGE_KIND.DISTANCE,
          amount: 60,
          unit: MEASUREMENT_UNIT_CODE.FEET
        },
        targeting: {
          selectionKind: TARGET_SELECTION_KIND.SINGLE_TARGET,
          dispositionKind: TARGET_DISPOSITION_KIND.ANY,
          allowedCreatureTypeIds: [creatureTypeId('HUMANOID')]
        }
      },
      paths: [
        {
          id: spellChildId(SPELL_IDS.DOMINATE_PERSON, 0x213, 1),
          order: 1,
          pathCode: PATH_CODE.ON_SAVE_FAIL,
          groupType: PATH_GROUP_TYPE.SEQUENTIAL,
          originKind: 'SOURCE' as const,
          selectionKind: 'FIXED' as const,
          results: [
            {
              id: spellChildId(SPELL_IDS.DOMINATE_PERSON, 0x217, 1),
              order: 1,
              resultKind: 'SEQUENCE' as const,
              duration: {
                id: spellChildId(SPELL_IDS.DOMINATE_PERSON, 0x214, 1),
                durationKind: DURATION_KIND.MINUTE,
                amount: 1
              },
              outcomes: [
                {
                  id: spellChildId(SPELL_IDS.DOMINATE_PERSON, 0x213, 1),
                  effectKind: EFFECT_KIND.CONDITION,
                  conditionId: conditionTypeId('CHARMED')
                },
                {
                  // Each time the target takes damage, it makes a new save; a success ends the spell.
                  id: spellChildId(SPELL_IDS.DOMINATE_PERSON, 0x215, 1),
                  effectKind: EFFECT_KIND.FOLLOW_UP_SAVE,
                  timing: 'ON_TRIGGERS_ONLY' as const,
                  repeatTriggers: [{ kind: 'DAMAGE_TAKEN' as const, by: 'ANYONE' as const }],
                  savingThrow: {
                    id: spellChildId(SPELL_IDS.DOMINATE_PERSON, 0x216, 1),
                    dcMethod: 'SOURCE_SAVE_DC' as const,
                    abilityDefinitionId: SRD_EFFECT_ABILITY_DEFINITION_IDS.WISDOM
                  },
                  attempts: { kind: 'ONCE' as const, repeatOnFailure: true },
                  onSuccess: { kind: 'END' as const },
                  onFailure: { kind: 'CONTINUE' as const }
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

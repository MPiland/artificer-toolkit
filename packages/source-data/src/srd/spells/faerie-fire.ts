import {
  ACTIVATION_CODE,
  ATTACK_DOMAIN_CODE,
  AUTHORING_SELECTION_KIND,
  PATH_CODE,
  PATH_GROUP_TYPE,
  CASTING_TIME_UNIT_CODE,
  DURATION_KIND,
  EFFECT_KIND,
  GRANT_KIND,
  MEASUREMENT_UNIT_CODE,
  MODIFIER_KIND,
  MODIFIER_SCOPE_KIND,
  RANGE_KIND,
  SHAPE_KIND,
  SPELL_ATTRIBUTE,
  SUBJECT,
  TARGET_SELECTION_KIND,
  TARGET_DISPOSITION_KIND,
  TRIGGER,
  VALUE_DOMAIN_CODE,
  SPELL_COMPONENT,
  type SpellAuthored
} from '@artificer-toolkit/shared'
import { SRD_ABILITY_DEFINITION_IDS } from '../vocabulary.js'
import { CLASS_IDS, SPELL_IDS } from '../ids.js'
import { schoolId, spellChildId, SRD_SYSTEM_ID, SRD_USER_ID } from './shared.js'
export const faerieFire: SpellAuthored = {
  kind: SUBJECT.SPELL,
  id: SPELL_IDS.FAERIE_FIRE,
  label: 'Faerie Fire',
  description:
    "<p>Each object in a 20-foot cube within range is outlined in blue, green, or violet light (your choice). Any creature in the area when the spell is cast is also outlined in light if it fails a Dexterity saving throw. For the duration, objects and affected creatures shed dim light in a 10-foot radius. Any attack roll against an affected creature or object has advantage if the attacker can see it, and the affected creature or object can't benefit from being invisible.</p>",
  castingTime: { unit: CASTING_TIME_UNIT_CODE.ROUND, amount: 1 },
  level: 1,
  classIds: [CLASS_IDS.BARD, CLASS_IDS.DRUID],
  components: [SPELL_COMPONENT.VERBAL],
  magicSchoolId: schoolId('EVOCATION'),
  attributes: [SPELL_ATTRIBUTE.CONCENTRATION],
  effects: [
    {
      id: spellChildId(SPELL_IDS.FAERIE_FIRE, 0x210, 1),
      order: 1,
      invocation: {
        kind: 'ACTION' as const,
        triggerCode: TRIGGER.SAVING_THROW,
        savingThrow: {
          id: spellChildId(SPELL_IDS.FAERIE_FIRE, 0x215, 1),
          dcMethod: 'SOURCE_SAVE_DC',
          abilityDefinitionId: SRD_ABILITY_DEFINITION_IDS.DEXTERITY
        },
        activation: {
          code: ACTIVATION_CODE.ACTION,
          amount: 1
        },
        range: {
          id: spellChildId(SPELL_IDS.FAERIE_FIRE, 0x211, 1),
          rangeKind: RANGE_KIND.DISTANCE,
          amount: 60,
          unit: MEASUREMENT_UNIT_CODE.FEET
        },
        shape: {
          id: spellChildId(SPELL_IDS.FAERIE_FIRE, 0x212, 1),
          shapeKind: SHAPE_KIND.CUBE,
          edgeLength: {
            amount: 20,
            unit: MEASUREMENT_UNIT_CODE.FEET
          }
        },
        targeting: {
          selectionKind: TARGET_SELECTION_KIND.AREA_CONTENTS,
          dispositionKind: TARGET_DISPOSITION_KIND.ANY
        }
      },
      paths: [
        {
          id: spellChildId(SPELL_IDS.FAERIE_FIRE, 0x213, 1),
          order: 1,
          pathCode: PATH_CODE.ON_SAVE_FAIL,
          groupType: PATH_GROUP_TYPE.SINGLE,
          originKind: 'SOURCE' as const,
          selectionKind: 'FIXED' as const,
          results: [
            {
              id: spellChildId(SPELL_IDS.FAERIE_FIRE, 0x213, 1) + '__result',
              order: 1,
              resultKind: 'SINGLE' as const,
              duration: {
                id: spellChildId(SPELL_IDS.FAERIE_FIRE, 0x214, 1),
                durationKind: DURATION_KIND.MINUTE,
                amount: 1
              },
              outcomes: [
                {
                  // "Any attack roll against an affected creature or object has advantage."
                  id: spellChildId(SPELL_IDS.FAERIE_FIRE, 0x216, 1),
                  effectKind: EFFECT_KIND.APPLY_GRANT,
                  grants: {
                    modifiers: Object.values(ATTACK_DOMAIN_CODE).map((attackDomain, index) => ({
                      id: spellChildId(SPELL_IDS.FAERIE_FIRE, 0x217, index + 1),
                      grantKind: GRANT_KIND.MODIFIER_GRANT,
                      valueDomainCode: VALUE_DOMAIN_CODE.ATTACKS_AGAINST,
                      domain: { attackDomain, requiresHolderSeesAttacker: false },
                      modifierKind: MODIFIER_KIND.ROLL_INFLUENCE,
                      payload: { influence: 'ADVANTAGE' },
                      scope: MODIFIER_SCOPE_KIND.GLOBAL,
                      selectionKind: AUTHORING_SELECTION_KIND.GRANTED,
                      order: index + 1
                    }))
                  }
                }
              ]
            }
          ]
        },
        {
          // The ruling sits on its own path: the grant's path holds only what its duration counts.
          id: spellChildId(SPELL_IDS.FAERIE_FIRE, 0x213, 2),
          order: 2,
          pathCode: PATH_CODE.ON_SAVE_FAIL,
          groupType: PATH_GROUP_TYPE.SINGLE,
          originKind: 'SOURCE' as const,
          selectionKind: 'FIXED' as const,
          results: [
            {
              id: spellChildId(SPELL_IDS.FAERIE_FIRE, 0x213, 2) + '__result',
              order: 1,
              resultKind: 'SINGLE' as const,
              outcomes: [
                {
                  id: spellChildId(SPELL_IDS.FAERIE_FIRE, 0x218, 1),
                  effectKind: EFFECT_KIND.MANUAL_ADJUDICATION,
                  label: 'Outlined in light',
                  reasonCode: 'GM_CHOICE' as const,
                  instructions:
                    "The game gives every attack roll against an affected creature advantage. An attacker that can't see the creature does not get it: the GM removes the advantage from that roll. An affected creature also can't benefit from being invisible and sheds dim light in a 10-foot radius, and each object in the area is outlined the same way with no saving throw: the GM applies these."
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

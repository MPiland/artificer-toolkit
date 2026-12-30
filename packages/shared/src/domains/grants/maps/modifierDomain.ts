import {
  ATTACK_DOMAIN_OPTIONS,
  ATTACK_OCCASION_OPTIONS,
  DAMAGE_DEFENSE_BYPASS_OPTIONS
} from '#core'
import { buildNodeMap } from '#utils'
import { KEPT_CHARGE_SELECT_SOURCE } from '../../effects/maps/invocation.js'
import { EFFECT_SELECT_SOURCE } from '../../shared/maps/effectId.js'
import type { ModifierGrantUnion } from './modifierPayloadParts.js'

type ModifierDomain = ModifierGrantUnion['domain']
const modifierGrantDomain = buildNodeMap<ModifierDomain>()

export const MODIFIER_GRANT_DOMAIN_NODE_MAP = modifierGrantDomain.define(
  'modifierGrantDomain',
  ({ map, nodes, cond, data, logic }) => {
    map.clearWhenHidden([
      'skillId',
      'speedId',
      'attackDomain',
      'trait',
      'requiresHolderSeesAttacker',
      'againstEffectSource',
      'againstHeldConditionTypeId',
      'proficientOnly',
      'unproficientOnly',
      'requiresHolderSeesSource',
      'addsSpellLevel',
      'grantedByEffectId',
      'conditionTypeId'
    ])
    const { selectSingle, selectMulti, number, toggle } = nodes
    const parent = cond.parent<ModifierGrantUnion>()
    const { and, or, not } = logic
    const { table } = data

    map
      .set(
        'ability',
        selectSingle(
          ['ability'],
          'Ability',
          {
            kind: 'DATA',
            relationship: data.table('abilities', { selectColumns: ['id', 'label', 'description'] })
          },
          {
            showIf: or([
              parent.field(['valueDomainCode']).eq('ABILITY_SCORE'),
              parent.field(['valueDomainCode']).eq('ABILITY_SCORE_MAXIMUM'),
              parent.field(['valueDomainCode']).eq('ABILITY_CHECK'),
              parent.field(['valueDomainCode']).eq('SAVING_THROW_MODIFIER'),
              // An attack roll's advantage or disadvantage may cover only attacks made with an ability.
              and([
                parent.field(['valueDomainCode']).eq('ATTACK_ROLL'),
                parent.field(['modifierKind']).eq('ROLL_INFLUENCE')
              ])
            ]),
            requiredIf: or([
              parent.field(['valueDomainCode']).eq('ABILITY_SCORE'),
              and([
                parent.field(['valueDomainCode']).eq('SAVING_THROW_MODIFIER'),
                not(parent.field(['modifierKind']).eq('ADD_BONUS_DIE'))
              ])
            ])
          }
        )
      )
      .set(
        'skillId',
        selectSingle(
          ['skillId'],
          'Skill',
          {
            kind: 'DATA',
            relationship: table('skills', {
              selectColumns: ['id', 'label', 'description']
            })
          },
          {
            showIf: parent.field(['valueDomainCode']).eq('SKILL_MODIFIER'),
            requiredIf: true
          }
        )
      )
      .set(
        'speedId',
        selectSingle(
          ['speedId'],
          'Speed',
          {
            kind: 'DATA',
            relationship: table('speeds', {
              selectColumns: ['id', 'label', 'description']
            })
          },
          {
            showIf: parent.field(['valueDomainCode']).eq('SPEED'),
            // A speed fraction may apply to every speed.
            requiredIf: not(parent.field(['modifierKind']).eq('MULTIPLY'))
          }
        )
      )
      .set(
        'spellLevel',
        number(['spellLevel'], 'Spell Level', {
          showIf: parent.field(['valueDomainCode']).eq('SPELL_SLOT_COUNT')
        })
      )
      .set(
        'attackDomain',
        selectSingle(
          ['attackDomain'],
          'Attack Domain',
          {
            kind: 'INLINE_OPTIONS',
            options: ATTACK_DOMAIN_OPTIONS
          },
          {
            showIf: or([
              parent.field(['valueDomainCode']).eq('ATTACK_ROLL'),
              parent.field(['valueDomainCode']).eq('ATTACKS_AGAINST'),
              parent.field(['valueDomainCode']).eq('ATTACK_TRAIT'),
              parent.field(['valueDomainCode']).eq('CRITICAL_HIT_THRESHOLD'),
              parent.field(['valueDomainCode']).eq('CRITICAL_EXTRA_DICE'),
              parent.field(['valueDomainCode']).eq('DAMAGE_DIE_REROLL'),
              parent.field(['valueDomainCode']).eq('DAMAGE')
            ]),
            // A trait and a damage die may join every attack domain.
            requiredIf: and([
              not(parent.field(['valueDomainCode']).eq('ATTACK_TRAIT')),
              not(
                and([
                  parent.field(['valueDomainCode']).eq('DAMAGE'),
                  parent.field(['modifierKind']).eq('ADD_BONUS_DIE')
                ])
              )
            ])
          }
        )
      )
      .set(
        'trait',
        selectSingle(
          ['trait'],
          'Trait',
          { kind: 'INLINE_OPTIONS', options: DAMAGE_DEFENSE_BYPASS_OPTIONS },
          {
            showIf: parent.field(['valueDomainCode']).eq('ATTACK_TRAIT'),
            requiredIf: true
          }
        )
      )
      .set(
        'requiresHolderSeesAttacker',
        toggle(['requiresHolderSeesAttacker'], 'Only Attackers The Holder Can See', {
          showIf: parent.field(['valueDomainCode']).eq('ATTACKS_AGAINST')
        })
      )
      .set(
        'exemptAttackerSenseDefinitionIds',
        selectMulti(
          ['exemptAttackerSenseDefinitionIds'],
          'Attackers Seeing Through These Senses Are Unaffected',
          {
            kind: 'DATA',
            relationship: table('senses', { selectColumns: ['id', 'label', 'description'] })
          },
          {
            showIf: parent.field(['valueDomainCode']).eq('ATTACKS_AGAINST'),
            hiddenBehavior: 'CLEAR'
          }
        )
      )
      .set(
        'attackOccasion',
        selectSingle(
          ['attackOccasion'],
          'Only Attacks Made On This Occasion',
          { kind: 'INLINE_OPTIONS', options: ATTACK_OCCASION_OPTIONS },
          {
            showIf: parent.field(['valueDomainCode']).eq('ATTACKS_AGAINST'),
            hiddenBehavior: 'CLEAR'
          }
        )
      )
      .set(
        'againstEffectSource',
        toggle(['againstEffectSource'], 'Only Attacks Against The Effect Source', {
          showIf: and([
            parent.field(['valueDomainCode']).eq('ATTACK_ROLL'),
            parent.field(['modifierKind']).eq('ROLL_INFLUENCE')
          ])
        })
      )
      .set(
        'againstHeldConditionTypeId',
        selectSingle(
          ['againstHeldConditionTypeId'],
          'Only Attacks Against A Creature Held With Condition',
          {
            kind: 'DATA',
            relationship: table('condition_types', {
              selectColumns: ['id', 'label', 'description']
            })
          },
          {
            showIf: and([
              parent.field(['valueDomainCode']).eq('ATTACK_ROLL'),
              parent.field(['modifierKind']).eq('ROLL_INFLUENCE')
            ])
          }
        )
      )
      .set(
        'proficientOnly',
        toggle(['proficientOnly'], 'Only Checks Adding Proficiency', {
          showIf: and([
            parent.field(['valueDomainCode']).eq('ABILITY_CHECK'),
            parent.field(['modifierKind']).eq('MINIMUM_ROLL')
          ])
        })
      )
      .set(
        'unproficientOnly',
        toggle(['unproficientOnly'], 'Only Checks Adding No Proficiency', {
          showIf: and([
            parent.field(['valueDomainCode']).eq('ABILITY_CHECK'),
            parent.field(['modifierKind']).eq('BONUS')
          ])
        })
      )
      .set(
        'requiresHolderSeesSource',
        toggle(['requiresHolderSeesSource'], 'Only Effects Whose Source The Holder Can See', {
          showIf: and([
            parent.field(['valueDomainCode']).eq('SAVING_THROW_MODIFIER'),
            parent.field(['modifierKind']).eq('ROLL_INFLUENCE')
          ])
        })
      )
      .set(
        'addsSpellLevel',
        toggle(['addsSpellLevel'], 'Also Adds The Spell’s Cast Level', {
          showIf: parent.field(['valueDomainCode']).eq('HEALING_DEALT')
        })
      )
      .set(
        'usesChargeId',
        selectSingle(['usesChargeId'], 'Charge Of The Uses', KEPT_CHARGE_SELECT_SOURCE, {
          showIf: parent.field(['valueDomainCode']).eq('CONCENTRATION_CAPACITY')
        })
      )
      .set(
        'senseDefinitionId',
        selectSingle(
          ['senseDefinitionId'],
          'Sense',
          {
            kind: 'DATA',
            relationship: table('senses', {
              selectColumns: ['id', 'label', 'description']
            })
          },
          {
            showIf: parent.field(['valueDomainCode']).eq('SENSE_RANGE')
          }
        )
      )
      .set(
        'grantedByEffectId',
        selectSingle(['grantedByEffectId'], 'Granted By Effect', EFFECT_SELECT_SOURCE, {
          showIf: parent.field(['valueDomainCode']).eq('GRANTED_ACTION_OPTION'),
          requiredIf: true
        })
      )
      .set(
        'ruleDefinitionId',
        selectSingle(
          ['ruleDefinitionId'],
          'Rule',
          {
            kind: 'DATA',
            relationship: table('reusable_definitions', {
              selectColumns: ['id', 'label']
            })
          },
          {
            showIf: parent.field(['valueDomainCode']).eq('SAVING_THROW_MODIFIER')
          }
        )
      )
      .set(
        'conditionTypeId',
        selectSingle(
          ['conditionTypeId'],
          'Condition Type',
          {
            kind: 'DATA',
            relationship: table('condition_types', {
              selectColumns: ['id', 'label', 'description']
            })
          },
          {
            showIf: and([
              parent.field(['valueDomainCode']).eq('SAVING_THROW_MODIFIER'),
              parent.field(['modifierKind']).eq('ROLL_INFLUENCE')
            ])
          }
        )
      )
  }
)

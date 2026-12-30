import {
  ATTACK_DOMAIN_OPTIONS,
  ATTACK_OCCASION_OPTIONS,
  AUTHORING_SELECTION_REGISTRY,
  CHARGE_LIMIT_OPTIONS,
  CHARGE_RESET_OPTIONS,
  CHARGE_SCALING_OPTIONS,
  DAMAGE_DEFENSE_BYPASS_OPTIONS,
  DAMAGE_DIE_RECIPIENT_OPTIONS,
  DURATION_OPTIONS,
  LENGTH_UNIT_OPTIONS,
  MODIFIER_KIND_OPTIONS,
  MODIFIER_SCOPE_OPTIONS,
  MAX_ROLLED_DIE_COUNT,
  MODIFIER_ROUNDING_OPTIONS,
  MODIFIER_VALUE_SOURCE_OPTIONS,
  RANGE_OPTIONS,
  ROLLED_DIE_FACES,
  ROLLED_DIE_SIGN_OPTIONS,
  ROLLED_DIE_TIMING_OPTIONS,
  SCALING_AMOUNT_OPTIONS,
  SHAPE_KIND_OPTIONS,
  UNPUBLISHABLE_MODIFIER_KINDS,
  UNPUBLISHABLE_VALUE_DOMAINS,
  VALUE_DOMAIN_OPTIONS
} from '#core'
import { OUTCOME_BONUS_NODE_MAP } from '../../effects/maps/outcomeBonus.js'
import { EFFECT_ID_NODE_MAP } from '../../shared/maps/effectId.js'
import { FACET_NODE_MAP } from '../../shared/maps/facet.js'
import { SAVING_THROW_NODE_MAP } from '../../shared/maps/savingThrow.js'
import {
  AUTHORED_LENGTH_AMOUNT_MAX,
  AUTHORING_ACTION_PRESENTATIONS,
  buildNodeMap,
  SYSTEM_FIELD_AUTHORING
} from '#utils'
import {
  DAMAGE_DIE_CAST_LEVEL_SCALING_NODE_MAP,
  DAMAGE_INTERCEPTION_EXCLUDES_NODE_MAP,
  DAMAGE_INTERCEPTION_SAVE_NODE_MAP,
  INCOMING_GATE_SUCCESS_IMMUNITY_NODE_MAP,
  MODIFIER_ATTACK_DECOY_ARMOR_CLASS_NODE_MAP,
  MODIFIER_ATTACK_DECOY_THRESHOLD_NODE_MAP,
  MODIFIER_CHARGE_LIMIT_LEVEL_NODE_MAP,
  ROLLED_DIE_FACES_SCALING_NODE_MAP,
  type ModifierGrantUnion,
  type ModifierPayload
} from './modifierPayloadParts.js'
import { offeredOrHeld } from './offeredOrHeld.js'

type ModifierDomain = ModifierGrantUnion['domain']
const modifierGrantDomain = buildNodeMap<ModifierDomain>()

const MODIFIER_GRANT_DOMAIN_NODE_MAP = modifierGrantDomain.define(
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
    const { selectSingle, selectMulti, number, toggle, text } = nodes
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
        text(['usesChargeId'], 'Charge ID Of The Uses', {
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
        text(['grantedByEffectId'], 'Granted Action Effect ID', {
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

const modifierPayload = buildNodeMap<ModifierPayload>()

const MODIFIER_GRANT_PAYLOAD_NODE_MAP = modifierPayload.define(
  'modifierGrantPayload',
  ({ map, nodes, cond, data, logic }) => {
    map.clearWhenHidden([
      'valueKind',
      'ability',
      'skillId',
      'classId',
      'rounding',
      'subtractLevels',
      'levelsPerStep',
      'maximum',
      'count',
      'faces',
      'sign',
      'timing',
      'facesScaling',
      'recipient',
      'countPerCastLevelAbove',
      'conditionTypeId',
      'magicSchoolId',
      'optionEffectId',
      'label',
      'creatures',
      'mayEndInCreature',
      'blockingBarriers',
      'costMultiplier',
      'abilities',
      'rangeKind',
      'amountKind',
      'resetKind',
      'equalsSpeedId',
      'numerator',
      'denominator',
      'unit',
      'armorClass',
      'thresholds',
      'dropToHitPoints',
      'negatesKill',
      'save',
      'excludes',
      'maxDamageTaken',
      'events',
      'effectIds',
      'incomingDamageKind',
      'saveAbilities',
      'onSaveSuccess',
      'onSaveFailure',
      'bonuses',
      'savingThrow',
      'attackerCreatureTypeIds',
      'successImmunity'
    ])
    const { text, number, toggle, selectSingle, selectMulti, groupArray, groupObject } = nodes
    const parent = cond.parent<ModifierGrantUnion>()
    const local = cond.local()
    const { and, or, not } = logic
    const { table } = data
    const isBonus = parent.field(['modifierKind']).eq('BONUS')
    const isPenalty = parent.field(['modifierKind']).eq('PENALTY')
    const isMultiply = parent.field(['modifierKind']).eq('MULTIPLY')
    const isMovementPassage = parent.field(['valueDomainCode']).eq('MOVEMENT_PASSAGE')
    const isRolledDie = parent.field(['modifierKind']).eq('ADD_BONUS_DIE')
    const isDamageDie = and([parent.field(['valueDomainCode']).eq('DAMAGE'), isRolledDie])
    const isSaveForHalf = and([
      parent.field(['valueDomainCode']).eq('INCOMING_DAMAGE'),
      local.field(['incomingDamageKind']).eq('SAVE_FOR_HALF')
    ])
    const isIncomingReduction = and([
      parent.field(['valueDomainCode']).eq('INCOMING_DAMAGE'),
      local.field(['incomingDamageKind']).eq('REDUCE')
    ])
    const hasDie = or([isRolledDie, isIncomingReduction])
    // A speed or sense range is a typed length, never a value source (D111); a fraction is not.
    const isLength = and([
      or([
        parent.field(['valueDomainCode']).eq('SPEED'),
        parent.field(['valueDomainCode']).eq('SENSE_RANGE')
      ]),
      not(isMultiply)
    ])
    // Only "your speed is X" can name another speed instead of a length.
    const isSpeedSetValue = and([
      parent.field(['valueDomainCode']).eq('SPEED'),
      parent.field(['modifierKind']).eq('SET_VALUE')
    ])
    const isLengthValue = or([
      and([isLength, or([not(isSpeedSetValue), local.field(['equalsSpeedId']).empty()])]),
      and([
        parent.field(['modifierKind']).eq('REPLACE_RANGE_KIND'),
        local.field(['rangeKind']).eq('DISTANCE')
      ])
    ])
    const usesScalarMultiplier = or([
      local.field(['valueKind']).eq('PROFICIENCY_BONUS'),
      local.field(['valueKind']).eq('SKILL_BONUS'),
      local.field(['valueKind']).eq('CHARACTER_LEVEL'),
      local.field(['valueKind']).eq('CLASS_LEVEL'),
      local.field(['valueKind']).eq('SPELL_SLOT_LEVEL')
    ])

    map
      .set(
        'valueKind',
        selectSingle(
          ['valueKind'],
          'Value Source',
          {
            kind: 'INLINE_OPTIONS',
            options: MODIFIER_VALUE_SOURCE_OPTIONS
          },
          {
            showIf: and([or([isBonus, isPenalty]), not(isLength)]),
            requiredIf: true
          }
        )
      )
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
              parent.field(['modifierKind']).eq('ABILITY_MODIFIER_BONUS'),
              and([isBonus, local.field(['valueKind']).eq('ABILITY_MODIFIER')])
            ]),
            requiredIf: true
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
            showIf: or([
              local.field(['valueKind']).eq('SKILL_BONUS'),
              parent.field(['valueDomainCode']).eq('CHECKS_AGAINST_HOLDER')
            ]),
            requiredIf: true
          }
        )
      )
      .set(
        'classId',
        selectSingle(
          ['classId'],
          'Class',
          {
            kind: 'DATA',
            relationship: table('classes', {
              selectColumns: ['id', 'label']
            })
          },
          {
            showIf: local.field(['valueKind']).eq('CLASS_LEVEL'),
            requiredIf: true
          }
        )
      )
      .set(
        'bonusMultiplier',
        number(['multiplier'], 'Multiplier', {
          constraints: { minimum: 0 },
          showIf: or([
            and([isBonus, usesScalarMultiplier]),
            and([isBonus, local.field(['valueKind']).eq('ABILITY_MODIFIER')]),
            parent.field(['modifierKind']).eq('ABILITY_MODIFIER_BONUS')
          ])
        })
      )
      .set(
        'multiplier',
        number(['multiplier'], 'Multiplier', {
          showIf: or([
            and([isPenalty, usesScalarMultiplier]),
            parent.field(['modifierKind']).eq('MODIFY_CHARGE_LIMIT')
          ])
        })
      )
      .set(
        'rounding',
        selectSingle(
          ['rounding'],
          'Rounding',
          { kind: 'INLINE_OPTIONS', options: MODIFIER_ROUNDING_OPTIONS },
          { showIf: and([isBonus, local.field(['valueKind']).eq('PROFICIENCY_BONUS')]) }
        )
      )
      .set(
        'subtractLevels',
        number(['subtractLevels'], 'Subtract Levels', {
          constraints: { minimum: 0 },
          showIf: local.field(['valueKind']).eq('SPELL_SLOT_LEVEL')
        })
      )
      .set(
        'levelsPerStep',
        number(['levelsPerStep'], 'Levels Per Step', {
          constraints: { minimum: 1 },
          showIf: local.field(['valueKind']).eq('SPELL_SLOT_LEVEL')
        })
      )
      .set(
        'maximum',
        number(['maximum'], 'Maximum', {
          showIf: local.field(['valueKind']).eq('SPELL_SLOT_LEVEL')
        })
      )
      .set(
        'count',
        number(['count'], 'Dice', {
          constraints: { minimum: 1, maximum: MAX_ROLLED_DIE_COUNT },
          showIf: hasDie,
          requiredIf: true
        })
      )
      .set(
        'faces',
        number(['faces'], 'Die Faces', {
          constraints: { minimum: ROLLED_DIE_FACES[0], maximum: Math.max(...ROLLED_DIE_FACES) },
          showIf: hasDie,
          requiredIf: true
        })
      )
      .set(
        'sign',
        selectSingle(
          ['sign'],
          'Add or Subtract',
          { kind: 'INLINE_OPTIONS', options: ROLLED_DIE_SIGN_OPTIONS },
          { showIf: isRolledDie, requiredIf: true }
        )
      )
      .set(
        'timing',
        selectSingle(
          ['timing'],
          'Joins The Roll',
          { kind: 'INLINE_OPTIONS', options: ROLLED_DIE_TIMING_OPTIONS },
          { showIf: and([isRolledDie, not(isDamageDie)]) }
        )
      )
      .set(
        'facesScaling',
        groupObject(
          ['facesScaling'],
          'Die Grows With Granter Level',
          () => ROLLED_DIE_FACES_SCALING_NODE_MAP,
          { presentation: 'inline', showIf: and([isRolledDie, not(isDamageDie)]) }
        )
      )
      .set(
        'recipient',
        selectSingle(
          ['recipient'],
          'Joins The Damage',
          { kind: 'INLINE_OPTIONS', options: DAMAGE_DIE_RECIPIENT_OPTIONS },
          { showIf: isDamageDie, requiredIf: true }
        )
      )
      .set(
        'damageDieTypeSource',
        selectSingle(
          ['damageTypeSource'],
          'Damage Type From',
          {
            kind: 'INLINE_OPTIONS',
            options: [
              {
                code: 'ATTACK',
                label: 'The damage it joins',
                description: 'Takes the attack’s damage type; a subtracted die always does.'
              }
            ]
          },
          { showIf: isDamageDie, requiredIf: local.field(['damageTypeId']).empty() }
        )
      )
      .set(
        'countPerCastLevelAbove',
        groupObject(
          ['countPerCastLevelAbove'],
          'Dice Per Higher Spell Level',
          () => DAMAGE_DIE_CAST_LEVEL_SCALING_NODE_MAP,
          { presentation: 'inline', showIf: isDamageDie }
        )
      )
      .set(
        'influence',
        selectSingle(
          ['influence'],
          'Roll Influence',
          {
            kind: 'DATA',
            relationship: table('roll_influences', {
              selectColumns: ['id', 'label', 'description']
            })
          },
          {
            showIf: or([
              parent.field(['modifierKind']).eq('ROLL_INFLUENCE'),
              parent.field(['modifierKind']).eq('SUPPRESS_ROLL_INFLUENCE')
            ]),
            requiredIf: or([
              parent.field(['modifierKind']).eq('ROLL_INFLUENCE'),
              parent.field(['modifierKind']).eq('SUPPRESS_ROLL_INFLUENCE')
            ]),
            hiddenBehavior: 'CLEAR'
          }
        )
      )
      .set(
        'damageTypeId',
        selectSingle(
          ['damageTypeId'],
          'Damage Type',
          {
            kind: 'DATA',
            relationship: table('damage_types', {
              selectColumns: ['id', 'label', 'description']
            })
          },
          {
            showIf: or([
              parent.field(['modifierKind']).eq('REPLACE_DAMAGE_TYPE'),
              and([isDamageDie, not(local.field(['damageTypeSource']).eq('ATTACK'))]),
              and([
                parent.field(['valueDomainCode']).eq('DAMAGE_RESISTANCE'),
                not(local.field(['damageTypeSource']).eq('TRIGGER'))
              ]),
              parent.field(['valueDomainCode']).eq('DAMAGE_IMMUNITY'),
              parent.field(['valueDomainCode']).eq('DAMAGE_VULNERABILITY')
            ]),
            hiddenBehavior: 'CLEAR',
            requiredIf: true
          }
        )
      )
      .set(
        'bypassedBy',
        selectMulti(
          ['bypassedBy'],
          'Except Attacks That Are',
          { kind: 'INLINE_OPTIONS', options: DAMAGE_DEFENSE_BYPASS_OPTIONS },
          {
            showIf: or([
              parent.field(['valueDomainCode']).eq('DAMAGE_RESISTANCE'),
              parent.field(['valueDomainCode']).eq('DAMAGE_IMMUNITY')
            ]),
            hiddenBehavior: 'CLEAR'
          }
        )
      )
      .set(
        'sourceEffectIds',
        selectMulti(
          ['sourceEffectIds'],
          'Only damage from these spells',
          {
            kind: 'DATA',
            relationship: table('spells', { selectColumns: ['id', 'label'] })
          },
          {
            showIf: parent.field(['valueDomainCode']).eq('DAMAGE_IMMUNITY'),
            hiddenBehavior: 'CLEAR'
          }
        )
      )
      .set(
        'damageTypeSource',
        selectSingle(
          ['damageTypeSource'],
          'Damage Type From',
          {
            kind: 'INLINE_OPTIONS',
            options: [
              {
                code: 'TRIGGER',
                label: 'The triggering damage',
                description: 'Resists the damage type that triggered this reaction.'
              }
            ]
          },
          {
            showIf: parent.field(['valueDomainCode']).eq('DAMAGE_RESISTANCE'),
            requiredIf: local.field(['damageTypeId']).empty()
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
            showIf: or([
              parent.field(['valueDomainCode']).eq('CONDITION'),
              parent.field(['valueDomainCode']).eq('CONDITION_IMMUNITY')
            ]),
            requiredIf: true
          }
        )
      )
      .set(
        'magicSchoolId',
        selectSingle(
          ['magicSchoolId'],
          'Magic School',
          {
            kind: 'DATA',
            relationship: table('magic_schools', {
              selectColumns: ['id', 'label', 'description']
            })
          },
          {
            showIf: parent.field(['valueDomainCode']).eq('SPELL_SCHOOL_IMMUNITY'),
            requiredIf: true
          }
        )
      )
      .set(
        'attributeId',
        text(['attributeId'], 'Attribute ID', {
          showIf: parent.field(['valueDomainCode']).eq('ATTRIBUTE')
        })
      )
      .set(
        'movementModeId',
        text(['movementModeId'], 'Movement Mode ID', {
          showIf: parent.field(['valueDomainCode']).eq('MOVEMENT_MODE')
        })
      )
      .set(
        'optionEffectId',
        text(['optionEffectId'], 'Option Effect ID', {
          showIf: parent.field(['valueDomainCode']).eq('GRANTED_ACTION_OPTION'),
          requiredIf: true
        })
      )
      .set(
        'label',
        text(['label'], 'Option Label', {
          showIf: parent.field(['valueDomainCode']).eq('GRANTED_ACTION_OPTION'),
          requiredIf: true
        })
      )
      .set(
        'creatures',
        selectSingle(
          ['creatures'],
          'Hostile Creatures',
          {
            kind: 'INLINE_OPTIONS',
            options: [
              { code: 'NONE', label: 'None', description: 'Hostile creatures block the holder.' },
              {
                code: 'ANY',
                label: 'Any',
                description: 'The holder may move through any hostile creature.'
              },
              {
                code: 'LARGER_THAN_SELF',
                label: 'Larger than the holder',
                description: 'The holder may move through hostile creatures larger than itself.'
              }
            ]
          },
          { showIf: isMovementPassage, requiredIf: true }
        )
      )
      .set(
        'mayEndInCreature',
        toggle(['mayEndInCreature'], 'May End Its Move Inside A Creature', {
          showIf: isMovementPassage
        })
      )
      .set(
        'blockingBarriers',
        toggle(['blockingBarriers'], 'Moves Through Walls And Objects', {
          showIf: isMovementPassage
        })
      )
      .set(
        'costMultiplier',
        number(['costMultiplier'], 'Cost Multiplier Inside What It Passes', {
          constraints: { minimum: 1, maximum: 2 },
          showIf: isMovementPassage,
          requiredIf: true
        })
      )
      .set(
        'abilities',
        selectMulti(
          ['abilities'],
          'Abilities',
          {
            kind: 'DATA',
            relationship: data.table('ability_modifier_references', {
              selectColumns: ['id', 'label', 'description']
            })
          },
          {
            // An armor class formula adds each listed ability modifier to its amount; only the best-of
            // bonus may name the spellcasting ability (the schema refuses it in a formula).
            showIf: or([
              parent.field(['modifierKind']).eq('OPTIONAL_ABILITY_MODIFIER_BONUS'),
              and([
                parent.field(['valueDomainCode']).eq('ARMOR_CLASS'),
                parent.field(['modifierKind']).eq('SET_VALUE')
              ])
            ])
          }
        )
      )
      .set(
        'rangeKind',
        selectSingle(
          ['rangeKind'],
          'Range Kind',
          {
            kind: 'INLINE_OPTIONS',
            options: RANGE_OPTIONS
          },
          {
            showIf: parent.field(['modifierKind']).eq('REPLACE_RANGE_KIND'),
            requiredIf: true
          }
        )
      )
      .set(
        'amountKind',
        selectSingle(
          ['amountKind'],
          'Amount On Success',
          {
            kind: 'INLINE_OPTIONS',
            options: SCALING_AMOUNT_OPTIONS.filter((option) => option.code === 'HALF')
          },
          {
            showIf: parent.field(['modifierKind']).eq('SAVE_SUCCESS_DAMAGE'),
            requiredIf: true
          }
        )
      )
      .set(
        'durationKind',
        selectSingle(
          ['durationKind'],
          'Duration Kind',
          {
            kind: 'INLINE_OPTIONS',
            options: DURATION_OPTIONS
          },
          {
            showIf: parent.field(['modifierKind']).eq('REPLACE_DURATION_KIND')
          }
        )
      )
      .set(
        'shapeKind',
        selectSingle(
          ['shapeKind'],
          'Shape Kind',
          {
            kind: 'INLINE_OPTIONS',
            options: SHAPE_KIND_OPTIONS
          },
          {
            showIf: parent.field(['modifierKind']).eq('REPLACE_SHAPE_KIND')
          }
        )
      )
      .set(
        'resetKind',
        selectSingle(
          ['resetKind'],
          'Reset Kind',
          {
            kind: 'INLINE_OPTIONS',
            options: CHARGE_RESET_OPTIONS
          },
          {
            showIf: parent.field(['modifierKind']).eq('REPLACE_CHARGE_RESET_KIND'),
            requiredIf: true
          }
        )
      )
      .set(
        'limitKind',
        selectSingle(
          ['limitKind'],
          'Limit Kind',
          {
            kind: 'INLINE_OPTIONS',
            options: CHARGE_LIMIT_OPTIONS
          },
          {
            showIf: parent.field(['modifierKind']).eq('MODIFY_CHARGE_LIMIT')
          }
        )
      )
      .set(
        'scalingKind',
        selectSingle(
          ['scalingKind'],
          'Scaling Kind',
          {
            kind: 'INLINE_OPTIONS',
            options: CHARGE_SCALING_OPTIONS
          },
          {
            showIf: parent.field(['modifierKind']).eq('MODIFY_CHARGE_LIMIT')
          }
        )
      )
      .set(
        'bonusMin',
        number(['min'], 'Min', {
          constraints: { minimum: 0 },
          showIf: or([
            and([isBonus, local.field(['valueKind']).eq('ABILITY_MODIFIER')]),
            parent.field(['modifierKind']).eq('ABILITY_MODIFIER_BONUS'),
            parent.field(['modifierKind']).eq('OPTIONAL_ABILITY_MODIFIER_BONUS')
          ])
        })
      )
      .set(
        'min',
        number(['min'], 'Min', {
          showIf: parent.field(['modifierKind']).eq('MODIFY_CHARGE_LIMIT')
        })
      )
      .set(
        'bonusMax',
        number(['max'], 'Max', {
          constraints: { minimum: 0 },
          showIf: or([
            and([isBonus, local.field(['valueKind']).eq('ABILITY_MODIFIER')]),
            parent.field(['modifierKind']).eq('ABILITY_MODIFIER_BONUS'),
            parent.field(['modifierKind']).eq('OPTIONAL_ABILITY_MODIFIER_BONUS')
          ])
        })
      )
      .set(
        'max',
        number(['max'], 'Max', {
          showIf: parent.field(['modifierKind']).eq('MODIFY_CHARGE_LIMIT')
        })
      )
      .set(
        'bonusAmount',
        number(['amount'], 'Amount', {
          constraints: { minimum: 0 },
          showIf: and([isBonus, local.field(['valueKind']).eq('FIXED'), not(isLength)]),
          requiredIf: true
        })
      )
      .set(
        'amount',
        number(['amount'], 'Amount', {
          showIf: and([
            or([
              parent.field(['modifierKind']).eq('SET_VALUE'),
              parent.field(['modifierKind']).eq('CAP_VALUE'),
              parent.field(['modifierKind']).eq('MINIMUM_VALUE'),
              parent.field(['modifierKind']).eq('MODIFY_CHARGE_LIMIT'),
              and([isPenalty, local.field(['valueKind']).eq('FIXED')])
            ]),
            not(isLength)
          ]),
          requiredIf: true
        })
      )
      .set(
        'minimumRollAmount',
        number(['amount'], 'Minimum Roll', {
          constraints: { minimum: 2, maximum: 20 },
          showIf: parent.field(['modifierKind']).eq('MINIMUM_ROLL'),
          requiredIf: true
        })
      )
      .set(
        'lengthAmount',
        number(['amount'], 'Amount', {
          constraints: { minimum: 0, maximum: AUTHORED_LENGTH_AMOUNT_MAX },
          showIf: isLengthValue,
          requiredIf: true
        })
      )
      .set(
        'equalsSpeedId',
        selectSingle(
          ['equalsSpeedId'],
          'Equal To Speed',
          {
            kind: 'DATA',
            relationship: table('speeds', {
              selectColumns: ['id', 'label', 'description']
            })
          },
          { showIf: isSpeedSetValue, requiredIf: local.field(['amount']).empty() }
        )
      )
      .set(
        'numerator',
        number(['numerator'], 'Numerator', {
          constraints: { minimum: 0 },
          showIf: isMultiply,
          requiredIf: true
        })
      )
      .set(
        'denominator',
        number(['denominator'], 'Denominator', {
          constraints: { minimum: 1 },
          showIf: isMultiply,
          requiredIf: true
        })
      )
      .set(
        'unit',
        selectSingle(
          ['unit'],
          'Unit',
          { kind: 'INLINE_OPTIONS', options: LENGTH_UNIT_OPTIONS },
          { showIf: isLengthValue, requiredIf: true }
        )
      )
      .set(
        'levels',
        groupArray(['levels'], 'Levels', () => MODIFIER_CHARGE_LIMIT_LEVEL_NODE_MAP, {
          presentation: 'table',
          showIf: and([
            parent.field(['modifierKind']).eq('MODIFY_CHARGE_LIMIT'),
            local.field(['scalingKind']).eq('PER_LEVEL')
          ])
        })
      )
      .set(
        'armorClass',
        groupObject(
          ['armorClass'],
          'Decoy Armor Class',
          () => MODIFIER_ATTACK_DECOY_ARMOR_CLASS_NODE_MAP,
          {
            presentation: 'inline',
            showIf: parent.field(['valueDomainCode']).eq('ATTACK_DECOYS'),
            requiredIf: true
          }
        )
      )
      .set(
        'thresholds',
        groupArray(
          ['thresholds'],
          'Targeting Rolls',
          () => MODIFIER_ATTACK_DECOY_THRESHOLD_NODE_MAP,
          {
            presentation: 'table',
            showIf: parent.field(['valueDomainCode']).eq('ATTACK_DECOYS')
          }
        )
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
            showIf: parent.field(['valueDomainCode']).eq('ATTACK_DECOYS'),
            hiddenBehavior: 'CLEAR'
          }
        )
      )
      .set(
        'dropToHitPoints',
        number(['dropToHitPoints'], 'Hit Points It Drops To Instead', {
          constraints: { minimum: 1 },
          requiredIf: true,
          showIf: parent.field(['valueDomainCode']).eq('DAMAGE_INTERCEPTION')
        })
      )
      .set(
        'negatesKill',
        toggle(['negatesKill'], 'Also Negates Instant Death', {
          showIf: parent.field(['valueDomainCode']).eq('DAMAGE_INTERCEPTION')
        })
      )
      .set(
        'save',
        groupObject(['save'], 'Required Save', () => DAMAGE_INTERCEPTION_SAVE_NODE_MAP, {
          presentation: 'inline',
          showIf: parent.field(['valueDomainCode']).eq('DAMAGE_INTERCEPTION')
        })
      )
      .set(
        'excludes',
        groupObject(['excludes'], 'Exclusions', () => DAMAGE_INTERCEPTION_EXCLUDES_NODE_MAP, {
          presentation: 'inline',
          showIf: parent.field(['valueDomainCode']).eq('DAMAGE_INTERCEPTION')
        })
      )
      .set(
        'maxDamageTaken',
        number(['maxDamageTaken'], 'Only Damage Of At Most', {
          constraints: { minimum: 1 },
          showIf: parent.field(['valueDomainCode']).eq('DAMAGE_INTERCEPTION')
        })
      )
      .set(
        'events',
        selectMulti(
          ['events'],
          'Events They No Longer End On',
          {
            kind: 'DATA',
            relationship: table('effect_end_events', {
              selectColumns: ['id', 'label', 'description']
            }),
            // The list offers end events, and publication takes any lifecycle code.
            preserveUnknownOptions: true
          },
          {
            requiredIf: true,
            showIf: parent.field(['valueDomainCode']).eq('END_EVENT_EXEMPTION')
          }
        )
      )
      .set(
        'effectIds',
        groupArray(['effectIds'], 'Effects', () => EFFECT_ID_NODE_MAP, {
          presentation: 'inline',
          requiredIf: true,
          showIf: or([
            parent.field(['valueDomainCode']).eq('END_EVENT_EXEMPTION'),
            parent.field(['valueDomainCode']).eq('DELEGATED_ATTACK')
          ])
        })
      )
      .set(
        'incomingDamageKind',
        selectSingle(
          ['incomingDamageKind'],
          'Incoming Damage',
          {
            kind: 'INLINE_OPTIONS',
            options: [
              {
                code: 'HALVE',
                label: 'Halve it',
                description:
                  'Each damage application the holder takes is halved, before resistance.'
              },
              {
                code: 'SAVE_FOR_HALF',
                label: 'Save-for-half bands',
                description:
                  'Damage from an effect that allows a save for half damage uses these bands instead.'
              },
              {
                code: 'REDUCE',
                label: 'Reduce attack damage',
                description:
                  'The damage of each attack that hits the holder is reduced by the dice and bonuses, before halving and resistance.'
              }
            ]
          },
          {
            requiredIf: true,
            showIf: parent.field(['valueDomainCode']).eq('INCOMING_DAMAGE')
          }
        )
      )
      .set(
        'saveAbilities',
        selectMulti(
          ['saveAbilities'],
          'Save Abilities',
          {
            kind: 'DATA',
            relationship: table('abilities', { selectColumns: ['id', 'label', 'description'] })
          },
          {
            requiredIf: true,
            showIf: isSaveForHalf
          }
        )
      )
      .set(
        'onSaveSuccess',
        selectSingle(
          ['onSaveSuccess'],
          'On A Successful Save',
          {
            kind: 'INLINE_OPTIONS',
            options: [
              { code: 'NONE', label: 'No damage', description: 'The holder takes no damage.' },
              { code: 'HALF', label: 'Half damage', description: 'The holder takes half damage.' }
            ]
          },
          {
            requiredIf: true,
            showIf: isSaveForHalf
          }
        )
      )
      .set(
        'onSaveFailure',
        selectSingle(
          ['onSaveFailure'],
          'On A Failed Save',
          {
            kind: 'INLINE_OPTIONS',
            options: [
              { code: 'HALF', label: 'Half damage', description: 'The holder takes half damage.' },
              { code: 'FULL', label: 'Full damage', description: 'The holder takes full damage.' }
            ]
          },
          {
            requiredIf: true,
            showIf: isSaveForHalf
          }
        )
      )
      .set(
        'bonuses',
        groupArray(['bonuses'], 'Reduction Bonuses', () => OUTCOME_BONUS_NODE_MAP, {
          presentation: 'inline',
          requiredIf: true,
          showIf: isIncomingReduction
        })
      )
      .set(
        'savingThrow',
        groupObject(['savingThrow'], 'Attacker Saving Throw', () => SAVING_THROW_NODE_MAP, {
          presentation: 'inline',
          requiredIf: true,
          showIf: parent.field(['valueDomainCode']).eq('INCOMING_ATTACK_GATE')
        })
      )
      .set(
        'attackerCreatureTypeIds',
        selectMulti(
          ['attackerCreatureTypeIds'],
          'Attacker Creature Types',
          {
            kind: 'DATA',
            relationship: table('creature_types', {
              selectColumns: ['id', 'label', 'description']
            })
          },
          { showIf: parent.field(['valueDomainCode']).eq('INCOMING_ATTACK_GATE') }
        )
      )
      .set(
        'successImmunity',
        groupObject(
          ['successImmunity'],
          'Success Immunity',
          () => INCOMING_GATE_SUCCESS_IMMUNITY_NODE_MAP,
          {
            presentation: 'inline',
            showIf: parent.field(['valueDomainCode']).eq('INCOMING_ATTACK_GATE')
          }
        )
      )
  }
)

const modifierGrant = buildNodeMap<ModifierGrantUnion>()

const MODIFIER_GRANT_SECTIONS = {
  modifier: { id: 'modifier', label: 'Modifier', order: 10 },
  domain: { id: 'domain', label: 'Domain', order: 20 },
  value: { id: 'value', label: 'Value', order: 30 }
} as const

export const MODIFIER_GRANT_NODE_MAP = modifierGrant.define(
  'modifierGrant',
  ({ map, nodes, cond, logic }) => {
    map.clearWhenHidden(['payload'])
    const { text, number, selectSingle, groupObject } = nodes
    const local = cond.local()
    const { and, or } = logic

    map
      .set(
        'grantKind',
        text(['grantKind'], 'Grant Kind', {
          section: MODIFIER_GRANT_SECTIONS.modifier,
          order: 10,
          authoring: { exposure: 'system' }
        })
      )
      .set('id', text(['id'], 'ID', SYSTEM_FIELD_AUTHORING))
      .set('order', number(['order'], 'Order', SYSTEM_FIELD_AUTHORING))
      .set(
        'selectionKind',
        selectSingle(
          ['selectionKind'],
          'Selection Kind',
          {
            kind: 'INLINE_OPTIONS',
            options: [AUTHORING_SELECTION_REGISTRY.GRANTED]
          },
          {
            section: MODIFIER_GRANT_SECTIONS.modifier,
            order: 20,
            authoring: { exposure: 'system' }
          }
        )
      )
      .set(
        'valueDomainCode',
        selectSingle(
          ['valueDomainCode'],
          'Value Domain',
          offeredOrHeld(['valueDomainCode'], VALUE_DOMAIN_OPTIONS, UNPUBLISHABLE_VALUE_DOMAINS),
          { section: MODIFIER_GRANT_SECTIONS.modifier, order: 30, requiredIf: true }
        )
      )
      .set(
        'modifierKind',
        selectSingle(
          ['modifierKind'],
          'Modifier Kind',
          offeredOrHeld(['modifierKind'], MODIFIER_KIND_OPTIONS, UNPUBLISHABLE_MODIFIER_KINDS),
          { section: MODIFIER_GRANT_SECTIONS.modifier, order: 40, requiredIf: true }
        )
      )
      .set(
        'scope',
        selectSingle(
          ['scope'],
          'Scope',
          {
            kind: 'INLINE_OPTIONS',
            options: MODIFIER_SCOPE_OPTIONS
          },
          { section: MODIFIER_GRANT_SECTIONS.modifier, order: 50, requiredIf: true }
        )
      )
      .set(
        'domain',
        groupObject(['domain'], 'Domain', () => MODIFIER_GRANT_DOMAIN_NODE_MAP, {
          presentation: 'inline',
          section: MODIFIER_GRANT_SECTIONS.domain,
          order: 10,
          showIf: or([
            local.field(['valueDomainCode']).eq('ATTACK_ROLL'),
            local.field(['valueDomainCode']).eq('ATTACKS_AGAINST'),
            local.field(['valueDomainCode']).eq('ATTACK_TRAIT'),
            local.field(['valueDomainCode']).eq('CRITICAL_HIT_THRESHOLD'),
            local.field(['valueDomainCode']).eq('CRITICAL_EXTRA_DICE'),
            local.field(['valueDomainCode']).eq('DAMAGE_DIE_REROLL'),
            local.field(['valueDomainCode']).eq('ABILITY_CHECK'),
            local.field(['valueDomainCode']).eq('SAVING_THROW_MODIFIER'),
            local.field(['valueDomainCode']).eq('SKILL_MODIFIER'),
            local.field(['valueDomainCode']).eq('ABILITY_SCORE'),
            local.field(['valueDomainCode']).eq('ABILITY_SCORE_MAXIMUM'),
            local.field(['valueDomainCode']).eq('SPEED'),
            local.field(['valueDomainCode']).eq('SENSE_RANGE'),
            local.field(['valueDomainCode']).eq('DAMAGE'),
            local.field(['valueDomainCode']).eq('SPELL_SLOT_COUNT'),
            local.field(['valueDomainCode']).eq('HEALING_DEALT'),
            local.field(['valueDomainCode']).eq('CONCENTRATION_CAPACITY'),
            local.field(['valueDomainCode']).eq('GRANTED_ACTION_OPTION')
          ])
          // Note: CONDITION_IMMUNITY uses payload conditionTypeId only — no domain params needed
        })
      )
      .set(
        'payload',
        groupObject(['payload'], 'Value', () => MODIFIER_GRANT_PAYLOAD_NODE_MAP, {
          presentation: 'inline',
          section: MODIFIER_GRANT_SECTIONS.value,
          order: 10,
          showIf: or([
            local.field(['modifierKind']).eq('BONUS'),
            local.field(['modifierKind']).eq('PENALTY'),
            local.field(['modifierKind']).eq('SET_VALUE'),
            local.field(['modifierKind']).eq('CAP_VALUE'),
            local.field(['modifierKind']).eq('MINIMUM_VALUE'),
            local.field(['modifierKind']).eq('MULTIPLY'),
            local.field(['modifierKind']).eq('ADD_BONUS_DIE'),
            local.field(['modifierKind']).eq('MINIMUM_ROLL'),
            local.field(['modifierKind']).eq('REPLACE_DAMAGE_TYPE'),
            local.field(['modifierKind']).eq('SAVE_SUCCESS_DAMAGE'),
            local.field(['modifierKind']).eq('REPLACE_RANGE_KIND'),
            local.field(['modifierKind']).eq('REPLACE_DURATION_KIND'),
            local.field(['modifierKind']).eq('REPLACE_SHAPE_KIND'),
            local.field(['modifierKind']).eq('REPLACE_CHARGE_RESET_KIND'),
            local.field(['modifierKind']).eq('MODIFY_CHARGE_LIMIT'),
            local.field(['modifierKind']).eq('ABILITY_MODIFIER_BONUS'),
            local.field(['modifierKind']).eq('ADD_OPTION'),
            local.field(['modifierKind']).eq('REMOVE_OPTION'),
            local.field(['modifierKind']).eq('OPTIONAL_ABILITY_MODIFIER_BONUS'),
            local.field(['modifierKind']).eq('ROLL_INFLUENCE'),
            local.field(['modifierKind']).eq('SUPPRESS_ROLL_INFLUENCE'),
            and([
              local.field(['modifierKind']).eq('ENABLE'),
              or([
                local.field(['valueDomainCode']).eq('ATTACK_DECOYS'),
                local.field(['valueDomainCode']).eq('DAMAGE_INTERCEPTION'),
                local.field(['valueDomainCode']).eq('DELEGATED_ATTACK'),
                local.field(['valueDomainCode']).eq('END_EVENT_EXEMPTION'),
                local.field(['valueDomainCode']).eq('INCOMING_DAMAGE'),
                local.field(['valueDomainCode']).eq('INCOMING_ATTACK_GATE')
              ])
            ])
          ]),
          requiredIf: true
        })
      )
      .set(
        'stacking',
        selectSingle(
          ['stacking'],
          'Stacking',
          { kind: 'INLINE_OPTIONS', options: [{ code: 'ADDITIVE', label: 'Additive' }] },
          {
            section: MODIFIER_GRANT_SECTIONS.value,
            order: 20,
            hiddenBehavior: 'CLEAR',
            showIf: or([
              local.field(['modifierKind']).eq('BONUS'),
              local.field(['modifierKind']).eq('PENALTY'),
              local.field(['modifierKind']).eq('MULTIPLY'),
              local.field(['modifierKind']).eq('ADD_BONUS_DIE')
            ])
          }
        )
      )
      .set(
        'restrictions',
        groupObject(['restrictions'], 'Restrictions', () => FACET_NODE_MAP, {
          presentation: 'inline',
          section: MODIFIER_GRANT_SECTIONS.modifier,
          order: 40,
          authoring: {
            actions: [
              {
                type: 'collection.add',
                label: 'Add',
                presentation: AUTHORING_ACTION_PRESENTATIONS.button
              }
            ]
          }
        })
      )
  },
  {
    collection: {
      rowSummary: 'modifier'
    }
  }
)

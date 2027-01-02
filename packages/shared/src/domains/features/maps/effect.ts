import type {
  EffectAuthored,
  EffectPathAuthored,
  FeatureEffectAuthored,
  FeatureGrantedSpellCastAuthored,
  FeatureSpellCastAuthored,
  FeatureWeaponAttackAuthored
} from '#authored'
import { EQUIPMENT_GRIP_OPTIONS, EQUIPMENT_PROPERTY_OPTIONS } from '#core'
import { EFFECT_NODE_MAP } from '../../effects/maps/effect.js'
import { EFFECT_FIELD_SECTIONS } from '../../effects/maps/effectFieldSections.js'
import { PATH_NODE_MAP } from '../../effects/maps/path.js'
import { isWeaponAttackEffect } from '../../effects/maps/weaponAttackEffect.js'
import { buildNodeMap, type NodeMap } from '#utils'

const spellCast = buildNodeMap<FeatureSpellCastAuthored>()

/** The spell a Creature action casts: the level it is cast at (D136). */
const SPELL_CAST_NODE_MAP = spellCast.define('spellCast', ({ map, nodes }) => {
  map.set(
    'castLevel',
    nodes.number(['castLevel'], 'Cast level', { constraints: { minimum: 1, maximum: 9 } })
  )
})

const grantedSpellCast = buildNodeMap<FeatureGrantedSpellCastAuthored>()

/** The granted spell an action casts, chosen when it is used (D156). */
const GRANTED_SPELL_CAST_NODE_MAP = grantedSpellCast.define(
  'featureGrantedSpellCast',
  ({ map, nodes }) => {
    map.set(
      'spellKind',
      nodes.selectSingle(['spellKind'], 'Granted spell', {
        kind: 'INLINE_OPTIONS',
        options: [
          {
            code: 'CANTRIP',
            label: 'A cantrip',
            description: 'Casts one of the granted cantrips.'
          },
          {
            code: 'LEVELED',
            label: 'A levelled spell',
            description: 'Casts one of the granted levelled spells from a spell slot as normal.'
          }
        ]
      })
    )
  }
)

const weaponAttack = buildNodeMap<FeatureWeaponAttackAuthored>()

/** An attack made with each wielded weapon that has these properties (D156). */
const WEAPON_ATTACK_NODE_MAP = weaponAttack.define('featureWeaponAttack', ({ map, nodes }) => {
  map.set(
    'requiredPropertyCodes',
    nodes.selectMulti(['requiredPropertyCodes'], 'Weapon properties', {
      kind: 'INLINE_OPTIONS',
      options: EQUIPMENT_PROPERTY_OPTIONS
    })
  )
})

const {
  useRestrictions: _useRestrictions,
  attackRestrictions,
  saveRestrictions,
  ...unrestrictedPathNodes
} = PATH_NODE_MAP.nodes

/** An Outcome Path of a Creature's action, whose use nothing restricts. */
const CREATURE_PATH_NODE_MAP = buildNodeMap<EffectPathAuthored>().define(
  'creatureEffectPath',
  ({ map }) => {
    map.merge({ ...unrestrictedPathNodes, attackRestrictions, saveRestrictions })
  },
  PATH_NODE_MAP.authoring
)

/** An Outcome Path of a Vehicle's action, which nothing restricts. */
const VEHICLE_PATH_NODE_MAP = buildNodeMap<EffectPathAuthored>().define(
  'vehicleEffectPath',
  ({ map }) => {
    map.merge(unrestrictedPathNodes)
  },
  PATH_NODE_MAP.authoring
)

const { paths: _paths, ...effectNodes } = EFFECT_NODE_MAP.nodes
const featureEffect = buildNodeMap<FeatureEffectAuthored>()

/**
 * A Creature's effect editor: the shared one plus the optional grip of a versatile weapon attack,
 * which authors one effect per grip, the spell an action casts, and an attack made with each wielded
 * weapon. The Feature and Creature schemas enforce them on save.
 */
export const FEATURE_EFFECT_NODE_MAP = featureEffect.define(
  'featureEffect',
  ({ map, nodes, cond }) => {
    map
      .sectionRest(EFFECT_FIELD_SECTIONS.details)
      .inSection(EFFECT_FIELD_SECTIONS.special, [
        'grip',
        'spellCast',
        'grantedSpellCast',
        'weaponAttack'
      ])
      .merge(effectNodes as NodeMap<FeatureEffectAuthored>['nodes'])
      .set(
        'paths',
        nodes.groupArray(['paths'], 'Outcome Paths', () => CREATURE_PATH_NODE_MAP, {
          presentation: 'branch'
        })
      )
      .set(
        'grip',
        nodes.selectSingle(
          ['grip'],
          'Versatile grip',
          { kind: 'INLINE_OPTIONS', options: EQUIPMENT_GRIP_OPTIONS },
          {
            description:
              'The hands this attack is made with, when a versatile weapon has one attack per grip.',
            // The schema allows a grip on a weapon attack only, so one left behind is cleared.
            hiddenBehavior: 'CLEAR',
            showIf: isWeaponAttackEffect(
              cond.local().field(['invocation', 'kind']),
              cond.local().field(['invocation', 'triggerCode'])
            )
          }
        )
      )
      .set(
        'spellCast',
        nodes.groupObject(['spellCast'], 'Casts a spell', () => SPELL_CAST_NODE_MAP, {
          presentation: 'inline',
          description:
            'Fill in when using this casts a spell. It sets the level the spell is cast at.'
        })
      )
      .set(
        'grantedSpellCast',
        nodes.groupObject(
          ['grantedSpellCast'],
          'Casts a granted spell',
          () => GRANTED_SPELL_CAST_NODE_MAP,
          {
            presentation: 'inline',
            description: 'Fill in when using this casts a spell the holder was granted.'
          }
        )
      )
      .set(
        'weaponAttack',
        nodes.groupObject(
          ['weaponAttack'],
          'Attacks with each wielded weapon',
          () => WEAPON_ATTACK_NODE_MAP,
          {
            presentation: 'inline',
            description: 'Fill in when using this makes one attack with each weapon held.'
          }
        )
      )
  },
  EFFECT_NODE_MAP.authoring
)

/** A Vehicle's effect editor: the shared one without restrictions. */
export const VEHICLE_EFFECT_NODE_MAP = buildNodeMap<EffectAuthored>().define(
  'vehicleEffect',
  ({ map, nodes }) => {
    map.merge(effectNodes as NodeMap<EffectAuthored>['nodes']).set(
      'paths',
      nodes.groupArray(['paths'], 'Outcome Paths', () => VEHICLE_PATH_NODE_MAP, {
        presentation: 'branch'
      })
    )
  },
  EFFECT_NODE_MAP.authoring
)

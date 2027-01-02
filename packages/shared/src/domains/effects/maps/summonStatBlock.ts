import type { SummonAttackAuthored, SummonStatBlockAuthored } from '#authored'
import { SUMMON_DAMAGEABILITY_KIND, SUMMON_VISIBILITY_KIND } from '#authored'
import { AUTHORED_LIMITS, buildNodeMap, type NodeMap, SYSTEM_FIELD_AUTHORING } from '#utils'
import { MODIFIER_GRANT_NODE_MAP } from '../../grants/maps/modifier.js'
import {
  MEASUREMENT_NODE_MAP,
  NUMERIC_EXPR_NODE_MAP,
  SPEED_NODE_MAP
} from '../../shared/maps/index.js'

type SummonGrantsNode = NonNullable<SummonStatBlockAuthored['grants']>
type SummonAbilityScoresNode = NonNullable<SummonStatBlockAuthored['abilityScores']>

const SUMMON_DAMAGEABILITY_OPTIONS = [
  { code: SUMMON_DAMAGEABILITY_KIND.NORMAL, label: 'Normal' },
  { code: SUMMON_DAMAGEABILITY_KIND.INVULNERABLE, label: 'Invulnerable' },
  { code: SUMMON_DAMAGEABILITY_KIND.SPECIAL, label: 'Special' }
] as const

const SUMMON_VISIBILITY_OPTIONS = [
  { code: SUMMON_VISIBILITY_KIND.VISIBLE, label: 'Visible' },
  { code: SUMMON_VISIBILITY_KIND.INVISIBLE, label: 'Invisible' },
  { code: SUMMON_VISIBILITY_KIND.SPECIAL, label: 'Special' }
] as const

const summonGrants = buildNodeMap<SummonGrantsNode>()
const summonAbilityScores = buildNodeMap<SummonAbilityScoresNode>()
const summonStatBlock = buildNodeMap<SummonStatBlockAuthored>()
const summonAttack = buildNodeMap<SummonAttackAuthored>()

const SUMMON_GRANTS_NODE_MAP: NodeMap<SummonGrantsNode> = summonGrants.define(
  'summonGrants',
  ({ map, nodes }) => {
    map.set(
      'modifiers',
      nodes.groupArray(['modifiers'], 'Modifier Grants', () => MODIFIER_GRANT_NODE_MAP, {
        presentation: 'inline'
      })
    )
  }
)

const SUMMON_ABILITY_SCORES_NODE_MAP: NodeMap<SummonAbilityScoresNode> =
  summonAbilityScores.defineKeyed('summonAbilityScores', {
    rows: summonAbilityScores.data.table('abilities', {
      selectColumns: ['id', 'label', 'description']
    }),
    entry: {
      kind: 'GROUP',
      groupKind: 'OBJECT',
      presentation: 'inline',
      nodes: () => NUMERIC_EXPR_NODE_MAP
    }
  })

const SUMMON_ATTACK_NODE_MAP: NodeMap<SummonAttackAuthored> = summonAttack.define(
  'summonAttack',
  ({ map, nodes, data }) => {
    const { text, number, selectSingle, groupObject } = nodes
    const { table } = data

    map
      .set('id', text(['id'], 'ID', SYSTEM_FIELD_AUTHORING))
      .set('order', number(['order'], 'Order', { ...SYSTEM_FIELD_AUTHORING, requiredIf: true }))
      .set('label', text(['label'], 'Label', { requiredIf: true }))
      .set('attackBonus', number(['attackBonus'], 'Attack Bonus', { requiredIf: true }))
      .set(
        'reach',
        groupObject(['reach'], 'Reach', () => MEASUREMENT_NODE_MAP, {
          presentation: 'inline',
          requiredIf: true
        })
      )
      .set(
        'damageTypeId',
        selectSingle(
          ['damageTypeId'],
          'Damage Type',
          {
            kind: 'DATA',
            relationship: table('damage_types', { selectColumns: ['id', 'label', 'description'] })
          },
          { requiredIf: true }
        )
      )
      .set(
        'diceConfig',
        text(['diceConfig'], 'Damage Dice', { constraints: { format: 'DICE' }, requiredIf: true })
      )
  }
)

export const SUMMON_STAT_BLOCK_NODE_MAP: NodeMap<SummonStatBlockAuthored> = summonStatBlock.define(
  'summonStatBlock',
  ({ map, nodes, data }) => {
    const { selectSingle, text, toggle, groupObject, groupArray, selectMulti } = nodes
    const { table } = data

    map
      .set(
        'creatureTypeId',
        selectSingle(['creatureTypeId'], 'Creature Type', {
          kind: 'DATA',
          relationship: table('creature_types', { selectColumns: ['id', 'label', 'description'] })
        })
      )
      .set(
        'attacks',
        groupArray(['attacks'], 'Attacks', () => SUMMON_ATTACK_NODE_MAP, {
          presentation: 'summary'
        })
      )
      .set(
        'size',
        selectSingle(['size'], 'Size', {
          kind: 'DATA',
          relationship: table('sizes', { selectColumns: ['id', 'label', 'description'] })
        })
      )
      .set('occupiesSpace', toggle(['occupiesSpace'], 'Occupies Space'))
      .set(
        'armorClass',
        groupObject(['armorClass'], 'Armor Class', () => NUMERIC_EXPR_NODE_MAP, {
          presentation: 'inline'
        })
      )
      .set(
        'armorClassNote',
        text(['armorClassNote'], 'Armor Class Note', {
          constraints: { maximumLength: AUTHORED_LIMITS.plainTextCharacters }
        })
      )
      .set(
        'hitPoints',
        groupObject(['hitPoints'], 'Hit Points', () => NUMERIC_EXPR_NODE_MAP, {
          presentation: 'inline'
        })
      )
      .set(
        'speeds',
        groupArray(['speeds'], 'Movement', () => SPEED_NODE_MAP, { presentation: 'inline' })
      )
      .set(
        'abilityScores',
        groupObject(['abilityScores'], 'Ability Scores', () => SUMMON_ABILITY_SCORES_NODE_MAP, {
          presentation: 'inline'
        })
      )
      .set(
        'senses',
        selectMulti(['senses'], 'Senses', {
          kind: 'DATA',
          relationship: table('senses', {
            selectColumns: ['id', 'label', 'description']
          })
        })
      )
      .set(
        'passivePerception',
        groupObject(['passivePerception'], 'Passive Perception', () => NUMERIC_EXPR_NODE_MAP, {
          presentation: 'inline'
        })
      )
      .set(
        'grants',
        groupObject(['grants'], 'Grants', () => SUMMON_GRANTS_NODE_MAP, { presentation: 'inline' })
      )
      .set(
        'damageabilityKind',
        selectSingle(['damageabilityKind'], 'Damageability', {
          kind: 'INLINE_OPTIONS',
          options: SUMMON_DAMAGEABILITY_OPTIONS
        })
      )
      .set(
        'visibilityKind',
        selectSingle(['visibilityKind'], 'Visibility', {
          kind: 'INLINE_OPTIONS',
          options: SUMMON_VISIBILITY_OPTIONS
        })
      )
  }
)

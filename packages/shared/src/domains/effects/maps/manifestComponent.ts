import type {
  ManifestBehaviorAuthored,
  ManifestComponentAuthored,
  ManifestProximityRuleAuthored
} from '#authored'
import { MANIFEST_BLOCKING_RULE_OPTIONS, MANIFEST_REQUIRED_SIGHT_OPTIONS } from '#authored'
import { buildNodeMap, type NodeMap, SYSTEM_FIELD_AUTHORING } from '#utils'
import { MEASUREMENT_NODE_MAP } from '../../shared/maps/index.js'
import { inlineOptions } from './inlineOptions.js'
import { MANIFEST_DESTRUCTION_CRITERION_NODE_MAP } from './manifestDestructionCriterion.js'
import {
  MANIFEST_OCCUPANT_CONDITION_IMMUNITY_NODE_MAP,
  MANIFEST_OCCUPANT_SAVE_BONUS_NODE_MAP
} from './manifestOccupantAura.js'

type ManifestComponentRegionNode = NonNullable<ManifestComponentAuthored['region']>

const manifestComponent = buildNodeMap<ManifestComponentAuthored>()
const manifestComponentRegion = buildNodeMap<ManifestComponentRegionNode>()
const manifestProximityRule = buildNodeMap<ManifestProximityRuleAuthored>()

/**
 * The map of a manifestation's part and of its proximity rule. Both hold behaviors, whose map the
 * path module owns and passes in, so the two modules do not import each other.
 */
export function manifestComponentMaps(behavior: () => NodeMap<ManifestBehaviorAuthored>) {
  const MANIFEST_COMPONENT_REGION_NODE_MAP: NodeMap<ManifestComponentRegionNode> =
    manifestComponentRegion.define('manifestComponentRegion', ({ map, nodes }) => {
      const { selectSingle, groupObject } = nodes

      map
        .set(
          'kind',
          selectSingle(
            ['kind'],
            'Region',
            {
              kind: 'INLINE_OPTIONS',
              options: [{ code: 'SIDE_BAND', label: 'Band on the Chosen Side' }]
            },
            { requiredIf: true }
          )
        )
        .set(
          'distance',
          groupObject(['distance'], 'Band Distance', () => MEASUREMENT_NODE_MAP, {
            presentation: 'inline',
            requiredIf: true
          })
        )
    })

  const MANIFEST_COMPONENT_NODE_MAP: NodeMap<ManifestComponentAuthored> = manifestComponent.define(
    'manifestComponent',
    ({ map, nodes, data }) => {
      const { text, number, selectSingle, selectMulti, toggle, groupArray, groupObject } = nodes
      const { table } = data

      map
        .set('id', text(['id'], 'ID', SYSTEM_FIELD_AUTHORING))
        .set('order', number(['order'], 'Order', { ...SYSTEM_FIELD_AUTHORING, requiredIf: true }))
        .set('label', text(['label'], 'Label', { requiredIf: true }))
        .set(
          'region',
          groupObject(['region'], 'Region', () => MANIFEST_COMPONENT_REGION_NODE_MAP, {
            presentation: 'inline'
          })
        )
        .set(
          'interactionKinds',
          selectMulti(['interactionKinds'], 'Interactions', {
            kind: 'INLINE_OPTIONS',
            options: [
              { code: 'ENTER_OR_PASS_THROUGH', label: 'Enter or Pass Through' },
              { code: 'MOVE_ACROSS', label: 'Move Across' },
              { code: 'ENTER_SPACE', label: 'Enter Space' },
              { code: 'LEAVE_SPACE', label: 'Leave Space' },
              { code: 'START_TURN_IN_SPACE', label: 'Start Turn in Space' },
              { code: 'END_TURN_IN_SPACE', label: 'End Turn in Space' },
              { code: 'START_OF_SOURCE_TURN', label: 'Start of Source Turn' },
              { code: 'MELEE_HIT_ON_SOURCE', label: 'Melee Hit on Source' },
              { code: 'SOURCE_HIT', label: 'Source Hits' },
              { code: 'TARGET_TAKES_FIRE_DAMAGE', label: 'Target Takes Fire Damage' },
              { code: 'START_OF_ATTACHED_TARGET_TURN', label: 'Start of Attached Target Turn' },
              {
                code: 'END_OF_ATTACHED_TARGET_NEXT_TURN',
                label: 'End of Attached Target Next Turn'
              }
            ]
          })
        )
        .set('bypassAtHalfSpeed', toggle(['bypassAtHalfSpeed'], 'Bypass at Half Speed'))
        .set(
          'choosesUnaffected',
          toggle(['choosesUnaffected'], 'Caster Chooses Unaffected Creatures')
        )
        .set(
          'movementCostMultiplier',
          number(['movementCostMultiplier'], 'Movement Cost Multiplier', {
            constraints: { minimum: 0.01 }
          })
        )
        .set(
          'perDistanceMoved',
          groupObject(
            ['perDistanceMoved'],
            'Applies per Distance Moved',
            () => MEASUREMENT_NODE_MAP,
            {
              presentation: 'inline'
            }
          )
        )
        .set('requiresFullyWithin', toggle(['requiresFullyWithin'], 'Requires Fully Within'))
        .set(
          'requiredSight',
          selectMulti(
            ['requiredSight'],
            'Requires Sight',
            inlineOptions(MANIFEST_REQUIRED_SIGHT_OPTIONS)
          )
        )
        .set(
          'automaticSaveSuccessImmunityDamageTypeId',
          selectSingle(
            ['automaticSaveSuccessImmunityDamageTypeId'],
            'Automatic Save Success on Damage Immunity',
            {
              kind: 'DATA',
              relationship: table('damage_types', {
                selectColumns: ['id', 'label', 'description']
              })
            }
          )
        )
        .set(
          'occupantSaveBonus',
          groupObject(
            ['occupantSaveBonus'],
            'Occupant Save Bonus',
            () => MANIFEST_OCCUPANT_SAVE_BONUS_NODE_MAP,
            {
              presentation: 'inline'
            }
          )
        )
        .set(
          'occupantConditionImmunity',
          groupObject(
            ['occupantConditionImmunity'],
            'Occupant Condition Immunity',
            () => MANIFEST_OCCUPANT_CONDITION_IMMUNITY_NODE_MAP,
            { presentation: 'inline' }
          )
        )
        .set('requiresIgnition', toggle(['requiresIgnition'], 'Requires Ignition'))
        .set(
          'maxApplicationsPerTurn',
          number(['maxApplicationsPerTurn'], 'Maximum Applications per Turn', {
            constraints: { minimum: 1 }
          })
        )
        .set(
          'maxApplicationsTotal',
          number(['maxApplicationsTotal'], 'Maximum Total Applications', {
            constraints: { minimum: 1 }
          })
        )
        .set('armorClass', number(['armorClass'], 'Armor Class', { constraints: { minimum: 0 } }))
        .set('hitPoints', number(['hitPoints'], 'Hit Points', { constraints: { minimum: 0 } }))
        .set(
          'blockingRules',
          selectMulti(['blockingRules'], 'Blocks', inlineOptions(MANIFEST_BLOCKING_RULE_OPTIONS))
        )
        .set(
          'destructionCriteria',
          groupArray(
            ['destructionCriteria'],
            'Destruction Criteria',
            () => MANIFEST_DESTRUCTION_CRITERION_NODE_MAP,
            { presentation: 'summary' }
          )
        )
        .set(
          'releaseCriteria',
          groupArray(
            ['releaseCriteria'],
            'Release Criteria',
            () => MANIFEST_DESTRUCTION_CRITERION_NODE_MAP,
            { presentation: 'summary' }
          )
        )
        .set(
          'behaviors',
          groupArray(['behaviors'], 'Behaviors', behavior, {
            presentation: 'summary'
          })
        )
    }
  )

  const MANIFEST_PROXIMITY_RULE_NODE_MAP: NodeMap<ManifestProximityRuleAuthored> =
    manifestProximityRule.define('manifestProximityRule', ({ map, nodes }) => {
      const { text, selectMulti, toggle, groupObject } = nodes

      map
        .set('id', text(['id'], 'ID', SYSTEM_FIELD_AUTHORING))
        .set(
          'events',
          selectMulti(
            ['events'],
            'Events',
            {
              kind: 'INLINE_OPTIONS',
              options: [
                { code: 'MOVE_WITHIN', label: 'Move Within Range' },
                { code: 'START_TURN', label: 'Start Turn Within Range' }
              ]
            },
            { requiredIf: true }
          )
        )
        .set(
          'distance',
          groupObject(['distance'], 'Distance', () => MEASUREMENT_NODE_MAP, {
            presentation: 'inline',
            requiredIf: true
          })
        )
        .set('requiresSight', toggle(['requiresSight'], 'Requires Sight'))
        .set(
          'behavior',
          groupObject(['behavior'], 'Behavior', behavior, {
            presentation: 'inline',
            requiredIf: true
          })
        )
    })

  return { component: MANIFEST_COMPONENT_NODE_MAP, proximityRule: MANIFEST_PROXIMITY_RULE_NODE_MAP }
}

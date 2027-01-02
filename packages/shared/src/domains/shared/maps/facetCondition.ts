import { buildNodeMap, type ConditionIfExpr, type NodeEntry, type NodeMap } from '#utils'
import type { FacetConditionAuthored, PredicateConditionAuthored } from '#authored'
import {
  AUTHORING_CONSTRAINT,
  AUTHORING_CONSTRAINT_OPTIONS,
  SELECTABLE_PREDICATE_CODES
} from '#core'
import { WHICH_ONES_OPTIONS } from './facetLogicAuthoring.js'

const facetConditionNode = buildNodeMap<FacetConditionAuthored>()

export function createFacetConditionNodeMap(
  mapId: string,
  predicateMap: NodeMap<PredicateConditionAuthored>
) {
  return facetConditionNode.define(
    mapId,
    ({ map, nodes, cond, logic }) => {
      const local = cond.local()
      const isPredicate = local.field(['kind']).eq('PREDICATE')
      const usesSelection = logic.and([
        isPredicate,
        logic.or(SELECTABLE_PREDICATE_CODES.map((code) => local.field(['predicateCode']).eq(code)))
      ])

      map
        .set(
          'constraint',
          nodes.selectSingle(
            ['constraint'],
            'Match',
            {
              kind: 'INLINE_OPTIONS',
              options: AUTHORING_CONSTRAINT_OPTIONS
            },
            { order: 2, requiredIf: true, authoring: { negates: AUTHORING_CONSTRAINT.EXCLUDE } }
          )
        )
        .set(
          'authoringModeKind',
          nodes.selectSingle(
            ['authoringModeKind'],
            'Which ones',
            {
              kind: 'INLINE_OPTIONS',
              options: WHICH_ONES_OPTIONS
            },
            {
              order: 3,
              authoring: { quiet: true },
              hiddenBehavior: 'CLEAR',
              requiredIf: true,
              showIf: usesSelection
            }
          )
        )
        .merge(toConditionBranchNodes(predicateMap, 'predicate', isPredicate, logic.and))
    },
    {
      collection: {
        rowSummary: 'facet-condition'
      },
      // "Barbarian level 1 to 8", "Strength 13 or higher", "Enemy Near Target 5 ft".
      summaryPattern: [
        '{classIds} level {min..max}',
        '{abilities} {min..max}',
        '{predicateCode} {min..max}',
        '{predicateCode} up to {maxSpeedFraction} of speed'
      ].join('|')
    }
  )
}

function toConditionBranchNodes<TCondition extends object>(
  branchMap: NodeMap<TCondition>,
  prefix: string,
  branchCondition: ConditionIfExpr,
  and: (conditions: readonly ConditionIfExpr[]) => ConditionIfExpr
): Record<string, NodeEntry<FacetConditionAuthored>> {
  return Object.fromEntries(
    Object.entries(branchMap.nodes)
      .filter(([nodeId]) => nodeId !== 'constraint' && nodeId !== 'authoringModeKind')
      .map(([nodeId, node]) => [
        `${prefix}${nodeId.charAt(0).toUpperCase()}${nodeId.slice(1)}`,
        {
          ...node,
          order: (node.order ?? 0) + 10,
          hiddenBehavior: 'CLEAR',
          showIf: node.showIf === undefined ? branchCondition : and([branchCondition, node.showIf])
        }
      ])
  ) as Record<string, NodeEntry<FacetConditionAuthored>>
}

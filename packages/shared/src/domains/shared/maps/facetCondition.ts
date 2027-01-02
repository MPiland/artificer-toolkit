import { buildNodeMap, type ConditionIfExpr, type NodeEntry, type NodeMap } from '#utils'
import type { FacetConditionAuthored, PredicateConditionAuthored } from '#authored'
import {
  AUTHORING_CONSTRAINT_OPTIONS,
  AUTHORING_MODE_KIND_OPTIONS,
  SELECTABLE_PREDICATE_CODES
} from '#core'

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
            'Constraint',
            {
              kind: 'INLINE_OPTIONS',
              options: AUTHORING_CONSTRAINT_OPTIONS
            },
            { order: 2, requiredIf: true }
          )
        )
        .set(
          'authoringModeKind',
          nodes.selectSingle(
            ['authoringModeKind'],
            'Authoring Mode',
            {
              kind: 'INLINE_OPTIONS',
              options: AUTHORING_MODE_KIND_OPTIONS
            },
            {
              order: 3,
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
      }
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

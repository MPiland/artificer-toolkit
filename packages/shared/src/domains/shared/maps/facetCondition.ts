import { buildNodeMap, type ConditionIfExpr, type NodeEntry, type NodeMap } from '#utils'
import type {
  ExistsConditionAuthored,
  FacetConditionAuthored,
  PredicateConditionAuthored
} from '#authored'
import {
  AUTHORING_CONSTRAINT_OPTIONS,
  AUTHORING_MODE_KIND_OPTIONS,
  SELECTABLE_PREDICATE_CODES
} from '#core'

const facetConditionNode = buildNodeMap<FacetConditionAuthored>()

const FACET_CONDITION_KIND_OPTIONS = [
  {
    code: 'PREDICATE',
    label: 'Property',
    description: 'Test a property of the selected subject.'
  },
  {
    code: 'EXISTS',
    label: 'Related Subject',
    description: 'Require or exclude a related subject.'
  }
] as const

/** A predicate condition; with `existsMap`, one of a predicate or a related subject. */
export function createFacetConditionNodeMap(
  mapId: string,
  predicateMap: NodeMap<PredicateConditionAuthored>,
  existsMap?: NodeMap<ExistsConditionAuthored>
) {
  return facetConditionNode.define(
    mapId,
    ({ map, nodes, cond, logic }) => {
      const local = cond.local()
      const isExists = local.field(['kind']).eq('EXISTS')
      const isPredicate = local.field(['kind']).eq('PREDICATE')
      const usesSelection = logic.and([
        isPredicate,
        logic.or(SELECTABLE_PREDICATE_CODES.map((code) => local.field(['predicateCode']).eq(code)))
      ])

      if (existsMap)
        map
          .set(
            'kind',
            nodes.selectSingle(
              ['kind'],
              'Condition Type',
              { kind: 'INLINE_OPTIONS', options: FACET_CONDITION_KIND_OPTIONS },
              { order: 1, requiredIf: true }
            )
          )
          .merge(toConditionBranchNodes(existsMap, 'exists', isExists, logic.and))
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
              showIf: existsMap ? logic.or([isExists, usesSelection]) : usesSelection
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

import { buildNodeMap, type ConditionIfExpr, type NodeEntry, type NodeMap } from '#utils'
import type {
  ExistsConditionAuthored,
  FacetConditionAuthored,
  PredicateConditionAuthored
} from '#authored'
import {
  AUTHORING_CONSTRAINT,
  AUTHORING_CONSTRAINT_OPTIONS,
  RELATION_CODES,
  RELATION_SUBJECTS,
  SELECTABLE_PREDICATE_CODES
} from '#core'
import { WHICH_ONES_OPTIONS } from './facetLogicAuthoring.js'
import type { FacetExistMin } from './facetExists.js'
import { facetNarrowingHolds, type FacetNarrowing } from './facetNarrowing.js'

const facetConditionNode = buildNodeMap<FacetConditionAuthored>()

const FACET_PREDICATE_CONDITION_OPTION = {
  code: 'PREDICATE',
  label: 'Property',
  description: 'Test a property of the selected subject.'
} as const

const FACET_EXISTS_CONDITION_OPTION = {
  code: 'EXISTS',
  label: 'Related Subject',
  description: 'Require or exclude a related subject.'
} as const

const RELATIONAL_TARGET_CODES = RELATION_CODES.filter((relationCode) =>
  (RELATION_SUBJECTS as readonly string[]).includes(relationCode)
)

export function createFacetConditionNodeMap(
  mapId: string,
  existsMap: NodeMap<ExistsConditionAuthored>,
  predicateMap: NodeMap<PredicateConditionAuthored>,
  ownerScope: 'PARENT' | 'BODY',
  narrowing?: FacetNarrowing
) {
  return facetConditionNode.define(
    mapId,
    ({ map, nodes, cond, logic }) => {
      const local = cond.local()
      const owner =
        ownerScope === 'PARENT' ? cond.parent<FacetExistMin>() : cond.ancestor<FacetExistMin>(3)
      const isExists = local.field(['kind']).eq('EXISTS')
      const isPredicate = local.field(['kind']).eq('PREDICATE')
      const conditionKindIsValid = logic.not(logic.and([isExists, isPredicate]))
      const ownerSupportsRelations = logic.or([
        ...RELATION_SUBJECTS.map((subject) => owner.field(['subject']).eq(subject)),
        ...RELATIONAL_TARGET_CODES.map((relationCode) =>
          owner.field(['relationCode']).eq(relationCode)
        )
      ])
      // A narrowed facet checks properties only; a condition sits four levels under its holder.
      const offersRelations = narrowing
        ? logic.and([ownerSupportsRelations, logic.not(facetNarrowingHolds(cond, 4, narrowing))])
        : ownerSupportsRelations
      const predicateUsesSelection = logic.or(
        SELECTABLE_PREDICATE_CODES.map((code) => local.field(['predicateCode']).eq(code))
      )

      map
        .set(
          'kind',
          nodes.selectSingle(
            ['kind'],
            'Condition Type',
            {
              kind: 'INLINE_GROUPS',
              optionGroups: [
                {
                  showIf: conditionKindIsValid,
                  options: [FACET_PREDICATE_CONDITION_OPTION]
                },
                {
                  showIf: offersRelations,
                  options: [FACET_EXISTS_CONDITION_OPTION]
                }
              ]
            },
            { order: 1, requiredIf: true, authoring: { quiet: true } }
          )
        )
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
              hiddenBehavior: 'CLEAR',
              requiredIf: true,
              authoring: { quiet: true },
              showIf: logic.or([isExists, logic.and([isPredicate, predicateUsesSelection])])
            }
          )
        )
        .merge(toConditionBranchNodes(existsMap, 'exists', isExists, logic.and))
        .merge(toConditionBranchNodes(predicateMap, 'predicate', isPredicate, logic.and))
    },
    {
      collection: {
        rowSummary: 'facet-condition'
      },
      // "Barbarian level 1 to 8", "Strength 13 or higher", "Enemy Near Target within 5 ft".
      summaryPattern: [
        '{classIds} level {min..max}',
        '{abilities} {min..max}',
        '{predicateCode} {min..max}',
        '{predicateCode} within {feet} ft',
        '{predicateCode} {minFeet} ft or more',
        '{predicateCode} up to {maxFeet} ft',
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

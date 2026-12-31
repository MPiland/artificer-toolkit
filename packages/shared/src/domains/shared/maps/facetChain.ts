import { buildNodeMap, type NodeEntry, type NodeMap } from '#utils'
import type {
  FacetAuthored,
  FacetConditionAuthored,
  FacetContextAuthored,
  FacetGroupAuthored,
  ScopedFacetAuthored
} from '#authored'
import { NODE_SUBJECT_OPTIONS } from '#core'
import {
  LOGIC_CONDITION_AUTHORING,
  LOGIC_CONTEXT_AUTHORING,
  LOGIC_OPTION_AUTHORING
} from './facetLogicAuthoring.js'
import { facetNarrowingHolds, type FacetNarrowing } from './facetNarrowing.js'

const facet = buildNodeMap<FacetAuthored>()
const facetGroup = buildNodeMap<FacetGroupAuthored>()
const facetContext = buildNodeMap<FacetContextAuthored>()

/**
 * A facet's context: its subject, its selection fields and its conditions. A holder that narrows its
 * facet is offered only the narrowing's subject while it holds, three levels above a context.
 */
export function createFacetContextNodeMap(
  mapId: string,
  scopedMap: NodeMap<ScopedFacetAuthored>,
  conditionMap: NodeMap<FacetConditionAuthored>,
  narrowing?: FacetNarrowing
): NodeMap<FacetContextAuthored> {
  return facetContext.define(
    mapId,
    ({ map, nodes, cond, logic }) => {
      const selectionNodes = Object.fromEntries(
        Object.entries(scopedMap.nodes)
          .filter(([nodeId]) => nodeId !== 'groups' && !(narrowing && nodeId === 'subject'))
          .map(([nodeId, node]) => [
            nodeId,
            nodeId === 'subject' ? node : { ...node, hiddenBehavior: 'CLEAR' }
          ])
      ) as Record<string, NodeEntry<FacetContextAuthored>>

      map.merge(selectionNodes).set(
        'conditions',
        nodes.groupArray(['conditions'], 'Conditions', () => conditionMap, {
          presentation: 'inline',
          order: 100,
          ...LOGIC_CONDITION_AUTHORING
        })
      )
      if (!narrowing) return
      const narrowed = facetNarrowingHolds(cond, 3, narrowing)
      map.set(
        'subject',
        nodes.selectSingle(
          ['subject'],
          'Subject',
          {
            kind: 'INLINE_GROUPS',
            optionGroups: [
              { showIf: logic.not(narrowed), options: NODE_SUBJECT_OPTIONS },
              {
                showIf: narrowed,
                options: NODE_SUBJECT_OPTIONS.filter((option) => option.code === narrowing.subject)
              }
            ]
          },
          { order: 1, requiredIf: true }
        )
      )
    },
    { collection: { rowSummary: 'facet-context' } }
  )
}

/** A facet's option: the contexts that must all hold. */
export function createFacetGroupNodeMap(
  mapId: string,
  contextMap: NodeMap<FacetContextAuthored>
): NodeMap<FacetGroupAuthored> {
  return facetGroup.define(mapId, ({ map, nodes }) => {
    map.set(
      'contexts',
      nodes.groupArray(['contexts'], 'Subject', () => contextMap, {
        presentation: 'inline',
        ...LOGIC_CONTEXT_AUTHORING
      })
    )
  })
}

/** A facet: the options of which one must hold. */
export function createFacetNodeMap(
  mapId: string,
  groupMap: NodeMap<FacetGroupAuthored>
): NodeMap<FacetAuthored> {
  return facet.define(mapId, ({ map, nodes }) => {
    map.set(
      'groups',
      nodes.groupArray(['groups'], 'Groups', () => groupMap, {
        presentation: 'inline',
        ...LOGIC_OPTION_AUTHORING
      })
    )
  })
}

import type { ConvexReactClient } from 'convex/react'
import type { QueryClient } from '@tanstack/react-query'
import { api as convexApi } from '@artificer-toolkit/apis/convex/api'
import {
  nodeRuntimeNormalizeValuesRequestDtoSchema,
  nodeRuntimeNormalizeValuesResponseDtoSchema,
  type NodeRuntimeResolveResponseDto
} from '@artificer-toolkit/schema/api/nodeRuntime'
import { fetchNodeRuntimeResolve } from '#app/data/nodeRuntime/queries'
import { getResolvedAuthoringScope } from '../authoring-schema/resolvedAuthoringScope'
import {
  createDefaultAuthoringArrayItem,
  createDefaultAuthoringObjectItem
} from '../rendering/authoringNodeDefaults'
import {
  getAuthoringFieldValue,
  setAuthoringFieldValue,
  toAuthoringFieldName
} from '../utils/pathUtils'
import { isRecord } from '../utils/valueGuards'
import {
  getScopeNodes,
  isBlockList,
  isMergedPart,
  isNodePart,
  type CanvasSlot
} from './authoringCanvasModel'

type CreateCanvasPartOptions = {
  convex: Pick<ConvexReactClient, 'query'>
  queryClient: QueryClient
  /** The chosen option of the part's kind field, when it has one. */
  kind?: string
  rowCount: number
  slot: CanvasSlot
  systemId: string
}

export function createDefaultCanvasPart({ group }: CanvasSlot, rowCount: number) {
  return group.groupKind === 'ARRAY'
    ? createDefaultAuthoringArrayItem(group, rowCount)
    : createDefaultAuthoringObjectItem(group)
}

/** Builds a new part of the chosen kind, holding only what the node map allows for that kind. */
export async function createCanvasPart({
  convex,
  kind,
  queryClient,
  rowCount,
  slot,
  systemId
}: CreateCanvasPartOptions): Promise<Record<string, unknown>> {
  const { context, group } = slot
  const defaults = createDefaultCanvasPart(slot, rowCount)
  const kindPath = group.authoring.part?.kindPath
  const kindFieldName = kindPath && toAuthoringFieldName(undefined, kindPath)
  const changesKind =
    kindFieldName !== undefined &&
    kind !== undefined &&
    getAuthoringFieldValue(defaults, kindFieldName) !== kind
  const request = {
    mapId: group.childMapId,
    systemId,
    parentValues: context.parentValues,
    ancestors: context.ancestors ? [...context.ancestors] : undefined
  }

  const normalization = nodeRuntimeNormalizeValuesResponseDtoSchema.parse(
    await convex.query(
      convexApi.authoring.nodeRuntime.normalizeValues,
      nodeRuntimeNormalizeValuesRequestDtoSchema.parse(
        JSON.parse(
          JSON.stringify({
            ...request,
            values: changesKind ? setAuthoringFieldValue(defaults, kindFieldName, kind) : defaults
          })
        )
      )
    )
  )
  const { values } = normalization
  if (!isRecord(values)) throw new Error('The new part has no values.')
  const model = await fetchNodeRuntimeResolve(queryClient, { ...request, values })

  return completeMergedParts({ dropsChildParts: changesKind, mapId: model.mapId, model, values })
}

/**
 * Fills in the maps that read as the node's own fields, so they are there to be edited. Child
 * parts of a default record were chosen for its default kind, so another kind starts without them.
 */
function completeMergedParts({
  dropsChildParts,
  fieldPathPrefix,
  mapId,
  model,
  values
}: {
  dropsChildParts: boolean
  fieldPathPrefix?: string
  mapId: string
  model: NodeRuntimeResolveResponseDto
  values: Record<string, unknown>
}): Record<string, unknown> {
  let completed = values
  for (const node of getScopeNodes(getResolvedAuthoringScope(model, mapId, fieldPathPrefix))) {
    const fieldName = toAuthoringFieldName(fieldPathPrefix, node.path)
    if (isBlockList(node)) {
      const entries = getAuthoringFieldValue(completed, fieldName)
      for (const index of Array.isArray(entries) ? entries.keys() : []) {
        completed = completeMergedParts({
          dropsChildParts,
          fieldPathPrefix: `${fieldName}[${index}]`,
          mapId: node.childMapId,
          model,
          values: completed
        })
      }
    } else if (isMergedPart(node)) {
      completed = isRecord(getAuthoringFieldValue(completed, fieldName))
        ? completeMergedParts({
            dropsChildParts,
            fieldPathPrefix: fieldName,
            mapId: node.childMapId,
            model,
            values: completed
          })
        : setAuthoringFieldValue(completed, fieldName, createDefaultAuthoringObjectItem(node))
    } else if (dropsChildParts && isNodePart(node) && node.groupKind === 'ARRAY') {
      completed = setAuthoringFieldValue(completed, fieldName, [])
    }
  }
  return completed
}

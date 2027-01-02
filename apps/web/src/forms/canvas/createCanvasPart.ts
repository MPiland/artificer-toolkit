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
  createDefaultAuthoringObjectItem,
  createEmptyResultBlock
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
  /** A copied part to put here in place of a new one. */
  pasted?: Record<string, unknown>
  rowCount: number
  /** How the record is to be, where the author picked that instead of an effect for it. */
  shape?: Record<string, unknown>
  slot: CanvasSlot
  systemId: string
}

export function createDefaultCanvasPart({ group }: CanvasSlot, rowCount: number) {
  const item =
    group.groupKind === 'ARRAY'
      ? createDefaultAuthoringArrayItem(group, rowCount)
      : createDefaultAuthoringObjectItem(group)
  const { applies, usualValues } = group.authoring.part ?? {}
  // A record built for the effects an author picks holds them in its usual shape, in a first block.
  return applies && usualValues
    ? { ...item, ...usualValues, [applies.list]: [createEmptyResultBlock(1)] }
    : item
}

/**
 * Builds a new part of the chosen kind, or takes a pasted one, holding only what the node map allows
 * for it in the place it lands.
 */
/**
 * A part as a resolve request reads it. A default part has new ids each time it is built, and with
 * them every request for the same blank part would be a new one.
 */
export function withoutIds(value: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(value).flatMap(([key, entry]) =>
      key === 'id' ? [] : [[key, Array.isArray(entry) ? entry.map(strip) : strip(entry)]]
    )
  )
}

const strip = (entry: unknown) => (isRecord(entry) ? withoutIds(entry) : entry)

export async function createCanvasPart({
  convex,
  kind,
  pasted,
  queryClient,
  rowCount,
  shape,
  slot,
  systemId
}: CreateCanvasPartOptions): Promise<Record<string, unknown>> {
  const { context, group } = slot
  const usual = createDefaultCanvasPart(slot, rowCount)
  // Another shape holds its own list, so it starts without the usual one's first block.
  const defaults =
    pasted ??
    (shape && group.authoring.part?.applies
      ? { ...usual, [group.authoring.part.applies.list]: [], ...shape }
      : usual)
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
  // A pasted part is whole already.
  if (pasted) return values
  const model = await fetchNodeRuntimeResolve(queryClient, { ...request, values })

  return completeMergedParts({ dropsChildParts: changesKind, mapId: model.mapId, model, values })
}

/**
 * Fills in the maps that read as the node's own fields, so they are there to be edited. Child
 * parts of a default record were chosen for its default kind, so another kind starts without them.
 * A row's records are made by adding to the row, so a new part starts with none of them.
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
    } else if (
      isNodePart(node) &&
      node.groupKind === 'ARRAY' &&
      (dropsChildParts || node.authoring.part.display === 'row')
    ) {
      completed = setAuthoringFieldValue(completed, fieldName, [])
    }
  }
  return completed
}

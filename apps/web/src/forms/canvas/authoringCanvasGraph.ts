import type {
  NodeRuntimeArrayGroupNodeDto,
  NodeRuntimeNodeDto,
  NodeRuntimeObjectGroupNodeDto,
  NodeRuntimeResolveResponseDto
} from '@artificer-toolkit/schema/api/nodeRuntime'
import { getResolvedAuthoringScope } from '../authoring-schema/resolvedAuthoringScope'
import {
  createDefaultAuthoringArrayItem,
  createDefaultAuthoringObjectItem
} from '../rendering/authoringNodeDefaults'
import {
  canRemoveObjectGroup,
  getCollectionPresentation,
  getCollectionRowLabel,
  getObjectGroupPresentation
} from '../rendering/collectionPresentation'
import { isRenderableNode } from '../rendering/FormRenderer.utils'
import { getAuthoringFieldValue, toAuthoringFieldName } from '../utils/pathUtils'
import { isRecord } from '../utils/valueGuards'

export const CANVAS_NODE_WIDTH = 216
export const CANVAS_NODE_HEIGHT = 60
const COLUMN_GAP = 56
const ROW_GAP = 16

type CanvasGroup = NodeRuntimeArrayGroupNodeDto | NodeRuntimeObjectGroupNodeDto

/** A group the node map lets the author add to one canvas node right now. */
export type CanvasSlot = {
  /** The palette identity: the same kind of part wherever the node map offers it. */
  key: string
  label: string
  fieldName: string
  group: CanvasGroup
}

export type CanvasNode = {
  /** The form field path of the value this node edits; empty for the root. */
  id: string
  parentId?: string
  title: string
  kindLabel: string
  mapId: string
  /** Undefined until the node map resolves a value that was just added. */
  scope?: NodeRuntimeResolveResponseDto
  slots: readonly CanvasSlot[]
  /** Present when the Advanced form would also let the author remove this value. */
  removal?: { fieldName: string; rowIndex?: number }
  position: { x: number; y: number }
}

export type CanvasPaletteEntry = {
  key: string
  label: string
  targetIds: readonly string[]
}

// Method signatures on purpose: TanStack types an open record's array field names as `never`,
// which only a bivariant parameter accepts.
export type CanvasForm = {
  state: { values: Record<string, unknown> }
  pushFieldValue(field: string, value: unknown): void
  removeFieldValue(field: string, index: number): unknown
  setFieldValue(field: string, value: unknown): void
}

/** Table collections are rows of one node's data, so they stay with that node's fields. */
export function isCanvasGroup(node: NodeRuntimeNodeDto): node is CanvasGroup {
  if (node.kind !== 'GROUP' || !isRenderableNode(node)) return false
  return node.groupKind !== 'ARRAY' || node.presentation !== 'table'
}

/** Projects the resolved node map and the form's current values into a left-to-right tree. */
export function buildAuthoringCanvasGraph({
  model,
  rootKindLabel,
  values
}: {
  model: NodeRuntimeResolveResponseDto
  rootKindLabel: string
  values: Record<string, unknown>
}): CanvasNode[] {
  const nodes: CanvasNode[] = []
  let leafCount = 0

  const visit = (
    entry: Pick<CanvasNode, 'id' | 'parentId' | 'title' | 'kindLabel' | 'mapId' | 'removal'>,
    depth: number
  ): number => {
    const scope = getResolvedAuthoringScope(model, entry.mapId, entry.id || undefined)
    const slots: CanvasSlot[] = []
    const canvasNode: CanvasNode = { ...entry, scope, slots, position: { x: 0, y: 0 } }
    nodes.push(canvasNode)
    const childRows: number[] = []
    const visitChild = (child: Parameters<typeof visit>[0]) =>
      childRows.push(visit(child, depth + 1))

    for (const group of scope?.steps.flatMap((step) =>
      step.sections.flatMap((section) => section.nodes.filter(isCanvasGroup))
    ) ?? []) {
      const fieldName = toAuthoringFieldName(entry.id || undefined, group.path)
      const value = getAuthoringFieldValue(values, fieldName)

      if (group.groupKind === 'ARRAY') {
        const { addAction, itemLabel, removeAction } = getCollectionPresentation(group)
        if (addAction) {
          slots.push({
            key: `${group.childMapId}:${group.id}`,
            label: itemLabel,
            fieldName,
            group
          })
        }
        const rows = Array.isArray(value) ? value : []
        rows.forEach((row, rowIndex) => {
          const id = `${fieldName}[${rowIndex}]`
          visitChild({
            id,
            parentId: entry.id,
            mapId: group.childMapId,
            kindLabel: itemLabel,
            title: getCollectionRowLabel(
              group,
              row,
              rowIndex,
              getResolvedAuthoringScope(model, group.childMapId, id)
            ),
            removal: removeAction ? { fieldName, rowIndex } : undefined
          })
        })
      } else if (isRecord(value)) {
        visitChild({
          id: fieldName,
          parentId: entry.id,
          mapId: group.childMapId,
          kindLabel: group.label,
          title: group.label,
          removal: canRemoveObjectGroup(group, entry.id || undefined) ? { fieldName } : undefined
        })
      } else if (getObjectGroupPresentation(group).addAction) {
        slots.push({
          key: `${group.childMapId}:${group.id}`,
          label: group.label,
          fieldName,
          group
        })
      }
    }

    const row = childRows.length
      ? (childRows[0]! + childRows[childRows.length - 1]!) / 2
      : leafCount++
    canvasNode.position = {
      x: depth * (CANVAS_NODE_WIDTH + COLUMN_GAP),
      y: row * (CANVAS_NODE_HEIGHT + ROW_GAP)
    }
    return row
  }

  const label = values.label
  visit(
    {
      id: '',
      mapId: model.mapId,
      kindLabel: rootKindLabel,
      title: typeof label === 'string' && label.trim() ? label : rootKindLabel
    },
    0
  )

  return nodes
}

/** The parts that can be added under `selectedId`, or anywhere when nothing is selected. */
export function getCanvasPalette(
  nodes: readonly CanvasNode[],
  selectedId: string | undefined
): CanvasPaletteEntry[] {
  const offered = nodes.find((node) => node.id === selectedId)?.slots
  const keys = new Map(
    (offered ?? nodes.flatMap((node) => node.slots)).map((slot) => [slot.key, slot.label])
  )

  return [...keys].map(([key, label]) => ({
    key,
    label,
    targetIds: nodes.filter((node) => canAttach(node, key)).map((node) => node.id)
  }))
}

export function canAttach(node: CanvasNode, key: string) {
  return node.slots.some((slot) => slot.key === key)
}

/** Adds the part to the form as the Advanced form would, returning its id, or refuses. */
export function attachCanvasPart(
  form: CanvasForm,
  node: CanvasNode,
  key: string
): string | undefined {
  const slot = node.slots.find((candidate) => candidate.key === key)
  if (!slot) return undefined

  const { fieldName, group } = slot
  if (group.groupKind === 'OBJECT') {
    form.setFieldValue(fieldName, createDefaultAuthoringObjectItem(group))
    return fieldName
  }

  const rows = getAuthoringFieldValue(form.state.values, fieldName)
  const rowIndex = Array.isArray(rows) ? rows.length : 0
  form.pushFieldValue(fieldName, createDefaultAuthoringArrayItem(group, rowIndex))
  return `${fieldName}[${rowIndex}]`
}

export function removeCanvasPart(form: CanvasForm, node: CanvasNode) {
  if (!node.removal) return

  const { fieldName, rowIndex } = node.removal
  if (rowIndex === undefined) form.setFieldValue(fieldName, undefined)
  else form.removeFieldValue(fieldName, rowIndex)
}

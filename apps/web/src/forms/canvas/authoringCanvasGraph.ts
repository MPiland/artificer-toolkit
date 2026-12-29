import type {
  NodeRuntimeArrayGroupNodeDto,
  NodeRuntimeNodeDto,
  NodeRuntimeObjectGroupNodeDto,
  NodeRuntimeResolveResponseDto
} from '@artificer-toolkit/schema/api/nodeRuntime'
import { getResolvedAuthoringScope } from '../authoring-schema/resolvedAuthoringScope'
import {
  canRemoveObjectGroup,
  getCollectionPresentation,
  getCollectionRowLabel,
  getObjectGroupPresentation
} from '../rendering/collectionPresentation'
import { isRenderableNode, toEditorValues } from '../rendering/FormRenderer.utils'
import { getAuthoringFieldValue, toAuthoringFieldName } from '../utils/pathUtils'
import { isRecord } from '../utils/valueGuards'

/** Not an empty path: React Flow treats an empty node id as a missing one. */
export const CANVAS_ROOT_ID = 'root'

type CanvasGroup = NodeRuntimeArrayGroupNodeDto | NodeRuntimeObjectGroupNodeDto

/** A group whose definition says how it is drawn; every other group is a field. */
type CanvasPart<TGroup extends CanvasGroup, TDisplay extends AuthoringPartDisplay> = TGroup & {
  authoring: { part: { display: TDisplay } }
}
type AuthoringPartDisplay = NonNullable<CanvasGroup['authoring']['part']>['display']

/** What a node map's conditions may read from the records above the one being resolved. */
export type CanvasContext = {
  parentValues?: Record<string, unknown>
  ancestors?: readonly Record<string, unknown>[]
}

/** A group the node map lets the author add under one canvas node right now. */
export type CanvasSlot = {
  fieldName: string
  label: string
  group: CanvasGroup
  /** The node map that holds the group. */
  ownerMapId: string
  context: CanvasContext
}

export type CanvasField = {
  fieldName: string
  node: NodeRuntimeNodeDto
  value: unknown
  hasContent: boolean
  /** Bookkeeping the author rarely reads: behind "More fields" even while it has a value. */
  isQuiet: boolean
  /** A select whose choice opens settings of its own, shown as a line with its own list. */
  opensDetail: boolean
}

/** One resolved map whose fields a node shows: its own, then each map merged into it. */
export type CanvasBlock = {
  fieldPathPrefix?: string
  scope: NodeRuntimeResolveResponseDto
  context: CanvasContext
  fields: readonly CanvasField[]
  /** Present on a merged map the author may take away again. */
  removal?: { fieldName: string; label: string }
}

export type CanvasNode = {
  /** The form field path of the value this node edits, or `CANVAS_ROOT_ID`. */
  id: string
  parentId?: string
  depth: number
  title: string
  /** Settings that describe the parent, not something that happens after it. */
  isDetail?: boolean
  /** The value of the part's kind field, such as a trigger or an outcome code. */
  kind?: string
  /** The node map no longer offers this kind here; it is kept until the author changes it. */
  kindUnlisted: boolean
  /** Empty until the node map resolves a value that was just added. */
  blocks: readonly CanvasBlock[]
  slots: readonly CanvasSlot[]
  /** Present when the Advanced form would also let the author remove this value. */
  removal?: { fieldName: string; rowIndex?: number; alsoClears?: readonly string[] }
}

// Method signatures on purpose: TanStack types an open record's array field names as `never`,
// which only a bivariant parameter accepts.
export type CanvasForm = {
  state: { values: Record<string, unknown> }
  pushFieldValue(field: string, value: unknown): void
  removeFieldValue(field: string, index: number): unknown
  setFieldValue(field: string, value: unknown): void
  validateField(field: string, cause: 'blur'): unknown
}

/** The visible, author-editable nodes of a resolved map, in reading order. */
export function getScopeNodes(scope: NodeRuntimeResolveResponseDto | undefined) {
  return (
    scope?.steps.flatMap((step) =>
      step.sections.flatMap((section) => section.nodes.filter(isRenderableNode))
    ) ?? []
  )
}

/** Finds a node by its path from a resolved map's root, through any object groups on the way. */
export function findScopeNode(
  model: NodeRuntimeResolveResponseDto,
  path: readonly string[],
  scope = model,
  fieldPathPrefix?: string
): NodeRuntimeNodeDto | undefined {
  for (const node of getScopeNodes(scope)) {
    if (node.path.some((segment, index) => segment !== path[index])) continue
    if (node.path.length === path.length) return node
    if (node.kind !== 'GROUP' || node.groupKind !== 'OBJECT') continue

    const fieldName = toAuthoringFieldName(fieldPathPrefix, node.path)
    const child = getResolvedAuthoringScope(model, node.childMapId, fieldName)
    if (child) return findScopeNode(model, path.slice(node.path.length), child, fieldName)
  }
  return undefined
}

export function isMergedPart(
  node: NodeRuntimeNodeDto
): node is CanvasPart<NodeRuntimeObjectGroupNodeDto, 'merged'> {
  return (
    node.kind === 'GROUP' &&
    node.groupKind === 'OBJECT' &&
    node.authoring.part?.display === 'merged'
  )
}

export function isNodePart(node: NodeRuntimeNodeDto): node is CanvasPart<CanvasGroup, 'node'> {
  return node.kind === 'GROUP' && node.authoring.part?.display === 'node'
}

/**
 * Projects the resolved node map and the form's current values into a tree. Each part definition
 * says whether it is a node, merged into the node that holds it, or (the default) a field.
 */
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

  const visit = (
    entry: Pick<CanvasNode, 'id' | 'parentId' | 'depth' | 'title' | 'removal'> & {
      mapId: string
      group?: CanvasGroup
      context: CanvasContext
    }
  ) => {
    const { context, group, mapId, ...identity } = entry
    const part = group?.authoring.part
    const fieldPathPrefix = entry.id === CANVAS_ROOT_ID ? '' : entry.id
    const kindFieldName = part?.kindPath && toAuthoringFieldName(fieldPathPrefix, part.kindPath)
    const kind = kindFieldName ? getAuthoringFieldValue(values, kindFieldName) : undefined
    const blocks: CanvasBlock[] = []
    const slots: CanvasSlot[] = []
    let kindUnlisted = false
    const details: CanvasNode[] = []
    const children: Parameters<typeof visit>[0][] = []

    const readBlock = (
      prefix: string,
      blockMapId: string,
      blockContext: CanvasContext,
      blockPart: typeof part,
      removal?: CanvasBlock['removal']
    ) => {
      const scope = getResolvedAuthoringScope(model, blockMapId, prefix || undefined)
      if (!scope) return

      const fields: CanvasField[] = []
      blocks.push({
        fieldPathPrefix: prefix || undefined,
        scope,
        context: blockContext,
        fields,
        removal
      })
      const blockValues = toEditorValues(getAuthoringFieldValue(values, prefix))
      const childContext: CanvasContext = {
        parentValues: blockValues,
        ancestors: [blockValues, ...(blockContext.ancestors ?? [])]
      }

      for (const node of getScopeNodes(scope)) {
        const fieldName = toAuthoringFieldName(prefix, node.path)
        const value = getAuthoringFieldValue(values, fieldName)

        if (isNodePart(node)) {
          if (node.groupKind === 'ARRAY') {
            const { addAction, itemLabel, removeAction } = getCollectionPresentation(node)
            if (addAction) {
              slots.push({
                fieldName,
                label: itemLabel,
                group: node,
                ownerMapId: blockMapId,
                context: childContext
              })
            }
            const rows = Array.isArray(value) ? value : []
            rows.forEach((row, rowIndex) => {
              const id = `${fieldName}[${rowIndex}]`
              children.push({
                id,
                parentId: entry.id,
                depth: entry.depth + 1,
                mapId: node.childMapId,
                group: node,
                context: childContext,
                title: getCollectionRowLabel(
                  node,
                  row,
                  rowIndex,
                  getResolvedAuthoringScope(model, node.childMapId, id)
                ),
                removal: removeAction ? { fieldName, rowIndex } : undefined
              })
            })
          } else if (isRecord(value)) {
            children.push({
              id: fieldName,
              parentId: entry.id,
              depth: entry.depth + 1,
              mapId: node.childMapId,
              group: node,
              context: childContext,
              title: node.label,
              removal: canRemoveObjectGroup(node, prefix || undefined) ? { fieldName } : undefined
            })
          } else if (getObjectGroupPresentation(node).addAction) {
            slots.push({
              fieldName,
              label: node.label,
              group: node,
              ownerMapId: blockMapId,
              context: childContext
            })
          }
        } else if (isMergedPart(node) && isRecord(value)) {
          readBlock(
            fieldName,
            node.childMapId,
            childContext,
            node.authoring.part,
            canRemoveObjectGroup(node, prefix || undefined)
              ? { fieldName, label: node.label }
              : undefined
          )
        } else {
          const isKind = fieldName === kindFieldName
          if (isKind && 'options' in node) {
            kindUnlisted = node.options.some((option) => option.disabled && option.value === value)
          }
          fields.push({
            fieldName,
            node,
            value,
            hasContent: hasContent(value),
            isQuiet: isKind
              ? !part?.showsKind && !kindUnlisted
              : Boolean(blockPart?.quietFields?.includes(node.path.join('.'))),
            opensDetail: false
          })
        }
      }

      for (const [selectPath, heldPaths] of Object.entries(blockPart?.details ?? {})) {
        const select = fields.find((field) => field.node.path.join('.') === selectPath)
        if (!select || !('options' in select.node)) continue
        select.opensDetail = true
        const held = fields.filter((field) => heldPaths.includes(field.node.path.join('.')))
        if (!held.length || !select.hasContent) continue

        for (const field of held) fields.splice(fields.indexOf(field), 1)
        const choice = select.node.options.find((option) => option.value === select.value)
        details.push({
          id: select.fieldName,
          parentId: entry.id,
          depth: entry.depth,
          title: `${select.node.label}: ${choice?.label ?? String(select.value)}`,
          isDetail: true,
          kindUnlisted: false,
          blocks: [
            { fieldPathPrefix: prefix || undefined, scope, context: blockContext, fields: held }
          ],
          slots: [],
          removal: { fieldName: select.fieldName, alsoClears: held.map((field) => field.fieldName) }
        })
      }
    }

    readBlock(fieldPathPrefix, mapId, context, part)
    nodes.push({
      ...identity,
      kind: typeof kind === 'string' ? kind : undefined,
      kindUnlisted,
      blocks,
      slots
    })
    nodes.push(...details)
    children.forEach(visit)
  }

  const label = values.label
  visit({
    id: CANVAS_ROOT_ID,
    depth: 0,
    mapId: model.mapId,
    context: {},
    title: typeof label === 'string' && label.trim() ? label : rootKindLabel
  })

  return nodes
}

/** Which node holds a form field, and which of that node's fields or slots leads to it. */
export function locateCanvasField(nodes: readonly CanvasNode[], fieldName: string) {
  for (const node of nodes) {
    const slot = node.slots.find((candidate) => candidate.fieldName === fieldName)
    if (slot) return { node, slot }
    const field = node.blocks
      .flatMap((block) => block.fields)
      .find((candidate) => isSameOrInside(fieldName, candidate.fieldName))
    if (field) return { node, field }
  }
  return undefined
}

export function isSameOrInside(fieldName: string, container: string) {
  return (
    fieldName === container ||
    fieldName.startsWith(`${container}.`) ||
    fieldName.startsWith(`${container}[`)
  )
}

/** Adds an already built part to the form, returning the id of its node. */
export function attachCanvasPart(form: CanvasForm, slot: CanvasSlot, part: unknown): string {
  const { fieldName, group } = slot
  if (group.groupKind === 'OBJECT') {
    form.setFieldValue(fieldName, part)
    return fieldName
  }

  const rows = getAuthoringFieldValue(form.state.values, fieldName)
  if (!Array.isArray(rows)) {
    form.setFieldValue(fieldName, [part])
    return `${fieldName}[0]`
  }
  form.pushFieldValue(fieldName, part)
  return `${fieldName}[${rows.length}]`
}

export function removeCanvasPart(form: CanvasForm, removal: NonNullable<CanvasNode['removal']>) {
  const { alsoClears = [], fieldName, rowIndex } = removal
  for (const name of alsoClears) form.setFieldValue(name, undefined)
  if (rowIndex === undefined) form.setFieldValue(fieldName, undefined)
  else form.removeFieldValue(fieldName, rowIndex)
}

/** An unset toggle reads as "not used", so it does not take room on the node. */
function hasContent(value: unknown): boolean {
  if (value === undefined || value === null || value === false) return false
  if (typeof value === 'string') return value.trim().length > 0
  if (Array.isArray(value)) return value.length > 0
  if (isRecord(value)) return Object.values(value).some(hasContent)
  return true
}

/** How a node's way in is marked when a part it requires has not been added. */
export function markSlots(
  missing: readonly { fieldName: string }[],
  slots: readonly CanvasSlot[],
  failedNames: ReadonlySet<string>
): 'failed' | 'to-fill' | undefined {
  const names = missing
    .map((entry) => entry.fieldName)
    .filter((name) => slots.some((slot) => slot.fieldName === name))
  if (!names.length) return undefined
  return names.some((name) => failedNames.has(name)) ? 'failed' : 'to-fill'
}

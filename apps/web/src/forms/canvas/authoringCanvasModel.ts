import { repeatedFixedPaths } from '@artificer-toolkit/shared/compilers'
import { AUTHORED_LIMITS } from '@artificer-toolkit/shared/utils/authoringLimits'
import type {
  NodeRuntimeArrayGroupNodeDto,
  NodeRuntimeNodeDto,
  NodeRuntimeObjectGroupNodeDto,
  NodeRuntimeResolveResponseDto
} from '@artificer-toolkit/schema/api/nodeRuntime'
import { getResolvedAuthoringScope } from '../authoring-schema/resolvedAuthoringScope'
import { isRenderableNode } from '../rendering/FormRenderer.utils'
import {
  getAuthoringFieldValue,
  setAuthoringFieldValue,
  toAuthoringFieldName
} from '../utils/pathUtils'
import { isRecord } from '../utils/valueGuards'
import { restateRowOrder } from '../rendering/collectionOrdering'

type CanvasGroup = NodeRuntimeArrayGroupNodeDto | NodeRuntimeObjectGroupNodeDto
type PartMeta = NonNullable<CanvasGroup['authoring']['part']>

/** A group whose definition says how it is drawn; every other group is a field. */
type CanvasPart<TGroup extends CanvasGroup, TDisplay extends PartMeta['display']> = TGroup & {
  authoring: { part: { display: TDisplay } }
}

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
  /** Where the list's rows keep their position. */
  orderPath?: readonly [string]
  /** The node map that holds the group. */
  ownerMapId: string
  context: CanvasContext
  /** For a list of results: the holder's kind, which decides what results there can be. */
  holderKind?: Record<string, unknown>
  /** Set on the list whose length decides another field's only choice. */
  soleChoice?: { fieldName: string; value: string }
}

export type CanvasField = {
  fieldName: string
  node: NodeRuntimeNodeDto
  value: unknown
  hasContent: boolean
  /** Bookkeeping the author rarely reads: in its section's group even though it has a value. */
  isQuiet: boolean
  /** A select whose choice opens settings of its own, drawn as a row with its own connector. */
  opensDetail: boolean
}

/** One resolved map's fields, as far as one node shows them. */
export type CanvasBlock = {
  fieldPathPrefix?: string
  scope: NodeRuntimeResolveResponseDto
  context: CanvasContext
  /** What the form holds for this map, which the groups among its fields are resolved against. */
  values: Record<string, unknown>
  fields: readonly CanvasField[]
  /** Present on a merged map the author may take away again. */
  removal?: { fieldName: string; label: string }
  /** The group these fields belong to, when the box keeps them behind that group's row. */
  fold?: { field: CanvasField; removable: boolean }
}

/** A line on a node that other nodes connect to. */
export type CanvasRow = {
  /** Unique within its node. */
  id: string
  label: string
  /** What the row's field holds, read beside its name. */
  value?: string
  /** The help of the field the row stands for. */
  description?: string
  /** Form fields this row stands for, used to show and find what is still missing. */
  fieldNames: readonly string[]
  connected: boolean
  /** The node map no longer offers this result here; it is kept until the author changes it. */
  unlisted?: boolean
  /** A published record's entry that lost its id: it stays closed and can only be removed. */
  unidentified?: true
  /** Where the row's item sits in a list the author arranges, which dragging the row changes. */
  place?: { list: string; itemId: string; index: number; orderPath?: readonly [string] }
  /** Present while the node map lets something be added here. */
  slot?: CanvasSlot
  /** A choice that opens its own node. */
  choice?: CanvasField
  /** The word between this entry and the one before it in their list: "or" or "and". */
  join?: string
  /** Set on the + that is its list's own last row, under the entries it adds to. */
  plain?: true
  /**
   * Present on a row that shows and hides the boxes it leads to. `holds` names those boxes when
   * the row is not itself the field they are read from.
   */
  toggle?: { fieldName: string; open: boolean; holds?: readonly string[] }
  /** Present on an entry's row, so it can be removed while closed. */
  removal?: CanvasRemoval
  /** Present on a row of effects: one result, such as a failed save, or a list of blocks. */
  result?: {
    /** Which result the row is, where the holder keeps its records by result. */
    code?: string
    /** Where the records of every result are kept. */
    records: CanvasSlot
    /** The list a new effect of this kind joins, or none when it needs a record of its own. */
    join: (kind: string | undefined) => CanvasSlot | undefined
    /** The list of blocks that takes another one for an effect no block accepts. */
    grow: () => CanvasSlot | undefined
    /** Other shapes the result's record can take, offered until it has one. */
    shapes?: CanvasShapes
  }
}

export type CanvasShapes = {
  path: string
  label: string
  options: readonly { value: string; label: string; description?: string }[]
}

export type CanvasRemoval = {
  fieldName: string
  rowIndex?: number
  orderPath?: readonly [string]
  alsoClears?: readonly string[]
  /** Put back after removing, where one row left has only one choice. */
  restores?: { fieldName: string; value: string }
}

export type CanvasNode = {
  /** The form field path of the value this node edits, or `CANVAS_ROOT_ID`. */
  id: string
  parentId?: string
  /** The row of the parent this node connects to. */
  parentRow?: string
  depth: number
  title: string
  /** The help of what the title names. */
  description?: string
  /** Settings that describe the parent, not something that happens after it. */
  isDetail?: boolean
  /** Only the rows of one list, so it has no fields to load. */
  isList?: boolean
  /** Settings several effects of one result share. */
  isShared?: boolean
  /** The value of the part's kind field, such as a trigger or an outcome code. */
  kind?: string
  /** The node map no longer offers this kind here; it is kept until the author changes it. */
  kindUnlisted: boolean
  /** Empty until the node map resolves a value that was just added. */
  blocks: readonly CanvasBlock[]
  rows: readonly CanvasRow[]
  /** Present when the Advanced form would also let the author remove this value. */
  removal?: CanvasRemoval
  /** Present on an entry of a list that takes more: where a copy of the entry goes. */
  entry?: { slot: CanvasSlot; index: number }
  /** Settings of this effect's record that are not its alone to change. */
  sharedRecord?: {
    recordId: string
    /** The result's list of records. */
    records: CanvasSlot
    /** Which result a new record is for, where the records are kept by result. */
    code?: string
    /** Where this effect is kept. */
    list: string
    listOrderPath?: CanvasSlot['orderPath']
    index: number
    soleChoice?: CanvasSlot['soleChoice']
    /** Settings that would also change the record's other effects if set here. */
    fields: readonly CanvasField[]
    /**
     * The result block inside the record, where the two read as one. A setting of the result moves
     * the effect to another result of the same record; a second record would repeat the first.
     */
    result?: { recordId: string; records: CanvasSlot; fieldNames: readonly string[] }
  }
}

// Method signatures on purpose: TanStack types an open record's array field names as `never`,
// which only a bivariant parameter accepts.
export type CanvasForm = {
  state: { values: Record<string, unknown> }
  pushFieldValue(field: string, value: unknown): void
  removeFieldValue(field: string, index: number): unknown
  setFieldValue(field: string, value: unknown, options?: { dontUpdateMeta: boolean }): void
  validateField(field: string, cause: 'blur'): unknown
}

type CanvasDraft = Pick<CanvasForm, 'state' | 'setFieldValue' | 'pushFieldValue'>

/** Takes a form's writes on a copy of its values, to work out a change before any of it is made. */
export function draftCanvasForm(values: Record<string, unknown>): CanvasDraft {
  const state = { values }
  const write = (field: string, value: unknown) => {
    state.values = setAuthoringFieldValue(state.values, field, value)
  }
  return {
    state,
    setFieldValue: write,
    pushFieldValue: (field, value) => {
      const rows = getAuthoringFieldValue(state.values, field)
      write(field, [...(Array.isArray(rows) ? rows : []), value])
    }
  }
}

/** The visible, author-editable nodes of a resolved map, in reading order. */
export function getScopeNodes(scope: NodeRuntimeResolveResponseDto | undefined) {
  return (
    scope?.steps.flatMap((step) =>
      step.sections.flatMap((section) => section.nodes.filter(isRenderableNode))
    ) ?? []
  )
}

/** What a part is called by: the value chosen in the first of its map's name fields that has one. */
export function getChosenName(
  scope: NodeRuntimeResolveResponseDto | undefined,
  values: Record<string, unknown>,
  id: string,
  nameFields: readonly string[] = []
) {
  for (const node of getScopeNodes(scope)) {
    if (!nameFields.includes(node.path.join('.')) || !('options' in node)) continue
    const value = getAuthoringFieldValue(values, toAuthoringFieldName(id, node.path))
    const chosen = node.options.find((option) => option.value === value)
    if (chosen) return chosen.label
  }
  return undefined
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

/** A list whose entries only wrap what the node holds, such as the blocks of a result. */
export function isBlockList(
  node: NodeRuntimeNodeDto
): node is CanvasPart<NodeRuntimeArrayGroupNodeDto, 'merged'> {
  return (
    node.kind === 'GROUP' && node.groupKind === 'ARRAY' && node.authoring.part?.display === 'merged'
  )
}

/** A group drawn apart from the node that holds it, as nodes of its own or as rows. */
export function isNodePart(
  node: NodeRuntimeNodeDto
): node is CanvasPart<CanvasGroup, 'node' | 'row'> {
  const display = node.kind === 'GROUP' ? node.authoring.part?.display : undefined
  return display === 'node' || display === 'row'
}

// What is open is kept per node, so that any node can be closed the same way.
export const getOpenKey = (nodeId: string) => `open:${nodeId}`
export const getShutKey = (nodeId: string) => `shut:${nodeId}`

/** An unset toggle reads as "not used", so it does not take room on the node. */
export function hasContent(value: unknown): boolean {
  if (value === undefined || value === null || value === false) return false
  if (typeof value === 'string') return value.trim().length > 0
  if (Array.isArray(value)) return value.length > 0
  if (isRecord(value)) return Object.values(value).some(hasContent)
  return true
}

export function isSameOrInside(fieldName: string, container: string) {
  return (
    fieldName === container ||
    fieldName.startsWith(`${container}.`) ||
    fieldName.startsWith(`${container}[`)
  )
}

/** Which node holds a form field, and which of that node's fields or rows leads to it. */
export function locateCanvasField(nodes: readonly CanvasNode[], fieldName: string) {
  for (const node of nodes) {
    const field = node.blocks
      .flatMap((block) => block.fields)
      .find((candidate) => isSameOrInside(fieldName, candidate.fieldName))
    if (field) return { node, field }
    const row = node.rows.find((candidate) => candidate.fieldNames.includes(fieldName))
    if (row) return { node, row }
  }
  // Inside a closed entry, its row is the nearest thing on screen.
  const closed = nodes
    .flatMap((node) => node.rows.map((row) => ({ node, row })))
    .filter(({ row }) => holdsClosed(row, fieldName))
    .sort((first, second) => second.row.id.length - first.row.id.length)
  return closed[0]
}

/**
 * The box that says what publication refused about a value no single field holds, such as one
 * entry of a list. A refused field says so itself.
 */
export function locateRefusedBox(
  nodes: readonly CanvasNode[],
  fieldName: string
): CanvasNode | undefined {
  const field = locateCanvasField(nodes, fieldName)?.field
  if (field?.fieldName === fieldName && field.node.kind === 'INPUT') return undefined
  return (
    nodes
      .filter((node) => isSameOrInside(fieldName, node.id))
      .sort((first, second) => second.id.length - first.id.length)[0] ?? nodes[0]
  )
}

const holdsClosed = ({ toggle }: Pick<CanvasRow, 'toggle'>, fieldName: string) =>
  toggle?.open === false &&
  [toggle.fieldName, ...(toggle.holds ?? [])].some((held) => isSameOrInside(fieldName, held))

/** The list every result row of a node draws from, which any one result satisfies. */
export function sharedResultList(rows: readonly CanvasRow[]): string | undefined {
  return rows.find((row) => row.result?.code !== undefined)?.result?.records.fieldName
}

/**
 * The first box holding a record that repeats another of its list, which publication refuses
 * (ADR 0043), worded for a canvas where records are not numbered.
 */
export function findRepeatedRecord(nodes: readonly CanvasNode[], values: Record<string, unknown>) {
  for (const holder of nodes) {
    const list = sharedResultList(holder.rows)
    const records = list === undefined ? undefined : getAuthoringFieldValue(values, list)
    if (!Array.isArray(records)) continue
    const [group] = repeatedFixedPaths(
      records.map((record) => {
        const fields = isRecord(record) ? record : {}
        return { ...fields, id: String(fields.id), selectionKind: String(fields.selectionKind) }
      })
    )
    if (!group) continue
    const [first, repeat] = group.map((index) =>
      nodes.find((node) => isSameOrInside(node.id, `${list}[${index}]`))
    )
    if (!first || !repeat) continue
    // Shared settings can stand between the box and the row that adds to its case.
    let top: CanvasNode | undefined = repeat
    while (top && top.parentId !== holder.id) top = nodes.find((node) => node.id === top!.parentId)
    const row = holder.rows.find((candidate) => candidate.id === top?.parentRow)
    if (!row) continue
    const other = first.title === repeat.title ? `the other ${first.title} box` : first.title
    return {
      nodeId: repeat.id,
      message: `This happens at the same time as ${other}, with the same settings. Change its settings, or remove it and add it again from the + on ${row.label}.`
    }
  }
  return undefined
}

/** How a row is marked while what it requires has not been added. */
export function markRow(
  missing: readonly { fieldName: string }[],
  row: Pick<CanvasRow, 'fieldNames' | 'toggle'>,
  failedNames: ReadonlySet<string>
): 'failed' | 'to-fill' | undefined {
  const names = missing
    .map((entry) => entry.fieldName)
    .filter((name) => row.fieldNames.includes(name) || holdsClosed(row, name))
  if (!names.length) return undefined
  return names.some((name) => failedNames.has(name)) ? 'failed' : 'to-fill'
}

/** Why a list takes no more entries: it holds as many as publication accepts in one list. */
export function getFullListReason(values: Record<string, unknown>, fieldName: string) {
  const rows = getAuthoringFieldValue(values, fieldName)
  const most = AUTHORED_LIMITS.nestedCollectionItems
  return Array.isArray(rows) && rows.length >= most
    ? `This list holds ${most} entries, the most it can. Remove one to add another.`
    : undefined
}

/** Whether a copy of an entry may go beside it: not in a list that takes one entry for each option. */
export function takesDuplicate({ entry }: Pick<CanvasNode, 'entry'>) {
  const group = entry?.slot.group
  return group?.groupKind === 'ARRAY' && !group.authoring.collection.oneEachOf
}

/** Thrown in place of adding to a full list; its message is the reason to show the author. */
export class CanvasListFullError extends Error {}

/**
 * Adds an already built part to the form, returning the id of its node. A list takes it at
 * `index`, or at its end, and refuses it once full.
 */
export function attachCanvasPart(
  form: CanvasDraft,
  slot: CanvasSlot,
  part: unknown,
  index?: number
): string {
  const { fieldName, group, soleChoice } = slot
  if (group.groupKind === 'OBJECT') {
    form.setFieldValue(fieldName, part)
    return fieldName
  }

  const full = getFullListReason(form.state.values, fieldName)
  if (full) throw new CanvasListFullError(full)
  const rows = getAuthoringFieldValue(form.state.values, fieldName)
  const count = Array.isArray(rows) ? rows.length : 0
  if (soleChoice) {
    const chosen = getAuthoringFieldValue(form.state.values, soleChoice.fieldName)
    // The first row has one choice; a second makes it a real question. A sequence stays one.
    if (count === 0 && !hasContent(chosen)) {
      form.setFieldValue(soleChoice.fieldName, soleChoice.value)
    } else if (count === 1 && chosen === soleChoice.value) {
      form.setFieldValue(soleChoice.fieldName, undefined)
    }
  }
  const at = Math.min(index ?? count, count)
  if (!Array.isArray(rows)) form.setFieldValue(fieldName, [part])
  else if (at === count) form.pushFieldValue(fieldName, part)
  else form.setFieldValue(fieldName, [...rows.slice(0, at), part, ...rows.slice(at)])
  restateRowOrder(form, fieldName, slot.orderPath)
  return `${fieldName}[${at}]`
}

export function removeCanvasPart(form: CanvasForm, removal: CanvasRemoval) {
  const { alsoClears = [], fieldName, restores, rowIndex } = removal
  for (const name of alsoClears) form.setFieldValue(name, undefined)
  if (rowIndex === undefined) form.setFieldValue(fieldName, undefined)
  else {
    form.removeFieldValue(fieldName, rowIndex)
    restateRowOrder(form, fieldName, removal.orderPath)
  }
  if (restores) form.setFieldValue(restores.fieldName, restores.value)
}

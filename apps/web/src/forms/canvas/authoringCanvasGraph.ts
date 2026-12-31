import type { NodeRuntimeResolveResponseDto } from '@artificer-toolkit/schema/api/nodeRuntime'
import { getResolvedAuthoringScope } from '../authoring-schema/resolvedAuthoringScope'
import {
  canRemoveObjectGroup,
  getCollectionPresentation,
  getCollectionRowLabel,
  getObjectGroupPresentation
} from '../rendering/collectionPresentation'
import { isRenderableNode, toEditorValues } from '../rendering/FormRenderer.utils'
import {
  getAuthoringFieldValue,
  setAuthoringFieldValue,
  toAuthoringFieldName
} from '../utils/pathUtils'
import { isRecord } from '../utils/valueGuards'
import {
  findScopeNode,
  getOpenKey,
  getScopeNodes,
  getShutKey,
  hasContent,
  isBlockList,
  isMergedPart,
  isNodePart,
  type CanvasBlock,
  type CanvasContext,
  type CanvasField,
  type CanvasNode,
  type CanvasRemoval,
  type CanvasRow,
  type CanvasSlot
} from './authoringCanvasModel'
import { getCollectionItemIdentity, getRowOrderPath } from '../rendering/collectionOrdering'
import { listNodes } from '../rendering/shortRows'
import { isBlockingSystemField } from '../validation/authoringProgress'
import {
  acceptsEffect,
  effectKinds,
  governedEffects,
  isShownSetting
} from './authoringCanvasRecords'
import { summarizeAuthoringValue, summarizeFirstRow, summarizeRow } from './summarizeAuthoringValue'

/** The node of the list of effects inside a record, through any lists of blocks on the way. */
function findEffectList(
  model: NodeRuntimeResolveResponseDto,
  path: string,
  scope = model,
  fieldPathPrefix?: string
): CanvasGroup | undefined {
  const node = findScopeNode(model, path.split('.'), scope, fieldPathPrefix)
  if (node?.kind !== 'GROUP') return undefined
  if (!isBlockList(node)) return node
  const name = `${toAuthoringFieldName(fieldPathPrefix, node.path)}[0]`
  const block = getResolvedAuthoringScope(model, node.childMapId, name)
  return block && findEffectList(model, node.authoring.part!.applies!.list, block, name)
}

/** A node and all under it, so many columns further on. */
function deepen(entry: Pending, columns: number): Pending {
  return 'node' in entry
    ? {
        node: { ...entry.node, depth: entry.node.depth + columns },
        children: entry.children.map((child) => deepen(child, columns))
      }
    : { ...entry, depth: entry.depth + columns }
}

/** A node and all under it, hung from a given row of another node, or the row it had. */
function hangFrom(entry: Pending, at: { parentId: string; parentRow?: string; depth: number }) {
  const moved = deepen(entry, at.depth - ('node' in entry ? entry.node.depth : entry.depth))
  const place = {
    parentId: at.parentId,
    ...(at.parentRow !== undefined && { parentRow: at.parentRow })
  }
  return 'node' in moved ? { ...moved, node: { ...moved.node, ...place } } : { ...moved, ...place }
}

/** A settings node's child, one column further on. */
function moveUnder(entry: Pending, parentId: string): Pending {
  const depth = ('node' in entry ? entry.node.depth : entry.depth) + 1
  return hangFrom(entry, { parentId, parentRow: SHARED_ROW_ID, depth })
}

/** Rows read for one node and drawn on another, with what is open under them. */
function moveRows(rows: readonly DraftRow[], nodeId: string, depth: number): DraftRow[] {
  return rows.map(({ row, children }) => ({
    row,
    children: children.map((child) => hangFrom(child, { parentId: nodeId, depth: depth + 1 }))
  }))
}

/** The rows a read found beside its list of results: settings of the record that have their own. */
function settingRows({ rows }: Draft, listName: string): DraftRow[] {
  return rows.flatMap((entry) => ('row' in entry && entry.row.id !== listName ? [entry] : []))
}

/** The same node, drawn: generic, so it stays the kind of node it was. */
function exposeToAuthor<Node extends { authoring?: object }>(node: Node): Node {
  return { ...node, authoring: { ...node.authoring, exposure: 'author' } }
}

/** Not an empty path: React Flow treats an empty node id as a missing one. */
export const CANVAS_ROOT_ID = 'root'
/** The one row of a shared settings node, which its effects hang from. */
const SHARED_ROW_ID = 'covers'

type CanvasGroup = CanvasSlot['group']
type PartMeta = NonNullable<CanvasGroup['authoring']['part']>

/** A node still to be read from its map, with its place in the tree. */
type Visit = Pick<
  CanvasNode,
  | 'id'
  | 'parentId'
  | 'parentRow'
  | 'depth'
  | 'title'
  | 'description'
  | 'removal'
  | 'entry'
  | 'isDetail'
  | 'sharedRecord'
> & {
  mapId: string
  group?: CanvasGroup
  context: CanvasContext
  /** Settings of the record this node's effect belongs to that are its own. */
  recordBlocks?: readonly CanvasBlock[]
  /** The node map no longer offers the result of that record here. */
  recordUnlisted?: boolean
  /** Settings of that record that are rows. */
  recordRows?: readonly DraftRow[]
}
/** A node already built, or one still to be read. */
type Pending = Visit | { node: CanvasNode; children: readonly Pending[] }

type DraftRow = { row: CanvasRow; children: Pending[] }
/** What one read of a map found, before it is placed on a node. */
type Draft = {
  blocks: (CanvasBlock & { fields: CanvasField[] })[]
  /** A list of `merged` entries is drawn once its place in the tree is known. */
  rows: (DraftRow | { list: CanvasSlot })[]
  kindUnlisted: boolean
}

/** Where a result's effects hang: a row of a node. */
type Attachment = { nodeId: string; rowId: string; depth: number }
/** What holds a list of result blocks, whose own settings govern every block in it. */
type BlockHolder = {
  name: string
  blocks: Draft['blocks']
  rows: readonly DraftRow[]
  removal: CanvasRemoval
  /** The list the holder is one entry of, where an effect that leaves it goes. */
  records: CanvasSlot
  code: string
  unlisted: boolean
}
type Placed = {
  children: Pending[]
  fieldNames: string[]
  /** The list of effects a new one of this kind joins without a setting changing it. */
  join: (kind: string | undefined) => CanvasSlot | undefined
}

/**
 * Projects the resolved node map and the form's current values into a tree. Each part definition
 * says whether it is a node, rows on the node that holds it, merged into that node, or (the
 * default) a field. It only reads: the stored values are never regrouped.
 */
export function buildAuthoringCanvasGraph({
  editedFieldNames = new Set(),
  expanded = new Set(),
  model,
  openAll = false,
  openedRecords = new Set(),
  recordModels = new Map(),
  rootKindLabel,
  savedIds = new Set(),
  values
}: {
  /** Settings changed in this session, which stay where the author changed them. */
  editedFieldNames?: ReadonlySet<string>
  /** What the author has opened or closed. */
  expanded?: ReadonlySet<string>
  /** Reads every definition, to find what is inside a closed one. */
  openAll?: boolean
  model: NodeRuntimeResolveResponseDto
  /** Records whose shared settings the author asked to see. */
  openedRecords?: ReadonlySet<string>
  /** A resolved blank record for each list of results, giving what each result may hold. */
  recordModels?: ReadonlyMap<string, NodeRuntimeResolveResponseDto>
  rootKindLabel: string
  /** Ids already stored; an effect with another id is new, and may still change record. */
  savedIds?: ReadonlySet<string>
  values: Record<string, unknown>
}): CanvasNode[] {
  const nodes: CanvasNode[] = []
  // The only entry of a list starts open; several start closed.
  const isOpen = (id: string, isOnly: boolean) =>
    openAll || expanded.has(getOpenKey(id)) || (isOnly && !expanded.has(getShutKey(id)))

  const readPart = (
    draft: Draft,
    nodeId: string,
    depth: number,
    prefix: string,
    mapId: string,
    context: CanvasContext,
    part: PartMeta | undefined,
    kindFieldName: string | undefined,
    removal?: CanvasBlock['removal'],
    source = model
  ) => {
    const scope = getResolvedAuthoringScope(source, mapId, prefix || undefined)
    if (!scope) return

    const fields: CanvasField[] = []
    draft.blocks.push({
      fieldPathPrefix: prefix || undefined,
      scope,
      context,
      fields,
      removal
    })
    const blockValues = toEditorValues(getAuthoringFieldValue(values, prefix))
    const childContext: CanvasContext = {
      parentValues: blockValues,
      ancestors: [blockValues, ...(context.ancestors ?? [])]
    }

    for (const held of listNodes(scope)) {
      const fieldName = toAuthoringFieldName(prefix, held.path)
      const value = getAuthoringFieldValue(values, fieldName)
      const node = isBlockingSystemField(held, value) ? exposeToAuthor(held) : held
      if (!isRenderableNode(node)) continue
      // A part's usual value needs no field: another is picked from the + menu, and then it shows.
      if (value !== undefined && part?.usualValues?.[held.path.join('.')] === value) continue
      const alone = part?.soleChoice

      if (alone?.select === node.path.join('.')) {
        const rows = getAuthoringFieldValue(
          values,
          toAuthoringFieldName(prefix, alone.rows.split('.'))
        )
        // Nothing to ask while it holds the only value there is to hold.
        if (value === alone.value && (!Array.isArray(rows) || rows.length <= 1)) continue
      }

      const inPlace =
        node.kind === 'GROUP' && node.groupKind === 'OBJECT' && Boolean(node.authoring.inPlace)
      if (inPlace && node.kind === 'GROUP' && isRecord(value)) {
        // Its fields stay on this box behind one row; only the lists inside it are drawn apart.
        const held: Draft = { blocks: [], rows: [], kindUnlisted: false }
        readPart(
          held,
          nodeId,
          depth,
          fieldName,
          node.childMapId,
          childContext,
          undefined,
          undefined,
          undefined,
          source
        )
        const fold = {
          field: {
            fieldName,
            node,
            value,
            hasContent: hasContent(value),
            isQuiet: false,
            opensDetail: false
          },
          removable: canRemoveObjectGroup(node, prefix || undefined)
        }
        draft.blocks.push(...held.blocks.map((block) => ({ ...block, fold })))
        draft.rows.push(...held.rows)
      } else if (node.kind === 'GROUP' && !inPlace && (node.authoring.apart || isNodePart(node))) {
        const apart = Boolean(node.authoring.apart)
        const child = { parentId: nodeId, parentRow: fieldName, depth: depth + 1 }
        const slot: CanvasSlot = {
          fieldName,
          label: node.label,
          group: node,
          ownerMapId: mapId,
          context: childContext,
          orderPath: node.groupKind === 'ARRAY' ? getRowOrderPath(model, node) : undefined,
          soleChoice:
            alone?.rows === node.path.join('.')
              ? {
                  fieldName: toAuthoringFieldName(prefix, alone.select.split('.')),
                  value: alone.value
                }
              : undefined
        }
        if (node.authoring.part?.display === 'row' && node.groupKind === 'ARRAY') {
          const holderKind = part?.kindPath && toAuthoringFieldName(prefix, part.kindPath)
          const chosen = holderKind ? getAuthoringFieldValue(values, holderKind) : undefined
          readResults(draft, nodeId, depth, {
            ...slot,
            holderKind: part?.kindPath
              ? setAuthoringFieldValue({}, toAuthoringFieldName(undefined, part.kindPath), chosen)
              : undefined
          })
        } else if (node.groupKind === 'ARRAY' && node.authoring.headed) {
          const { addAction, itemLabel, removeAction } = getCollectionPresentation(node)
          const rows = Array.isArray(value) ? value : []
          const join = node.authoring.collection.join?.toLowerCase()
          rows.forEach((row, rowIndex) => {
            const id = `${fieldName}[${rowIndex}]`
            const held: Draft = { blocks: [], rows: [], kindUnlisted: false }
            readPart(
              held,
              nodeId,
              depth,
              id,
              node.childMapId,
              childContext,
              undefined,
              undefined,
              undefined,
              source
            )
            const title = getCollectionRowLabel(
              node,
              row,
              rowIndex,
              getResolvedAuthoringScope(model, node.childMapId, id)
            )
            const removal = removeAction
              ? { fieldName, rowIndex, orderPath: slot.orderPath }
              : undefined
            const own = held.blocks.filter((block) => block.fields.length)
            const lines: Draft['rows'] = own.length
              ? [
                  {
                    row: { id, label: title, fieldNames: [id], connected: false, blocks: own },
                    children: []
                  },
                  ...held.rows
                ]
              : held.rows
            // Entries it holds under headings of their own are named after this one too.
            const inner = lines.filter((line) => 'row' in line && line.row.heading)
            const first = lines.find((line) => 'row' in line)
            draft.rows.push(
              ...lines.map((line) => {
                if (!('row' in line) || (line !== first && !line.row.heading)) return line
                const said = line.row.heading
                const heading = {
                  label: said ? (rows.length > 1 ? `${title} · ${said.label}` : said.label) : title,
                  join: line === first ? (rowIndex > 0 ? join : undefined) : said?.join,
                  // The only entry inside goes with the one that holds it.
                  removal: said && inner.length > 1 ? said.removal : (removal ?? said?.removal)
                }
                return { ...line, row: { ...line.row, heading } }
              })
            )
          })
          if (addAction) {
            draft.rows.push({
              row: {
                id: fieldName,
                label: itemLabel.charAt(0).toUpperCase() + itemLabel.slice(1),
                description: node.description,
                fieldNames: [fieldName],
                connected: false,
                slot: { ...slot, label: itemLabel }
              },
              children: []
            })
          }
        } else if (node.groupKind === 'ARRAY') {
          const { addAction, itemLabel, removeAction } = getCollectionPresentation(node)
          const rows = Array.isArray(value) ? value : []
          if (!addAction && !rows.length) continue
          const ownNode = Boolean(node.authoring.ownNode)
          const items = rows.map((row, rowIndex) => {
            const id = `${fieldName}[${rowIndex}]`
            const restores = slot.soleChoice && rows.length === 2 ? slot.soleChoice : undefined
            return {
              ...child,
              ...(ownNode && { parentId: fieldName, depth: depth + 2 }),
              id,
              mapId: node.childMapId,
              group: node,
              context: childContext,
              title: getCollectionRowLabel(
                node,
                row,
                rowIndex,
                getResolvedAuthoringScope(model, node.childMapId, id)
              ),
              removal: removeAction
                ? { fieldName, rowIndex, restores, orderPath: slot.orderPath }
                : undefined,
              entry: addAction && removeAction ? { slot, index: rowIndex } : undefined
            }
          })
          const { ordering } = node.authoring.collection
          // A list the author arranges has a row for each item, which is what gets dragged.
          const arranged = ordering.mode === 'manual' ? ordering : undefined
          // Entries drawn apart, or arranged, have a row each.
          const entries: DraftRow[] =
            apart || arranged
              ? items.map((item, index) => {
                  const open = !apart || isOpen(item.id, rows.length === 1)
                  const said = apart
                    ? summarizeRow(node, rows[index], item.id, model, item.title, itemLabel)
                    : ''
                  // An entry with no name of its own is called by what is set in it.
                  const title = said && item.title.startsWith(itemLabel) ? said : item.title
                  return {
                    row: {
                      id: item.id,
                      label: title,
                      value: title === said ? undefined : said || undefined,
                      fieldNames: [item.id],
                      connected: open,
                      toggle: apart ? { fieldName: item.id, open } : undefined,
                      removal: apart ? item.removal : undefined,
                      place: arranged && {
                        list: fieldName,
                        itemId: getCollectionItemIdentity(rows[index], index, arranged),
                        index,
                        orderPath: arranged.orderPath
                      }
                    },
                    children: open ? [{ ...item, title, parentRow: item.id }] : []
                  }
                })
              : []
          const adding: DraftRow = {
            row: {
              id: fieldName,
              label: itemLabel.charAt(0).toUpperCase() + itemLabel.slice(1),
              description: node.description,
              fieldNames: [fieldName],
              connected: !entries.length && rows.length > 0,
              slot: addAction ? { ...slot, label: itemLabel } : undefined
            },
            children: apart || arranged ? [] : items
          }
          const listed = addAction || !entries.length ? [...entries, adding] : entries
          if (!ownNode) draft.rows.push(...listed)
          // Until it holds something, the list's own row adds to it.
          else if (!rows.length) {
            draft.rows.push({ ...adding, row: { ...adding.row, label: node.label } })
          } else {
            draft.rows.push({
              row: {
                id: fieldName,
                label: node.label,
                description: node.description,
                value: String(rows.length),
                fieldNames: [fieldName],
                connected: true
              },
              children: [
                {
                  node: {
                    id: fieldName,
                    parentId: nodeId,
                    parentRow: fieldName,
                    depth: depth + 1,
                    title: node.label,
                    description: node.description,
                    isDetail: true,
                    isList: true,
                    kindUnlisted: false,
                    blocks: [],
                    rows: listed.map((entry) => entry.row)
                  },
                  children: listed.flatMap((entry) => entry.children)
                }
              ]
            })
          }
        } else {
          const present = isRecord(value)
          const addable = !present && Boolean(getObjectGroupPresentation(node).addAction)
          // A group drawn apart is there to open even before anything is in it.
          if (!present && !addable && !apart) continue
          const open = apart ? !addable && isOpen(fieldName, false) : present
          draft.rows.push({
            row: {
              id: fieldName,
              label: node.label,
              description: node.description,
              fieldNames: [fieldName],
              connected: open,
              value: apart
                ? summarizeAuthoringValue(node, value, fieldName, scope) || undefined
                : undefined,
              toggle: apart && !addable ? { fieldName, open } : undefined,
              slot: addable ? slot : undefined
            },
            children: open
              ? [
                  {
                    ...child,
                    id: fieldName,
                    mapId: node.childMapId,
                    group: node,
                    context: childContext,
                    title: node.label,
                    description: node.description,
                    removal: canRemoveObjectGroup(node, prefix || undefined)
                      ? { fieldName }
                      : undefined
                  }
                ]
              : []
          })
        }
      } else if (isBlockList(node)) {
        draft.rows.push({
          list: {
            fieldName,
            label: node.label,
            group: node,
            ownerMapId: mapId,
            context: childContext,
            orderPath: getRowOrderPath(model, node)
          }
        })
      } else if (isMergedPart(node) && isRecord(value)) {
        readPart(
          draft,
          nodeId,
          depth,
          fieldName,
          node.childMapId,
          childContext,
          node.authoring.part,
          undefined,
          canRemoveObjectGroup(node, prefix || undefined)
            ? { fieldName, label: node.label }
            : undefined,
          source
        )
      } else {
        const isKind = fieldName === kindFieldName
        if (isKind && 'options' in node) {
          draft.kindUnlisted = node.options.some(
            (option) => option.disabled && option.value === value
          )
        }
        // The part's title and slot already say its kind, so no box draws it while it has one.
        if (isKind && !part?.showsKind && !draft.kindUnlisted && hasContent(value)) continue
        // Bookkeeping with one option left, already made, has nothing to ask or to say.
        if (
          node.kind === 'INPUT' &&
          node.type === 'SELECT_SINGLE' &&
          node.authoring.quiet &&
          node.required &&
          node.options.length === 1 &&
          !node.options[0]!.disabled &&
          node.options[0]!.value === value
        )
          continue
        fields.push({
          fieldName,
          node,
          value,
          hasContent: hasContent(value) && !('blankMeans' in node && node.blankMeans === value),
          isQuiet: !isKind && Boolean(part?.quietFields?.includes(node.path.join('.'))),
          opensDetail: false
        })
      }
    }

    for (const [selectPath, heldPaths] of Object.entries(part?.details ?? {})) {
      const select = fields.find((field) => field.node.path.join('.') === selectPath)
      if (!select || !('options' in select.node)) continue
      select.opensDetail = true
      const held = fields.filter((field) => heldPaths.includes(field.node.path.join('.')))
      for (const field of held) fields.splice(fields.indexOf(field), 1)
      const choice = select.node.options.find((option) => option.value === select.value)
      const opens = held.length > 0 && select.hasContent
      // Rows the choice holds are read from where they start: "4d6 at level 1".
      const base = held
        .map((field) => summarizeFirstRow(field.node, field.value, field.fieldName, source))
        .find(Boolean)
      draft.rows.push({
        row: {
          id: select.fieldName,
          label: select.node.label,
          // What the chosen kind starts from says more than its name.
          value: choice && ((opens && base) || choice.label),
          description: select.node.description,
          fieldNames: [select.fieldName],
          connected: opens,
          choice: select
        },
        children: opens
          ? [
              {
                node: {
                  id: select.fieldName,
                  parentId: nodeId,
                  parentRow: select.fieldName,
                  depth: depth + 1,
                  title: select.node.label,
                  description: select.node.description,
                  isDetail: true,
                  kindUnlisted: false,
                  // The choice heads its own box, where it is changed like any other field.
                  blocks: [
                    {
                      fieldPathPrefix: prefix || undefined,
                      scope,
                      context,
                      fields: [select, ...held]
                    }
                  ],
                  rows: [],
                  removal: {
                    fieldName: select.fieldName,
                    alsoClears: held.map((field) => field.fieldName)
                  }
                },
                children: []
              }
            ]
          : []
      })
    }
  }

  /** One row for each result, whichever records its effects are kept in. */
  const readResults = (draft: Draft, nodeId: string, depth: number, slot: CanvasSlot) => {
    const { group } = slot
    const part = group.authoring.part
    const applies = part?.applies
    if (!part?.kindPath || !applies || group.groupKind !== 'ARRAY') return
    const kindPath = part.kindPath
    const { itemLabel } = getCollectionPresentation(group)
    const blank = recordModels.get(slot.fieldName)
    const records = getAuthoringFieldValue(values, slot.fieldName)
    const rows = Array.isArray(records) ? records : []
    const optionsOf = (node: ReturnType<typeof findScopeNode>) =>
      node && 'options' in node ? node.options : []
    // What a stored record says about its own result, which may no longer be offered.
    const storedOptions = (index: number) => {
      const name = `${slot.fieldName}[${index}]`
      const scope = index < 0 ? undefined : getResolvedAuthoringScope(model, group.childMapId, name)
      return optionsOf(scope && findScopeNode(model, kindPath, scope, name))
    }
    const blankNode = blank && findScopeNode(blank, kindPath)
    // Until the blank record is resolved, a stored one names the results it could have been.
    const options = blankNode ? optionsOf(blankNode) : rows.length ? storedOptions(0) : []
    const listNode = blank && findEffectList(blank, applies.list)
    const codeOf = (index: number) =>
      getAuthoringFieldValue(values, toAuthoringFieldName(`${slot.fieldName}[${index}]`, kindPath))
    // Without the holder's kind the node map offers every result there is.
    const offersRows = !slot.holderKind || hasContent(slot.holderKind)
    const codes = [
      ...options.flatMap((option) =>
        rows.some((_, index) => codeOf(index) === option.value) || (offersRows && !option.disabled)
          ? [String(option.value)]
          : []
      ),
      ...rows.flatMap((_, index) => {
        const code = codeOf(index)
        return typeof code === 'string' && !options.some((option) => option.value === code)
          ? [code]
          : []
      })
    ].filter((code, index, all) => all.indexOf(code) === index)

    // Records without a result yet, and the way in while there are no results to show.
    const uncoded = rows.flatMap((_, index) => (typeof codeOf(index) === 'string' ? [] : [index]))
    if (!codes.length || uncoded.length) {
      draft.rows.push({
        row: {
          id: slot.fieldName,
          label: itemLabel,
          fieldNames: [slot.fieldName],
          connected: uncoded.length > 0,
          slot: codes.length ? undefined : { ...slot, label: itemLabel }
        },
        children: uncoded.flatMap(
          (rowIndex) =>
            readRecord({ slot, rowIndex, nodeId, depth, rowId: slot.fieldName }).children
        )
      })
    }

    const [usual] = Object.entries(group.authoring.part?.usualValues ?? {})
    const shapeNode = usual && blank && findScopeNode(blank, usual[0].split('.'))
    const shapes =
      shapeNode && 'options' in shapeNode
        ? {
            path: usual[0],
            label: shapeNode.label,
            options: shapeNode.options.flatMap(({ description, disabled, label, value }) =>
              disabled || value === usual[1] ? [] : [{ description, label, value: String(value) }]
            )
          }
        : undefined

    for (const code of codes) {
      const rowId = `${slot.fieldName}:${code}`
      const children: Pending[] = []
      const fieldNames = [slot.fieldName]
      const held: (Placed & { grow?: CanvasSlot })[] = []
      let connected = false
      rows.forEach((_, rowIndex) => {
        if (codeOf(rowIndex) !== code) return
        const found = readRecord({ slot, rowIndex, code, nodeId, depth, rowId })
        children.push(...found.children)
        fieldNames.push(...found.fieldNames)
        held.push(found)
        connected ||= found.children.length > 0
      })
      draft.rows.push({
        row: {
          id: rowId,
          label:
            [
              ...options,
              ...storedOptions(rows.findIndex((_, index) => codeOf(index) === code))
            ].find((option) => option.value === code)?.label ?? code,
          fieldNames,
          connected,
          unlisted:
            blankNode !== undefined &&
            !options.some((option) => option.value === code && !option.disabled),
          slot: listNode && {
            fieldName: `${rowId}.${applies.list}`,
            label: listNode.label,
            group: listNode,
            ownerMapId: group.childMapId,
            context: slot.context
          },
          result: {
            code,
            records: slot,
            join: (kind) => held.map((entry) => entry.join(kind)).find(Boolean),
            grow: () => held.map((entry) => entry.grow).find(Boolean),
            shapes: held.length ? undefined : shapes
          }
        },
        children
      })
    }
  }

  /** What an effect is called beside its neighbours: its chosen value, else its kind. */
  const nameOf = ({ group, id, mapId, title }: Visit) => {
    const names = group?.authoring.part?.nameFields ?? []
    const scope = getResolvedAuthoringScope(model, mapId, id)
    for (const node of getScopeNodes(scope)) {
      if (!names.includes(node.path.join('.')) || !('options' in node)) continue
      const value = getAuthoringFieldValue(values, toAuthoringFieldName(id, node.path))
      const chosen = node.options.find((option) => option.value === value)
      if (chosen) return chosen.label
    }
    return title
  }

  /** One block's effects, with its settings on them or over them. */
  const readBlock = ({
    at: { depth, nodeId, rowId },
    blockName,
    list: blockList,
    outer,
    openId
  }: {
    at: Attachment
    blockName: string
    list: CanvasSlot
    /** Given when the block is the only one of its holder, whose settings it then shares. */
    outer?: BlockHolder
    openId?: string
  }): Placed => {
    const group = blockList.group
    const part = group.authoring.part!
    const applies = part.applies!
    const childMapId = group.groupKind === 'ARRAY' ? group.childMapId : ''
    const rowIndex = Number(blockName.slice(blockList.fieldName.length + 1, -1))
    const draft: Draft = { blocks: [], rows: [], kindUnlisted: false }
    readPart(draft, nodeId, depth, blockName, childMapId, blockList.context, part, undefined)
    const blockSettings = draft.blocks.flatMap((block) => block.fields)
    if (outer) {
      draft.blocks.unshift(...outer.blocks)
      draft.kindUnlisted = outer.unlisted
    }
    const recordName = outer?.name ?? blockName
    const records = outer?.records ?? blockList
    const code = outer?.code
    const removal = outer?.removal ?? {
      fieldName: blockList.fieldName,
      rowIndex,
      orderPath: blockList.orderPath
    }
    const listName = toAuthoringFieldName(blockName, applies.list.split('.'))
    const list = draft.rows
      .flatMap((entry) => ('row' in entry ? [entry] : []))
      .find((entry) => entry.row.id === listName)
    if (!list) return { children: [], fieldNames: [recordName], join: () => undefined }
    const held = [...(outer?.rows ?? []), ...settingRows(draft, listName)]
    const hasHeld = held.some(({ row }) => hasContent(getAuthoringFieldValue(values, row.id)))
    const effects = list.children.flatMap((child) => ('node' in child ? [] : [child]))

    const settings = draft.blocks.flatMap((block) => block.fields)
    const kinds = effectKinds(applies, blockName, values)
    const covers = new Map(
      settings.map((setting) => [
        setting,
        governedEffects({ applies, kinds, recordName: blockName, setting, values })
      ])
    )
    const isOwn = (setting: CanvasField, index: number) =>
      effects.length > 0 && covers.get(setting)!.length === 1 && covers.get(setting)![0] === index
    const shared = settings.filter((setting) =>
      effects.length ? covers.get(setting)!.length > 1 : true
    )
    const sharedShown = shared.filter(isShownSetting)
    const hasSharedNode =
      sharedShown.length > 0 ||
      shared.some((setting) => editedFieldNames.has(setting.fieldName)) ||
      (openedRecords.has(recordName) && shared.length > 0) ||
      // A record's rows govern all of its effects, so several effects share them.
      (effects.length !== 1 && hasHeld)
    const covered = new Set(
      (sharedShown.length ? sharedShown : shared).flatMap((setting) => covers.get(setting)!)
    )
    const pick = (fields: (setting: CanvasField) => boolean): CanvasBlock[] =>
      draft.blocks.flatMap((block) => {
        const picked = block.fields.filter(fields)
        return picked.length ? [{ ...block, fields: picked, removal: undefined }] : []
      })
    const keepsRecord = sharedShown.some((setting) => setting.hasContent)
    const soleChoice = list.row.slot?.soleChoice

    const placed = effects.map((effect, index): Visit => {
      const id = getAuthoringFieldValue(values, `${effect.id}.id`)
      const isNew = typeof id === 'string' && !savedIds.has(id)
      const others = settings.filter((setting) => !isOwn(setting, index))
      const underShared = hasSharedNode && covered.has(index)
      // A record that held only this effect, and settings shown on it, goes with it.
      const takesRecord = effects.length === 1 && !keepsRecord
      const offered = effects.length > 1 && others.length > 0
      return {
        ...effect,
        parentId: underShared ? recordName : nodeId,
        parentRow: underShared ? SHARED_ROW_ID : rowId,
        depth: depth + (underShared ? 2 : 1),
        recordBlocks: pick((setting) => isOwn(setting, index)),
        recordRows: effects.length === 1 && !hasSharedNode ? held : undefined,
        recordUnlisted: draft.kindUnlisted,
        removal: takesRecord ? removal : effect.removal,
        // Without settings to offer, it is still the way to those of what holds its block.
        sharedRecord:
          offered || openId
            ? {
                recordId: offered ? recordName : openId!,
                records,
                code,
                list: listName,
                listOrderPath: list.row.slot?.orderPath,
                index,
                soleChoice,
                fields:
                  offered && isNew
                    ? others.filter((setting) => !setting.isQuiet && !setting.hasContent)
                    : [],
                // Where a record reads as one with its only block, a setting of the block moves the
                // effect to a second block, never to a second record that would repeat this one.
                result:
                  outer && offered
                    ? {
                        recordId: blockName,
                        records: blockList,
                        fieldNames: blockSettings.map((setting) => setting.fieldName)
                      }
                    : undefined
              }
            : undefined
      }
    })

    const sharedNode: Pending | undefined = hasSharedNode
      ? {
          node: {
            id: recordName,
            parentId: nodeId,
            parentRow: rowId,
            depth: depth + 1,
            title: covered.size
              ? `Shared settings: ${placed
                  .filter((_, index) => covered.has(index))
                  .map(nameOf)
                  .join(', ')}`
              : 'Settings',
            isShared: true,
            kindUnlisted: draft.kindUnlisted,
            blocks: pick((setting) => shared.includes(setting)),
            rows: [
              ...held.map(({ row }) => row),
              ...(covered.size
                ? [{ id: SHARED_ROW_ID, label: 'Applies to', fieldNames: [], connected: true }]
                : [])
            ],
            removal
          },
          children: [
            ...moveRows(held, recordName, depth + 1).flatMap(({ children }) => children),
            ...placed.filter((_, index) => covered.has(index))
          ]
        }
      : undefined
    const direct = placed.filter((_, index) => !(hasSharedNode && covered.has(index)))

    return {
      children: [...(sharedNode ? [sharedNode] : []), ...direct] as Pending[],
      fieldNames: [recordName, listName],
      join: (kind: string | undefined) =>
        list.row.slot && acceptsEffect({ applies, kind, recordName: blockName, settings, values })
          ? list.row.slot
          : undefined
    }
  }

  /** The effects of every block a holder has. */
  const readBlocks = (
    slot: CanvasSlot,
    at: Attachment,
    outer?: BlockHolder
  ): Placed & { grow?: CanvasSlot } => {
    const stored = getAuthoringFieldValue(values, slot.fieldName)
    const names = Array.isArray(stored) ? stored.map((_, i) => `${slot.fieldName}[${i}]`) : []
    if (outer && names.length === 1) {
      const only = readBlock({ at, blockName: names[0]!, list: slot, outer })
      const governed = outer.blocks.some((block) =>
        block.fields.some((field) => !field.isQuiet && field.hasContent)
      )
      return { ...only, grow: governed ? undefined : slot }
    }

    const found = names.map((blockName) =>
      readBlock({ at, blockName, list: slot, openId: outer?.name })
    )
    const children = found.flatMap((entry) => entry.children)
    const fieldNames = [slot.fieldName, ...found.flatMap((entry) => entry.fieldNames)]
    const join: Placed['join'] = (kind) => found.map((entry) => entry.join(kind)).find(Boolean)
    if (!outer) return { children, fieldNames, join, grow: slot }

    const settings = outer.blocks.flatMap((block) => block.fields)
    const governed = settings.some((field) => !field.isQuiet && field.hasContent)
    return {
      children: underHolder(children, outer, at),
      fieldNames: [outer.name, ...fieldNames],
      join: governed ? () => undefined : join,
      grow: governed ? undefined : slot
    }
  }

  /** Puts the settings that govern several blocks over them, or on a lone box that they govern. */
  const underHolder = (children: Pending[], outer: BlockHolder, at: Attachment): Pending[] => {
    const settings = outer.blocks.flatMap((block) => block.fields)
    const isShown =
      settings.some(isShownSetting) ||
      outer.rows.some(({ row }) => hasContent(getAuthoringFieldValue(values, row.id))) ||
      settings.some((field) => editedFieldNames.has(field.fieldName)) ||
      openedRecords.has(outer.name)
    const [only] = children
    const isAlone = children.length === 1
    if (only && isAlone && 'node' in only) {
      const rows = moveRows(outer.rows, only.node.id, only.node.depth)
      const node = {
        ...only.node,
        blocks: [...outer.blocks, ...only.node.blocks],
        rows: [...rows.map(({ row }) => row), ...only.node.rows]
      }
      return [{ node, children: [...rows.flatMap((row) => row.children), ...only.children] }]
    }
    if (only && isAlone && !isShown && !('node' in only)) {
      return [
        {
          ...only,
          recordBlocks: [...outer.blocks, ...(only.recordBlocks ?? [])],
          recordRows: [...outer.rows, ...(only.recordRows ?? [])]
        }
      ]
    }
    if (!isShown) return children
    return [
      {
        node: {
          id: outer.name,
          parentId: at.nodeId,
          parentRow: at.rowId,
          depth: at.depth + 1,
          title: 'Shared settings',
          isShared: true,
          kindUnlisted: outer.unlisted,
          blocks: outer.blocks,
          rows: [
            ...outer.rows.map(({ row }) => row),
            ...(children.length
              ? [{ id: SHARED_ROW_ID, label: 'Applies to', fieldNames: [], connected: true }]
              : [])
          ],
          removal: outer.removal
        },
        children: [
          ...moveRows(outer.rows, outer.name, at.depth + 1).flatMap((row) => row.children),
          ...children.map((child) => moveUnder(child, outer.name))
        ]
      }
    ]
  }

  /** The line over all the blocks of a list, on the node that holds them. */
  const toEffectsRow = (slot: CanvasSlot, nodeId: string, depth: number): DraftRow => {
    const { group } = slot
    const part = group.authoring.part!
    const childMapId = group.groupKind === 'ARRAY' ? group.childMapId : ''
    const rowId = slot.fieldName
    const placed = readBlocks(slot, { nodeId, rowId, depth })
    const stored = getResolvedAuthoringScope(model, childMapId, `${rowId}[0]`)
    const blank = recordModels.get(rowId)
    const effectList = stored
      ? findEffectList(model, part.applies!.list, stored, `${rowId}[0]`)
      : blank && findEffectList(blank, part.applies!.list)
    const label = part.listLabel ?? slot.label

    return {
      row: {
        id: rowId,
        label,
        fieldNames: placed.fieldNames,
        connected: placed.children.length > 0,
        slot: effectList && {
          fieldName: `${rowId}.${part.applies!.list}`,
          label: effectList.label,
          group: effectList,
          ownerMapId: childMapId,
          context: slot.context
        },
        result: { records: slot, join: placed.join, grow: () => placed.grow }
      },
      children: placed.children
    }
  }

  const readRecord = ({
    code,
    depth,
    nodeId,
    rowId,
    rowIndex,
    slot
  }: {
    code?: string
    depth: number
    nodeId: string
    rowId: string
    rowIndex: number
    slot: CanvasSlot
  }): Placed & { grow?: CanvasSlot } => {
    const { group } = slot
    if (group.groupKind !== 'ARRAY') throw new Error('A record is a row of a list.')
    const part = group.authoring.part!
    const recordName = `${slot.fieldName}[${rowIndex}]`
    const listName = toAuthoringFieldName(recordName, part.applies!.list.split('.'))
    const kindFieldName = toAuthoringFieldName(recordName, part.kindPath!)
    const draft: Draft = { blocks: [], rows: [], kindUnlisted: false }
    const { childMapId } = group
    readPart(draft, nodeId, depth, recordName, childMapId, slot.context, part, kindFieldName)

    const held = draft.rows
      .flatMap((entry) => ('list' in entry ? [entry.list] : []))
      .find((entry) => entry.fieldName === listName)
    const removal = { fieldName: slot.fieldName, rowIndex, orderPath: slot.orderPath }
    // A record that is not a plain list of results is a node of its own.
    if (!held || code === undefined) {
      const resolved = draft.blocks.length > 0
      return {
        children: resolved
          ? [
              {
                id: recordName,
                parentId: nodeId,
                parentRow: rowId,
                depth: depth + 1,
                mapId: childMapId,
                group,
                context: slot.context,
                title: getCollectionRowLabel(
                  group,
                  getAuthoringFieldValue(values, recordName),
                  rowIndex,
                  getResolvedAuthoringScope(model, childMapId, recordName)
                ),
                removal,
                entry: { slot, index: rowIndex }
              } satisfies Visit
            ]
          : [],
        fieldNames: [recordName],
        join: () => undefined
      }
    }

    return readBlocks(
      held,
      { nodeId, rowId, depth },
      {
        name: recordName,
        blocks: draft.blocks,
        rows: settingRows(draft, listName),
        removal,
        records: slot,
        code,
        unlisted: draft.kindUnlisted
      }
    )
  }

  const visit = (entry: Pending) => {
    if ('node' in entry) {
      nodes.push(entry.node)
      entry.children.forEach(visit)
      return
    }
    const {
      context,
      group,
      mapId,
      recordBlocks = [],
      recordRows = [],
      recordUnlisted,
      ...identity
    } = entry
    const part = group?.authoring.part
    const fieldPathPrefix = entry.id === CANVAS_ROOT_ID ? '' : entry.id
    const kindFieldName = part?.kindPath && toAuthoringFieldName(fieldPathPrefix, part.kindPath)
    const kind = kindFieldName ? getAuthoringFieldValue(values, kindFieldName) : undefined
    const draft: Draft = { blocks: [], rows: [], kindUnlisted: false }

    readPart(draft, entry.id, entry.depth, fieldPathPrefix, mapId, context, part, kindFieldName)
    const rows = [
      ...draft.rows.map((row) =>
        'list' in row ? toEffectsRow(row.list, entry.id, entry.depth) : row
      ),
      ...moveRows(recordRows, entry.id, entry.depth)
    ]
    nodes.push({
      ...identity,
      kind: typeof kind === 'string' ? kind : undefined,
      kindUnlisted: draft.kindUnlisted || Boolean(recordUnlisted),
      blocks: draft.blocks.length ? [...draft.blocks, ...recordBlocks] : [],
      rows: rows.map(({ row }) => row)
    })
    // In row order, so that the lines do not cross.
    rows.forEach(({ children }) => children.forEach(visit))
  }

  const label = values.label
  visit({
    id: CANVAS_ROOT_ID,
    depth: 0,
    mapId: model.mapId,
    context: {},
    title: typeof label === 'string' && label.trim() ? label : rootKindLabel
  })

  // A row hides the boxes it leads to, except a list that is only ever shown whole.
  const shut = new Set<string>()
  const folded = nodes.map((node) => {
    const rows = node.rows.map((row) => {
      if (row.toggle) return row
      const led = nodes.filter((next) => next.parentId === node.id && next.parentRow === row.id)
      if (!led.length || led.every((next) => next.isList)) return row
      const fieldName = `${node.id}>${row.id}`
      const holds = led.map((next) => next.id)
      const open =
        isOpen(fieldName, led.length === 1) || holds.some((held) => expanded.has(getOpenKey(held)))
      if (!open) shut.add(fieldName)
      return { ...row, connected: open, toggle: { fieldName, open, holds } }
    })
    // What only adds a box comes after the rows that already lead to one; results keep their order.
    const adds = (row: CanvasRow) =>
      !row.toggle && !row.connected && !row.result && Boolean(row.slot ?? row.choice)
    // Entries drawn under headings keep their rows together, each with what adds to it.
    const headed = rows.findIndex((row) => row.heading)
    const own = headed < 0 ? rows : rows.slice(0, headed)
    return {
      ...node,
      rows: [
        ...own.filter((row) => !adds(row)),
        ...own.filter(adds),
        ...rows.slice(headed < 0 ? rows.length : headed)
      ]
    }
  })
  const hidden = new Set<string>()
  return folded.filter((node) => {
    if (node.parentId === undefined) return true
    const isHidden = hidden.has(node.parentId) || shut.has(`${node.parentId}>${node.parentRow}`)
    if (isHidden) hidden.add(node.id)
    return !isHidden
  })
}

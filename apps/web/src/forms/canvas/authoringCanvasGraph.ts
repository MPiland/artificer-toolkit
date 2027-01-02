import type {
  NodeRuntimeNodeDto,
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
import {
  getAuthoringFieldValue,
  setAuthoringFieldValue,
  toAuthoringFieldName
} from '../utils/pathUtils'
import { isRecord } from '../utils/valueGuards'
import {
  findScopeNode,
  getChosenName,
  getOpenKey,
  getShutKey,
  hasContent,
  isBlockList,
  isMergedPart,
  isNodePart,
  type CanvasBlock,
  type CanvasContext,
  type CanvasField,
  type CanvasNode,
  type CanvasSlot
} from './authoringCanvasModel'
import { getRowOrderPath } from '../rendering/collectionOrdering'
import { getListedRowIdentity, isMissingRowIdentity } from '../rendering/rowIdentity'
import { listNodes } from '../rendering/shortRows'
import { isBlockingSystemField } from '../validation/authoringProgress'
import {
  summarizeAuthoringValue,
  summarizeFirstRow,
  summarizeParts,
  summarizeRow
} from './summarizeAuthoringValue'
import { foldAuthoringCanvas } from './authoringCanvasFolding'
import {
  createCanvasResultsReader,
  moveRows,
  type Draft,
  type DraftRow,
  type PartMeta,
  type Pending
} from './authoringCanvasResults'

const exposedNodes = new WeakMap<NodeRuntimeNodeDto, NodeRuntimeNodeDto>()

/** The same node, drawn: generic, so it stays the kind of node it was. */
function drawnForAuthor<Node extends { authoring: object }>(node: Node): Node {
  return { ...node, authoring: { ...node.authoring, exposure: 'author' } }
}

/**
 * A node the app maintains, drawn for the author. The same one each time it is asked for, so the
 * field drawn from it is not drawn again with every tree.
 */
function exposeToAuthor(node: NodeRuntimeNodeDto): NodeRuntimeNodeDto {
  if (node.authoring.exposure !== 'system') return node
  const known = exposedNodes.get(node)
  if (known) return known
  const exposed = drawnForAuthor(node)
  exposedNodes.set(node, exposed)
  return exposed
}

/**
 * The fields of a group that stays on its box, read when its row opens. They are drawn as the box's
 * own fields are, and a group among them is a row in turn.
 */
export function readHeldGroup(
  block: CanvasBlock,
  { fieldName, node, value }: CanvasField
): CanvasBlock | undefined {
  if (node.kind !== 'GROUP' || node.groupKind !== 'OBJECT' || !isRecord(value)) return undefined
  const scope = getResolvedAuthoringScope(block.scope, node.childMapId, fieldName)
  if (!scope) return undefined
  return {
    fieldPathPrefix: fieldName,
    scope,
    context: {
      parentValues: block.values,
      ancestors: [block.values, ...(block.context.ancestors ?? [])]
    },
    values: value,
    fields: listNodes(scope).flatMap((held) => {
      const heldValue = getAuthoringFieldValue(value, toAuthoringFieldName(undefined, held.path))
      const drawn = isBlockingSystemField(held, heldValue) ? exposeToAuthor(held) : held
      if (!isRenderableNode(drawn)) return []
      return {
        fieldName: toAuthoringFieldName(fieldName, held.path),
        node: drawn,
        value: heldValue,
        hasContent: hasContent(heldValue),
        isQuiet: false,
        opensDetail: false
      }
    })
  }
}

/** Not an empty path: React Flow treats an empty node id as a missing one. */
export const CANVAS_ROOT_ID = 'root'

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
    const blockValues = toEditorValues(getAuthoringFieldValue(values, prefix))
    draft.blocks.push({
      fieldPathPrefix: prefix || undefined,
      scope,
      context,
      values: blockValues,
      fields,
      removal
    })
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
          removable: canRemoveObjectGroup(node)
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
        } else if (node.groupKind === 'ARRAY') {
          const { addAction, itemLabel, removeAction } = getCollectionPresentation(node)
          const rows = Array.isArray(value) ? value : []
          if (!addAction && !rows.length) continue
          const ownNode = Boolean(node.authoring.ownNode)
          const items = rows.map((row, rowIndex) => {
            const id = `${fieldName}[${rowIndex}]`
            const restores = slot.soleChoice && rows.length === 2 ? slot.soleChoice : undefined
            const scope = getResolvedAuthoringScope(model, node.childMapId, id)
            return {
              ...child,
              ...(ownNode && { parentId: fieldName, depth: depth + 2 }),
              id,
              mapId: node.childMapId,
              group: node,
              context: childContext,
              // An entry is called by the value its map names it by, as an effect's box is.
              title:
                getChosenName(scope, values, id, node.authoring.part?.nameFields) ??
                getCollectionRowLabel(node, row, rowIndex, scope),
              removal: removeAction
                ? { fieldName, rowIndex, restores, orderPath: slot.orderPath }
                : undefined,
              entry: addAction && removeAction ? { slot, index: rowIndex } : undefined
            }
          })
          const { join, oneEachOf, ordering, summaryPattern } = node.authoring.collection
          // A list the author arranges has a row for each item, which is what gets dragged.
          const arranged = ordering.mode === 'manual' ? ordering : undefined
          // Entries that read by a line of their own are told from each other by it.
          const lined = apart || Boolean(summaryPattern)
          // Entries drawn apart, arranged, or read by their line have a row each.
          const entries: DraftRow[] =
            lined || arranged
              ? items.map((item, index) => {
                  // Nothing can be set on an entry that lost its id, so no box is drawn for it.
                  const lost = isMissingRowIdentity(
                    getResolvedAuthoringScope(model, node.childMapId, item.id),
                    rows[index]
                  )
                  const open = !lost && (!apart || isOpen(item.id, rows.length === 1))
                  const said = lined
                    ? summarizeRow(node, rows[index], item.id, model, item.title, itemLabel)
                    : ''
                  // An entry with no name of its own is called by what is set in it.
                  const title = said && item.title.startsWith(itemLabel) ? said : item.title
                  // One that says nothing of its own is told from its neighbours by what it holds.
                  const beside =
                    title === said
                      ? undefined
                      : said || summarizeParts(node, rows[index], item.id, model, item.title)
                  return {
                    row: {
                      id: item.id,
                      label: title,
                      value: beside || undefined,
                      join: index > 0 ? join?.toLocaleLowerCase() : undefined,
                      fieldNames: [item.id],
                      connected: open,
                      unidentified: lost || undefined,
                      toggle: apart && !lost ? { fieldName: item.id, open } : undefined,
                      removal: item.removal,
                      place: arranged && {
                        list: fieldName,
                        itemId: getListedRowIdentity(rows[index], index, arranged),
                        index,
                        orderPath: arranged.orderPath
                      }
                    },
                    // Its box says both, so that two boxes of one kind are told apart.
                    children: open
                      ? [
                          {
                            ...item,
                            title: said && said !== title ? `${title}: ${said}` : title,
                            parentRow: item.id
                          }
                        ]
                      : []
                  }
                })
              : []
          // A list that takes one entry for each option of a choice is full once each has its entry.
          const first =
            oneEachOf && rows.length
              ? getResolvedAuthoringScope(model, node.childMapId, `${fieldName}[0]`)
              : undefined
          const choice =
            first && oneEachOf && findScopeNode(model, [oneEachOf], first, `${fieldName}[0]`)
          const full =
            choice &&
            'options' in choice &&
            choice.options.every(
              (option) =>
                option.disabled ||
                rows.some((row) => isRecord(row) && row[oneEachOf] === option.value)
            )
          const adding: DraftRow = {
            row: {
              id: fieldName,
              // The list is called by its own name; only the + under its entries names one more of them.
              label: entries.length
                ? itemLabel.charAt(0).toUpperCase() + itemLabel.slice(1)
                : node.label,
              description: node.description,
              fieldNames: [fieldName],
              connected: !entries.length && rows.length > 0,
              // Under the rows of its own list, the + is one more row of it.
              plain: entries.length > 0 || undefined,
              slot: addAction ? { ...slot, label: itemLabel } : undefined
            },
            children: lined || arranged ? [] : items
          }
          const listed = (addAction && !full) || !entries.length ? [...entries, adding] : entries
          if (!ownNode) draft.rows.push(...listed)
          // Until it holds something, the list's own row adds to it.
          else if (!rows.length) {
            draft.rows.push(adding)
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
                    removal: canRemoveObjectGroup(node) ? { fieldName } : undefined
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
          canRemoveObjectGroup(node) ? { fieldName, label: node.label } : undefined,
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
                      values: blockValues,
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

  const { readResults, toEffectsRow } = createCanvasResultsReader({
    editedFieldNames,
    model,
    openedRecords,
    readPart,
    recordModels,
    savedIds,
    values
  })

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

  return foldAuthoringCanvas(nodes, expanded, isOpen)
}

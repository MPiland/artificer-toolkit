import {
  memo,
  useDeferredValue,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent
} from 'react'
import { useStore } from '@tanstack/react-form'
import { useQueries, useQueryClient } from '@tanstack/react-query'
import {
  ActionIcon,
  Button,
  Group,
  Modal,
  Text,
  Tooltip,
  useComputedColorScheme,
  VisuallyHidden
} from '@mantine/core'
import { notifications } from '@mantine/notifications'
import {
  Background,
  BackgroundVariant,
  Controls,
  ReactFlow,
  type NodeChangeset,
  type ReactFlowInstance
} from '@xyflow/react'
import { useConvex } from 'convex/react'
import { Redo2, Undo2 } from 'lucide-react'
import '@xyflow/react/style.css'
import type { NodeRuntimeResolveResponseDto } from '@artificer-toolkit/schema/api/nodeRuntime'
import { expandNodeRuntimeResponse } from '@artificer-toolkit/schema/api/nodeRuntimeTransport'
import { fetchNodeRuntimeResolve, getNodeRuntimeResolve } from '#app/data/nodeRuntime/queries'
import { errorMessage } from '#app/lib/errorMessage'
import { withForm } from '../app-form/AppForm'
import { useAuthoringSession } from '../layout/AuthoringFormContext'
import { useBreakpoints } from '#app/ui/hooks/useBreakpoints'
import { AuthoringCanvasOutline } from './AuthoringCanvasOutline'
import { listCanvasOutline, listsCanvasEntries } from './listCanvasOutline'
import { toResolvedNodeValues } from '../node-map/nodeFormUtils'
import { moveAndRenumberCollectionRows } from '../rendering/collectionOrdering'
import { MissingFieldMarking } from '../rendering/missingFieldMarking'
import { ShortRows } from '../rendering/shortRows'
import { StructuralChangeConfirmationModal } from '../rendering/StructuralChangeConfirmationModal'
import { cloneAuthoringGroupValue } from '../rendering/authoringCollectionValues'
import { createDefaultAuthoringObjectItem } from '../rendering/authoringNodeDefaults'
import { useStructuralChangeGuard } from '../rendering/useStructuralChangeGuard'
import {
  getAuthoringFieldValue,
  setAuthoringFieldValue,
  toAuthoringFieldName
} from '../utils/pathUtils'
import { isRecord } from '../utils/valueGuards'
import {
  findMissingRequiredFields,
  type MissingRequiredField
} from '../validation/authoringProgress'
import { AuthoringCanvasAddMenu } from './AuthoringCanvasAddMenu'
import { AuthoringCanvasZoom } from './AuthoringCanvasZoom'
import { AuthoringCanvasChoiceMenu } from './AuthoringCanvasChoiceMenu'
import { AuthoringCanvasFields } from './AuthoringCanvasFields'
import { buildAuthoringCanvasGraph } from './authoringCanvasGraph'
import {
  attachCanvasPart,
  CanvasListFullError,
  findRepeatedRecord,
  getFullListReason,
  locateRefusedBox,
  isMergedPart,
  isSameOrInside,
  locateCanvasField,
  markRow,
  getOpenKey,
  getShutKey,
  sharedResultList,
  removeCanvasPart,
  type CanvasField,
  type CanvasForm,
  type CanvasNode,
  type CanvasRemoval,
  type CanvasRow,
  type CanvasSlot
} from './authoringCanvasModel'
import {
  CANVAS_NODE_OPEN_WIDTH,
  CANVAS_NODE_WIDTH,
  layoutAuthoringCanvas,
  type CanvasPosition,
  type CanvasSize
} from './authoringCanvasLayout'
import { AuthoringCanvasNode } from './AuthoringCanvasNode'
import type { AuthoringCanvasFlowNode } from './authoringCanvasNode.types'
import { getGroupKeysHolding, getRevealKey } from './canvasFieldGroups'
import { changesOneValue, isTextEntry, useCanvasHistory } from './useCanvasHistory'
import { toRowIdKey, toRowPositionKey } from '../utils/rowStableKeys'
import { useRowStableKeys } from './useRowStableKeys'
import { createCanvasPart, createDefaultCanvasPart } from './createCanvasPart'
import { AuthoringCanvasText } from './AuthoringCanvasText'
import * as styles from './AuthoringCanvas.css'

type FormValues = Record<string, unknown>

type AuthoringCanvasProps = {
  model: NodeRuntimeResolveResponseDto
  /** What the root node is, such as "Spell". */
  rootKindLabel: string
  systemId: string
}

type CanvasFocus = { nodeId: string; fieldName?: string }
type PendingRemoval = {
  title: string
  target: CanvasRemoval
  nextSelectedId?: string
}

const nodeTypes = { authoring: AuthoringCanvasNode }

/** Marks a record whose shared settings were asked for. */
const SHARED = 'shared:'

/** A second view of an authored form: the same node map and form state, edited as a tree. */
export const AuthoringCanvas = withForm({
  defaultValues: {} as FormValues,
  props: {} as AuthoringCanvasProps,
  render: function AuthoringCanvas({ form, model, rootKindLabel, systemId }) {
    const current = useStore(form.store, (state) => state.values)
    const currentMeta = useStore(form.store, (state) => state.fieldMeta)
    const earlier = useDeferredValue(current)
    const earlierMeta = useDeferredValue(currentMeta)
    const earlierModel = useDeferredValue(model)
    // A field shows what is typed or chosen in it by itself, so the tree is drawn again behind one
    // changed value and a keystroke never waits for it. It keeps in step when entries come or go,
    // which moves what its rows act on. Whatever acts on the values reads them from the form.
    const isBehind = changesOneValue(earlier, current)
    const values = isBehind ? earlier : current
    const fieldMeta = isBehind ? earlierMeta : currentMeta

    return (
      <AuthoringCanvasDrawing
        form={form}
        model={isBehind ? earlierModel : model}
        rootKindLabel={rootKindLabel}
        systemId={systemId}
        values={values}
        fieldMeta={fieldMeta}
      />
    )
  }
})

const AuthoringCanvasTree = withForm({
  defaultValues: {} as FormValues,
  props: {} as AuthoringCanvasProps & {
    /** The values and field states the tree is drawn from, which may be a keystroke behind. */
    values: FormValues
    fieldMeta: Record<string, { isDirty: boolean } | undefined>
  },
  render: function AuthoringCanvasTree({
    form,
    model,
    rootKindLabel,
    systemId,
    values,
    fieldMeta
  }) {
    const canvasForm: CanvasForm = form
    const convex = useConvex()
    const queryClient = useQueryClient()
    const guard = useStructuralChangeGuard({ form, rootMapId: model.mapId, rootSystemId: systemId })
    /**
     * Settings opened while empty, by row id, each with the blank it was given to show its fields.
     * Left as it was, a blank is taken away again, and no step of the history keeps one.
     */
    const untouched = useRef(new Map<string, string>())
    const withoutUntouched = (kept: Record<string, unknown>) => {
      let cleared = kept
      for (const [key, blank] of untouched.current) {
        const fieldName = toRowPositionKey(key, kept)
        if (fieldName && JSON.stringify(getAuthoringFieldValue(kept, fieldName)) === blank)
          cleared = setAuthoringFieldValue(cleared, fieldName, undefined)
      }
      return cleared
    }
    const history = useCanvasHistory(form, withoutUntouched)
    const colorScheme = useComputedColorScheme('dark')
    const { isMobile } = useBreakpoints()
    const containerRef = useRef<HTMLDivElement>(null)
    const [flow, setFlow] = useState<ReactFlowInstance<AuthoringCanvasFlowNode>>()
    /** The open part's sheet on a phone, which is drawn outside the workspace. */
    const [sheet, setSheet] = useState<HTMLElement | null>(null)
    /** The sheets a phone's reader came through, to go back to as each one closes. */
    const [trail, setTrail] = useState<readonly string[]>([])
    const [outlineSpot, setOutlineSpot] = useState<string>()
    const readValues = () => form.state.values
    const [expanded, setExpanded] = useRowStableKeys(values, readValues)
    const [selection, setSelection] = useRowStableKeys(values, readValues)
    const [selectedId] = selection
    const setSelectedId = (id: string | undefined) =>
      setSelection(() => (id === undefined ? [] : [id]))
    const [menuId, setMenuId] = useState<string>()
    const [sizes, setSizes] = useState<Record<string, CanvasSize>>({})
    const [focus, setFocus] = useState<CanvasFocus>()
    const [removal, setRemoval] = useState<PendingRemoval>()
    /** The control that asked for a removal, which gets the focus back when it is called off. */
    const removalOpener = useRef<HTMLElement | null>(null)
    useEffect(() => {
      if (removal) return
      removalOpener.current?.focus()
      removalOpener.current = null
    }, [removal])
    /** The entry last copied, with the node map its list reads entries by. */
    const [copied, setCopied] = useState<{
      mapId: string
      kind?: string
      title: string
      value: unknown
    }>()
    const [isBusy, setIsBusy] = useState(false)
    const [failedNames, setFailedNames] = useRowStableKeys(values, readValues)
    const [asksRepeated, setAsksRepeated] = useState(false)
    const handledFocus = useRef(focus)
    const hasFitted = useRef(false)
    const anchor = useRef<{ id: string; position: CanvasPosition }>(undefined)

    const openedRecords = new Set(
      [...expanded].flatMap((key) => (key.startsWith(SHARED) ? [key.slice(SHARED.length)] : []))
    )
    const savedIds = collectIds(form.options.defaultValues)
    const editedFieldNames = new Set(
      Object.entries(fieldMeta).flatMap(([name, meta]) => (meta?.isDirty ? [name] : []))
    )
    const read = (recordModels?: ReadonlyMap<string, NodeRuntimeResolveResponseDto>) =>
      buildAuthoringCanvasGraph({
        editedFieldNames,
        expanded,
        model,
        openedRecords,
        recordModels,
        rootKindLabel,
        savedIds,
        values
      })
    // Which results a list can hold comes from resolving a blank record of its own.
    const unread = read()
    const resultSlots = unread.flatMap((node) =>
      node.rows.flatMap((row) => {
        const slot = row.result?.records ?? row.slot
        return slot?.group.authoring.part?.applies ? [slot] : []
      })
    )
    // Holders of the same kind share a blank record, and so one query.
    const blankKey = (slot: CanvasSlot) => JSON.stringify([slot.group.childMapId, slot.holderKind])
    const blankSlots = [...new Map(resultSlots.map((slot) => [blankKey(slot), slot])).values()]
    const blankModels = useQueries({
      queries: blankSlots.map((slot) => ({
        ...getNodeRuntimeResolve({
          mapId: slot.group.childMapId,
          systemId,
          values: withoutIds(createDefaultCanvasPart(slot, 0)),
          parentValues: slot.holderKind
        }),
        select: expandNodeRuntimeResponse
      }))
    })
    const recordModels = new Map(
      resultSlots.flatMap((slot) => {
        const index = blankSlots.findIndex((other) => blankKey(other) === blankKey(slot))
        const data = blankModels[index]?.data
        return data ? [[slot.fieldName, data] as const] : []
      })
    )
    // Without one there is nothing more to read into the tree.
    const graph = recordModels.size ? read(recordModels) : unread
    const positions = layoutAuthoringCanvas(graph, sizes)
    const missing = listMissing(model, values)
    const isMeasured = graph.every((node) => sizes[node.id])
    const selectedPosition = selectedId === undefined ? undefined : positions.get(selectedId)

    useEffect(() => {
      if (!flow || !isMeasured || hasFitted.current) return
      hasFitted.current = true
      void flow.fitView({ minZoom: 0.65, maxZoom: 1, padding: 40 })
    }, [flow, isMeasured])

    // The tree is arranged again whenever a node changes size. Moving the view by the same amount
    // keeps the node being edited where it is on the screen.
    useLayoutEffect(() => {
      const previous = anchor.current
      anchor.current =
        selectedId !== undefined && selectedPosition
          ? { id: selectedId, position: selectedPosition }
          : undefined
      if (!flow || !selectedPosition || !previous || previous.id !== selectedId) return

      const { x, y } = previous.position
      if (x === selectedPosition.x && y === selectedPosition.y) return
      const viewport = flow.getViewport()
      void flow.setViewport({
        ...viewport,
        x: viewport.x + (x - selectedPosition.x) * viewport.zoom,
        y: viewport.y + (y - selectedPosition.y) * viewport.zoom
      })
    }, [flow, selectedId, selectedPosition])

    useEffect(() => {
      if (!sheet || !focus || handledFocus.current === focus) return
      // A sheet takes the focus itself when it opens, so only a field that was asked for is given it.
      const element = findFocusElement(sheet, focus)
      if (!element) return
      handledFocus.current = focus
      if (!focus.fieldName) return
      // A sheet that is still opening gives its focus to the first element marked so, once it is
      // open: the field takes the mark from where a sheet starts.
      sheet.querySelector('[data-autofocus]')?.removeAttribute('data-autofocus')
      element.dataset.autofocus = 'true'
      element.focus()
      canvasForm.validateField(focus.fieldName, 'blur')
    }, [canvasForm, focus, sheet])

    useEffect(() => {
      if (!flow || !focus || handledFocus.current === focus) return
      const position = positions.get(focus.nodeId)
      const size = sizes[focus.nodeId]
      if (!position || !size) return

      handledFocus.current = focus
      const element = findFocusElement(containerRef.current, focus)
      element?.focus({ preventScroll: true })
      if (focus.fieldName) canvasForm.validateField(focus.fieldName, 'blur')
      if (element && isInside(element, containerRef.current)) return

      // Not animated: the tree may still be rearranging around what was just opened or added.
      const y = position.y + Math.min(size.height / 2, 260)
      void flow.setCenter(position.x + size.width / 2, y, { zoom: Math.max(flow.getZoom(), 0.75) })
    }, [canvasForm, flow, focus, positions, sizes])

    const toggleExpanded = (key: string) =>
      setExpanded((current) => {
        const next = new Set(current)
        if (!next.delete(key)) next.add(key)
        return next
      })
    const dropUntouched = (only?: string) => {
      for (const [key, blank] of untouched.current) {
        const fieldName = toRowPositionKey(key, form.state.values)
        if (only !== undefined && only !== fieldName) continue
        untouched.current.delete(key)
        if (!fieldName) continue
        const held = getAuthoringFieldValue(form.state.values, fieldName)
        if (JSON.stringify(held) === blank)
          history.silently(() => canvasForm.setFieldValue(fieldName, undefined))
      }
    }
    /** Takes a step back or forward. A setting still open keeps the fields it was opened to show. */
    const step = (restore: () => void) => {
      restore()
      for (const [key, blank] of untouched.current) {
        const fieldName = toRowPositionKey(key, form.state.values)
        if (!fieldName) untouched.current.delete(key)
        else if ((getAuthoringFieldValue(form.state.values, fieldName) ?? undefined) === undefined)
          history.silently(() => canvasForm.setFieldValue(fieldName, JSON.parse(blank)))
      }
    }
    const toggleField = ({ fieldName, node, value }: CanvasField) => {
      if (expanded.has(fieldName)) dropUntouched(fieldName)
      else if (
        node.kind === 'GROUP' &&
        node.groupKind === 'OBJECT' &&
        (value === undefined || value === null)
      ) {
        const blank = createDefaultAuthoringObjectItem(node)
        // A merged map's fields join the box, where its own Remove takes them away.
        if (isMergedPart(node)) {
          canvasForm.setFieldValue(fieldName, blank)
          return
        }
        // Looking at a setting is not a step to undo.
        history.silently(() => canvasForm.setFieldValue(fieldName, blank))
        untouched.current.set(toRowIdKey(fieldName, form.state.values), JSON.stringify(blank))
      }
      toggleExpanded(fieldName)
    }
    const measure = (changes: NodeChangeset<AuthoringCanvasFlowNode>) => {
      const measured = changes
        .toArray()
        .flatMap((change) =>
          change.type === 'dimensions' && change.dimensions
            ? [[change.id, change.dimensions] as const]
            : []
        )
      if (measured.length) setSizes((current) => ({ ...current, ...Object.fromEntries(measured) }))
    }
    const reportFailure = (title: string) =>
      notifications.show({
        color: 'red',
        title,
        message: 'Your values are still here. Check your connection and try again.'
      })

    // While a new part is on its way, nothing may move the place it was asked for.
    const askRemoval = (pending: PendingRemoval) => {
      if (isBusy) return
      removalOpener.current =
        document.activeElement instanceof HTMLElement ? document.activeElement : null
      setRemoval(pending)
    }
    const moveRow = (place: NonNullable<CanvasRow['place']>, toIndex: number) => {
      const rows = getAuthoringFieldValue(form.state.values, place.list)
      if (Array.isArray(rows))
        canvasForm.setFieldValue(
          place.list,
          moveAndRenumberCollectionRows(rows, place.index, toIndex, place.orderPath)
        )
    }
    const build = (
      slot: CanvasSlot,
      kind?: string,
      shape?: Record<string, string>,
      pasted?: Record<string, unknown>
    ) => {
      const rows = getAuthoringFieldValue(form.state.values, slot.fieldName)
      return createCanvasPart({
        convex,
        kind,
        pasted,
        queryClient,
        rowCount: Array.isArray(rows) ? rows.length : 0,
        shape,
        slot,
        systemId
      })
    }
    const change = async (failure: string, apply: () => Promise<string>) => {
      if (isBusy) return
      setIsBusy(true)
      try {
        const id = await history.group(apply)
        setSelectedId(id)
        setFocus({ nodeId: id })
      } catch (error) {
        if (error instanceof CanvasListFullError) {
          notifications.show({
            color: 'yellow',
            title: 'Nothing was added',
            message: errorMessage(error)
          })
        } else reportFailure(failure)
      } finally {
        setIsBusy(false)
      }
    }
    /** Opens a part just added. What was open stays open: an only entry is no longer the only one. */
    const opened = (id: string) => {
      const open = graph
        .flatMap((node) => node.rows)
        .flatMap((entry) => (entry.toggle?.open ? [entry.toggle.fieldName] : []))
      setExpanded((keys) => new Set([...keys, ...[...open, id].map(getOpenKey)]))
      return id
    }
    /** Adds a new part of `kind`, or `pasted` in its place. */
    const add = (
      row: CanvasRow,
      slot: CanvasSlot,
      kind?: string,
      pasted?: Record<string, unknown>
    ) =>
      change('The part was not added', async () => {
        const { result } = row
        if (!result) {
          return opened(
            attachCanvasPart(canvasForm, slot, await build(slot, kind, undefined, pasted))
          )
        }

        let list = result.join(kind)
        if (!list) {
          const blocks = result.grow()
          const records = blocks ?? result.records
          const record = await build(records, blocks ? undefined : result.code)
          attachCanvasPart(canvasForm, records, record)
          list = buildAuthoringCanvasGraph({
            model: await resolveCurrent(),
            openAll: true,
            recordModels,
            rootKindLabel,
            values: form.state.values
          })
            .flatMap((node) => node.rows)
            .find((candidate) => candidate.id === row.id)
            ?.result?.join(kind)
        }
        if (!list) throw new Error('No record accepts the new effect.')
        return opened(
          attachCanvasPart(canvasForm, list, await build(list, kind, undefined, pasted))
        )
      })
    const copy = (node: CanvasNode) => {
      setCopied({
        mapId: node.entry!.slot.group.childMapId,
        kind: node.kind,
        title: node.title,
        value: getAuthoringFieldValue(form.state.values, node.id)
      })
      notifications.show({
        title: `Copied ${node.title}`,
        message: 'Paste it from any + that takes this kind of entry.'
      })
    }
    // The copy goes right after its original, in the same list.
    const duplicate = (node: CanvasNode) =>
      change('The copy was not added', async () => {
        const { index, slot } = node.entry!
        const value = getAuthoringFieldValue(form.state.values, node.id)
        return opened(
          attachCanvasPart(canvasForm, slot, cloneAuthoringGroupValue(value, index + 2), index + 1)
        )
      })
    const addShaped = ({ result }: CanvasRow, shape: Record<string, string>) =>
      change('The part was not added', async () => {
        const { records, code } = result!
        return opened(attachCanvasPart(canvasForm, records, await build(records, code, shape)))
      })
    // A new effect leaves the record it shares, so that the setting does not reach the others.
    const split = (node: CanvasNode, field: CanvasField) =>
      change('The setting was not added', async () => {
        const { index, list, listOrderPath, result, soleChoice, ...holder } = node.sharedRecord!
        const { code, recordId, records } = result?.fieldNames.includes(field.fieldName)
          ? { ...result, code: undefined }
          : holder
        const held = getAuthoringFieldValue(form.state.values, list)
        const effects: unknown[] = Array.isArray(held) ? held : []
        const relative = (fieldName: string) => fieldName.slice(recordId.length + 1)
        // The effect keeps what its record already says; only the new setting tells the two apart.
        const source = getAuthoringFieldValue(form.state.values, recordId)
        const own = ['id', 'order', relative(list).split(/[.[]/)[0]]
        const kept = Object.fromEntries(
          Object.entries(isRecord(source) ? source : {}).filter(([key]) => !own.includes(key))
        )
        let record = setAuthoringFieldValue(
          // Its record goes on holding the others: what is taken over is a copy, with ids of its own.
          {
            ...(await build(records, code)),
            ...(cloneAuthoringGroupValue(kept, 0) as typeof kept)
          },
          relative(list),
          [effects[index]]
        )
        if (soleChoice) {
          record = setAuthoringFieldValue(record, relative(soleChoice.fieldName), soleChoice.value)
        }
        removeCanvasPart(canvasForm, {
          fieldName: list,
          rowIndex: index,
          orderPath: listOrderPath,
          restores: effects.length === 2 ? soleChoice : undefined
        })
        const id = attachCanvasPart(canvasForm, records, record)
        const fieldName = `${id}.${relative(field.fieldName)}`
        if (field.node.kind === 'GROUP' && field.node.groupKind === 'OBJECT') {
          canvasForm.setFieldValue(fieldName, createDefaultAuthoringObjectItem(field.node))
        }
        setExpanded((keys) => new Set([...keys, fieldName, getRevealKey(fieldName)]))
        return `${id}.${relative(list)}[0]`
      })
    const resolveCurrent = () =>
      fetchNodeRuntimeResolve(queryClient, {
        mapId: model.mapId,
        systemId,
        values: toResolvedNodeValues(form.state.values)
      })

    // Opens every closed definition on the way to a node.
    const reveal = (all: readonly CanvasNode[], nodeIds: readonly string[]) => {
      const keys: string[] = []
      for (const nodeId of nodeIds) {
        for (let id: string | undefined = nodeId; id !== undefined;) {
          keys.push(getOpenKey(id))
          id = all.find((node) => node.id === id)?.parentId
        }
      }
      setExpanded((current) => new Set([...current, ...keys]))
    }
    const flip = (
      keys: Set<string>,
      { fieldName, holds = [], open }: NonNullable<CanvasRow['toggle']>
    ) => {
      if (open) for (const held of [fieldName, ...holds]) keys.delete(getOpenKey(held))
      else keys.delete(getShutKey(fieldName))
      return keys.add(open ? getShutKey(fieldName) : getOpenKey(fieldName))
    }
    const toggleRow = (toggle: NonNullable<CanvasRow['toggle']>) => {
      setExpanded((current) => flip(new Set(current), toggle))
      // Brings the box that was just shown into view.
      if (!toggle.open) setFocus({ nodeId: toggle.holds?.[0] ?? toggle.fieldName })
    }
    /** Names a list's entries in the outline, or takes them and what they show away again. */
    const toggleEntries = (list: CanvasNode) =>
      setExpanded((current) => {
        const next = new Set(current)
        if (!listsCanvasEntries(list, current)) return next.add(getOpenKey(list.id))
        next.delete(getOpenKey(list.id))
        for (const { toggle } of list.rows) if (toggle?.open) flip(next, toggle)
        return next
      })

    const { validationIssues } = useAuthoringSession()
    // Publication refused the values: the first thing it named is brought into view.
    useEffect(() => {
      const [issue] = validationIssues
      if (!issue) return
      const whole = buildAuthoringCanvasGraph({
        model,
        openAll: true,
        recordModels,
        rootKindLabel,
        values
      })
      const fieldName = toAuthoringFieldName(undefined, issue.path)
      const box = locateRefusedBox(whole, fieldName)
      // A refused field says so itself: its box is opened to it and it is given the focus.
      const place = box ? undefined : locateCanvasField(whole, fieldName)
      const target = box ?? place?.node
      if (!target) return
      reveal(whole, [target.id])
      if (place?.field)
        setExpanded((keys) => new Set([...keys, ...getGroupKeysHolding(place.node, fieldName)]))
      setSelectedId(target.id)
      setFocus({ nodeId: target.id, fieldName: place?.field ? fieldName : undefined })
    }, [validationIssues])

    // Fields that are not on screen have no validators, so the node map itself says what is missing.
    const activate = async () => {
      setIsBusy(true)
      try {
        dropUntouched()
        const current = toResolvedNodeValues(form.state.values)
        const currentModel = await resolveCurrent()
        const stillMissing = listMissing(currentModel, current)
        const [first] = stillMissing
        setFailedNames(() => stillMissing.map((entry) => entry.fieldName))
        const currentGraph = buildAuthoringCanvasGraph({
          model: currentModel,
          openAll: true,
          recordModels,
          rootKindLabel,
          values: current
        })
        if (!first) {
          const refused = findRepeatedRecord(currentGraph, current)
          setAsksRepeated(Boolean(refused))
          if (!refused) {
            await form.handleSubmit()
            return
          }
          reveal(currentGraph, [refused.nodeId])
          setSelectedId(refused.nodeId)
          setFocus({ nodeId: refused.nodeId })
          return
        }
        // Open every grouped field that hides something still empty.
        const hiding = listMissing(currentModel, current).flatMap((entry) => {
          const place = locateCanvasField(currentGraph, entry.fieldName)
          if (!place?.field) return []
          const { field, node } = place
          const opensItself = field.node.kind === 'GROUP' || field.node.type === 'RICH_TEXT'
          return [
            ...getGroupKeysHolding(node, field.fieldName),
            ...(opensItself ? [field.fieldName] : [])
          ]
        })
        setExpanded((keys) => new Set([...keys, ...hiding]))
        reveal(
          currentGraph,
          stillMissing.flatMap(
            (entry) => locateCanvasField(currentGraph, entry.fieldName)?.node.id ?? []
          )
        )
        const place = locateCanvasField(currentGraph, first.fieldName)
        if (!place) return
        const { node } = place
        setSelectedId(node.id)
        setFocus({ nodeId: node.id, fieldName: first.fieldName })
      } catch {
        reportFailure('The changes could not be checked')
      } finally {
        setIsBusy(false)
      }
    }

    const nodesById = new Map(graph.map((node) => [node.id, node]))
    const followedIds = new Set(graph.map((node) => node.parentId))
    // Read once for the whole tree, instead of once for each row and box.
    const ledToBy = new Map<string, string[]>()
    for (const { id, parentId, parentRow } of graph) {
      if (parentId === undefined) continue
      const key = `${parentId} ${parentRow}`
      ledToBy.set(key, [...(ledToBy.get(key) ?? []), id])
    }
    const missingIn = new Map<string, typeof missing>()
    for (const entry of missing) {
      const id = locateCanvasField(graph, entry.fieldName)?.node.id
      if (id !== undefined) missingIn.set(id, [...(missingIn.get(id) ?? []), entry])
    }
    // A node is named by the result it follows, which shared settings in between do not change.
    const parentTitleOf = (node: CanvasNode): string | undefined => {
      const parent = node.parentId === undefined ? undefined : nodesById.get(node.parentId)
      if (!parent) return undefined
      if (parent.isShared) return parentTitleOf(parent)
      const row = parent.rows.find((candidate) => candidate.id === node.parentRow)
      return row?.result?.code === undefined ? parent.title : row.label
    }
    // Read from the live values, so the message leaves as soon as the two differ.
    const repeated = asksRepeated ? findRepeatedRecord(graph, values) : undefined
    const refusals = new Map(
      validationIssues
        .flatMap((issue) => {
          const box = locateRefusedBox(graph, toAuthoringFieldName(undefined, issue.path))
          return box ? [[box.id, issue.message] as const] : []
        })
        .reverse()
    )
    const flowNodes: AuthoringCanvasFlowNode[] = graph.map((node) => {
      const nodeRemoval = node.removal
      // A box asks for its empty fields once the author has moved on past it, or tried to activate.
      const isAsking = followedIds.has(node.id) || failedNames.size > 0
      const nodeMissing = (missingIn.get(node.id) ?? []).filter(
        (entry) => isAsking || entry.invalid
      )
      const hasOpenField =
        node.isDetail ||
        node.blocks.some((block) => block.fields.some((field) => expanded.has(field.fieldName)))
      const fields = (
        <MissingFieldMarking value={isAsking ? failedNames : null}>
          <AuthoringCanvasFields
            form={form}
            expanded={expanded}
            guard={guard}
            missing={nodeMissing}
            node={node}
            onOpenShared={(recordId) => {
              setExpanded((keys) => new Set([...keys, `${SHARED}${recordId}`]))
              setSelectedId(recordId)
              setFocus({ nodeId: recordId })
            }}
            onSplit={(field) => void split(node, field)}
            onRemove={({ fieldName, label }) =>
              askRemoval({ title: label, target: { fieldName }, nextSelectedId: node.id })
            }
            onToggle={toggleExpanded}
            onToggleField={toggleField}
            systemId={systemId}
          />
        </MissingFieldMarking>
      )
      const resultList = sharedResultList(node.rows)
      const rows = node.rows.map((row, rowIndex) => {
        const menuKey = `${node.id} ${row.id}`
        const { choice, slot, toggle } = row
        const rowRemoval = row.removal
        const leadsTo = ledToBy.get(`${node.id} ${row.id}`) ?? []
        return {
          id: row.id,
          label: row.label,
          value: row.value,
          description: row.description,
          fieldNames: row.fieldNames,
          connected: row.connected,
          unlisted: row.unlisted,
          place: row.place,
          join: row.join,
          plain: row.plain,
          missing: markRow(
            nodeMissing,
            { toggle, fieldNames: row.fieldNames.filter((name) => name !== resultList) },
            failedNames
          ),
          open: toggle?.open,
          onToggle: toggle && (() => toggleRow(toggle)),
          onJump:
            isMobile && (toggle || leadsTo.length)
              ? () => {
                  // A closed row is opened on the way, and shows its box first.
                  const shown = toggle && !toggle.open
                  if (shown) toggleRow(toggle)
                  const [first, ...rest] = shown ? [toggle.holds?.[0] ?? toggle.fieldName] : leadsTo
                  // Several parts are shown where they stand in the list, to pick from.
                  setTrail(rest.length ? [] : [...trail, node.id])
                  setSelectedId(rest.length ? undefined : first)
                  setOutlineSpot(first)
                }
              : undefined,
          onRemove:
            rowRemoval &&
            (() => askRemoval({ title: row.label, target: rowRemoval, nextSelectedId: node.id })),
          // Once chosen, the choice is changed on the box it opens.
          control:
            choice && !toggle ? (
              <AuthoringCanvasChoiceMenu
                disabled={guard.blocked}
                field={choice}
                onChoose={(nextValue) =>
                  guard.request({
                    commit: () => canvasForm.setFieldValue(choice.fieldName, nextValue),
                    fieldName: choice.fieldName,
                    label: choice.node.label,
                    nextValue
                  })
                }
              />
            ) : slot ? (
              <AuthoringCanvasAddMenu
                disabled={isBusy || guard.blocked}
                // A result's effects go to whichever record takes their kind, known once picked.
                fullReason={
                  row.result ? undefined : getFullListReason(form.state.values, slot.fieldName)
                }
                label={row.result ? `Add to ${row.label}` : `Add ${row.label.toLocaleLowerCase()}`}
                onAdd={(chosen, kind) => void add(row, chosen, kind)}
                rowItem={row.plain ? slot.label : undefined}
                // Mid-box, a bare + would not say which of the box's lists it adds to.
                rowName={row.plain && rowIndex < node.rows.length - 1 ? row.label : undefined}
                paste={
                  copied && slot.group.childMapId === copied.mapId
                    ? { title: copied.title, kind: copied.kind }
                    : undefined
                }
                onPaste={(chosen) => {
                  const pasted = cloneAuthoringGroupValue(copied?.value, 0)
                  if (isRecord(pasted)) void add(row, chosen, copied?.kind, pasted)
                }}
                onOpenedChange={(opened) => setMenuId(opened ? menuKey : undefined)}
                onShape={(shape) => void addShaped(row, shape)}
                opened={menuId === menuKey}
                shapes={row.result?.shapes}
                sheetTitle={isMobile ? `Add to ${row.label}` : undefined}
                slots={[slot]}
                systemId={systemId}
              />
            ) : null
        }
      })

      return {
        id: node.id,
        type: 'authoring',
        position: positions.get(node.id) ?? { x: 0, y: 0 },
        width: hasOpenField ? CANVAS_NODE_OPEN_WIDTH : CANVAS_NODE_WIDTH,
        measured: sizes[node.id],
        zIndex: node.id === selectedId ? 1 : 0,
        data: {
          title: node.title,
          description: node.description,
          parentTitle: parentTitleOf(node),
          kind: node.kind,
          kindUnlisted: node.kindUnlisted,
          isRoot: node.parentId === undefined,
          isDetail: node.isDetail,
          rows,
          onMoveRow: guard.blocked || isBusy ? undefined : moveRow,
          missingResult: resultList
            ? markRow(nodeMissing, { fieldNames: [resultList] }, failedNames)
            : undefined,
          problem: repeated?.nodeId === node.id ? repeated.message : refusals.get(node.id),
          isSelected: node.id === selectedId || Boolean(menuId?.startsWith(`${node.id} `)),
          onSelect: () => setSelectedId(node.id),
          onCopy: node.entry && (() => copy(node)),
          onDuplicate:
            node.entry && !isBusy && !guard.blocked ? () => void duplicate(node) : undefined,
          onRemove: nodeRemoval
            ? () =>
                askRemoval({
                  title: node.title,
                  target: nodeRemoval,
                  nextSelectedId: node.parentId
                })
            : undefined,
          fields:
            node.blocks.every((block) => !block.fields.length) && node.rows.length ? null : fields
        }
      }
    })
    const flowData = new Map(flowNodes.map((node) => [node.id, node.data]))
    const flowEdges = graph.flatMap((node) =>
      node.parentId === undefined
        ? []
        : [
            {
              id: `edge:${node.id}`,
              source: node.parentId,
              target: node.id,
              focusable: false,
              sourceHandle: node.parentRow
            }
          ]
    )
    const deselectOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented) setSelectedId(undefined)
    }
    const isLocked = isBusy || guard.blocked || removal !== undefined
    const undo = isLocked || !history.canUndo ? undefined : () => step(history.undo)
    const redo = isLocked || !history.canRedo ? undefined : () => step(history.redo)
    // Listens on the window: after a click on the empty canvas nothing inside it has the focus.
    useEffect(() => {
      const onKeyDown = (event: globalThis.KeyboardEvent) => {
        if (event.defaultPrevented || !(event.ctrlKey || event.metaKey) || event.altKey) return
        // A field being typed in keeps its own undo and copy, and so does selected text.
        if (isTextEntry(event.target)) return
        const key = event.key.toLowerCase()
        const entry = graph.find((node) => node.id === selectedId && node.entry)
        if (key === 'z' || key === 'y') {
          event.preventDefault()
          if (key === 'z' && !event.shiftKey) undo?.()
          else redo?.()
        } else if (key === 'd' && entry && !isLocked) {
          event.preventDefault()
          void duplicate(entry)
        } else if (key === 'c' && entry && window.getSelection()?.isCollapsed !== false) {
          event.preventDefault()
          copy(entry)
        }
      }
      window.addEventListener('keydown', onKeyDown)
      return () => window.removeEventListener('keydown', onKeyDown)
    })

    return (
      <ShortRows value={{ systemId }}>
        <div ref={containerRef} className={styles.workspace}>
          <header className={styles.bar}>
            <h1 className={styles.barTitle}>
              <AuthoringCanvasText text={graph[0]?.title ?? ''} />
            </h1>
            <span className={styles.barKind}>{rootKindLabel}</span>
            <VisuallyHidden role='status'>
              {missing[0] && failedNames.has(missing[0].fieldName)
                ? `Not activated. ${missing[0].invalid ? 'Correct' : 'Fill in'} the highlighted fields, starting with ${missing[0].label}.`
                : repeated
                  ? `Not activated. ${repeated.message}`
                  : validationIssues[0]
                    ? `Not activated. ${validationIssues[0].message}`
                    : ''}
            </VisuallyHidden>
            <Tooltip label='Undo (Ctrl+Z)'>
              <ActionIcon
                type='button'
                variant='subtle'
                color='gray'
                size='lg'
                className={styles.barAction}
                aria-label='Undo'
                disabled={!undo}
                onClick={undo}
              >
                <Undo2 size={18} aria-hidden='true' />
              </ActionIcon>
            </Tooltip>
            <Tooltip label='Redo (Ctrl+Shift+Z)'>
              <ActionIcon
                type='button'
                variant='subtle'
                color='gray'
                size='lg'
                className={styles.barAction}
                aria-label='Redo'
                disabled={!redo}
                onClick={redo}
              >
                <Redo2 size={18} aria-hidden='true' />
              </ActionIcon>
            </Tooltip>
            <Button
              type='button'
              loading={isBusy}
              disabled={guard.blocked}
              onClick={() => void activate()}
            >
              Activate
            </Button>
          </header>
          {isMobile ? (
            <AuthoringCanvasOutline
              label={`${rootKindLabel} parts`}
              openId={selectedId}
              spot={outlineSpot}
              onClose={() => {
                setSelectedId(trail.at(-1))
                setTrail(trail.slice(0, -1))
              }}
              onSheet={setSheet}
              parts={listCanvasOutline(graph, expanded).map(({ depth, lead, node }) => {
                const row =
                  lead && flowData.get(lead.nodeId)?.rows.find(({ id }) => id === lead.row.id)
                const toggle = lead?.row.toggle
                const rowKey = lead ? `${lead.nodeId}>${lead.row.id}` : ''
                const openSheet = (id: string) => {
                  setTrail([])
                  setSelectedId(id)
                  setOutlineSpot(id)
                }
                // The caret is the round button of the row on the canvas, in the same state.
                const caret = toggle && { open: toggle.open, onToggle: () => toggleRow(toggle) }
                if (!node) {
                  const [first, ...rest] = toggle?.holds ?? (toggle ? [toggle.fieldName] : [])
                  return {
                    key: rowKey,
                    depth,
                    title: lead?.row.label ?? '',
                    summary: row?.value,
                    caret,
                    // A closed row that leads to one box opens it; another only shows its boxes.
                    onOpen: () => {
                      if (toggle) toggleRow(toggle)
                      if (first !== undefined && !rest.length && !toggle?.open) openSheet(first)
                    }
                  }
                }
                return {
                  key: toggle ? rowKey : node.id,
                  id: node.id,
                  depth,
                  data: flowData.get(node.id)!,
                  title: flowData.get(node.id)!.title,
                  summary: row?.value,
                  caret:
                    caret ??
                    (node.isList && node.rows.some((entry) => entry.toggle)
                      ? {
                          open: listsCanvasEntries(node, expanded),
                          onToggle: () => toggleEntries(node)
                        }
                      : undefined),
                  onOpen: () => openSheet(node.id)
                }
              })}
            />
          ) : (
            <div className={styles.canvas} onKeyDown={deselectOnEscape}>
              <ReactFlow
                aria-label={`${rootKindLabel} parts`}
                nodes={flowNodes}
                edges={flowEdges}
                nodeTypes={nodeTypes}
                forceColorMode={colorScheme}
                onInit={setFlow}
                onNodesChange={measure}
                minZoom={0.25}
                maxZoom={1.5}
                nodesDraggable={false}
                nodesConnectable={false}
                nodesFocusable={false}
                edgesFocusable={false}
                elementsSelectable={false}
                deleteKeyCode={null}
                onMoveStart={(event) => {
                  // Only the author's own panning; the view also moves when the tree is rearranged.
                  if (event) setMenuId(undefined)
                }}
                onPaneClick={() => {
                  setMenuId(undefined)
                  setSelectedId(undefined)
                }}
                // Also what gives the nodes pointer events.
                onNodeClick={(_, node) => setSelectedId(node.id)}
              >
                <Background variant={BackgroundVariant.Dots} gap={22} size={1.5} />
                <Controls showInteractive={false} />
                <AuthoringCanvasZoom />
              </ReactFlow>
            </div>
          )}
          <Modal
            centered
            returnFocus={false}
            opened={removal !== undefined}
            onClose={() => setRemoval(undefined)}
            title={`Remove ${removal?.title}?`}
          >
            <Text size='sm'>This discards its values and every part attached to it.</Text>
            <Group justify='flex-end' mt='md'>
              <Button type='button' variant='default' onClick={() => setRemoval(undefined)}>
                Cancel
              </Button>
              <Button
                type='button'
                color='red'
                onClick={() => {
                  if (!removal) return
                  const { nextSelectedId, target } = removal
                  removeCanvasPart(canvasForm, target)
                  // A removed row drops its own open keys; a removed object has to be told.
                  if (target.rowIndex === undefined)
                    setExpanded(
                      (keys) =>
                        new Set([...keys].filter((key) => !isSameOrInside(key, target.fieldName)))
                    )
                  removalOpener.current = null
                  setRemoval(undefined)
                  setSelectedId(nextSelectedId)
                  if (nextSelectedId !== undefined) setFocus({ nodeId: nextSelectedId })
                }}
              >
                Remove
              </Button>
            </Group>
          </Modal>
          <StructuralChangeConfirmationModal guard={guard} />
        </div>
      </ShortRows>
    )
  }
})

/** Drawn again only when what it is drawn from changes, not with every keystroke above it. */
const AuthoringCanvasDrawing = memo(AuthoringCanvasTree)

function listMissing(
  model: NodeRuntimeResolveResponseDto,
  values: FormValues
): MissingRequiredField[] {
  return [
    ...findMissingRequiredFields(
      model.steps.flatMap((step) => step.sections),
      values,
      undefined,
      model
    )
  ]
}

function findFocusElement(container: HTMLElement | null, { fieldName, nodeId }: CanvasFocus) {
  const node = container?.querySelector<HTMLElement>(`[data-canvas-node="${nodeId}"]`)
  if (!node || !fieldName) return node

  const controls = [...node.querySelectorAll<HTMLInputElement>('input, textarea')]
  const index = controls.findIndex((control) => control.name === fieldName)
  if (index >= 0) {
    // A select keeps the field name on a hidden input that follows the control the author uses.
    return controls
      .slice(0, index + 1)
      .filter((control) => control.type !== 'hidden')
      .at(-1)
  }
  const row =
    [...node.querySelectorAll<HTMLElement>('[data-field-name]')].find((candidate) =>
      isSameOrInside(fieldName, candidate.dataset.fieldName ?? '')
    ) ??
    [...node.querySelectorAll<HTMLElement>('[data-row-fields]')].find((candidate) =>
      candidate.dataset.rowFields?.split(' ').includes(fieldName)
    )
  return row?.querySelector<HTMLElement>('[contenteditable="true"], button') ?? node
}

/** Every id held anywhere in a value. */
function collectIds(value: unknown, ids = new Set<string>()): ReadonlySet<string> {
  if (Array.isArray(value)) value.forEach((entry) => collectIds(entry, ids))
  else if (isRecord(value)) {
    if (typeof value.id === 'string') ids.add(value.id)
    Object.values(value).forEach((entry) => collectIds(entry, ids))
  }
  return ids
}

/** New ids on every render would make each blank record a new query. */
function withoutIds(value: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(value).flatMap(([key, entry]) =>
      key === 'id' ? [] : [[key, Array.isArray(entry) ? entry.map(strip) : strip(entry)]]
    )
  )
}

const strip = (entry: unknown) => (isRecord(entry) ? withoutIds(entry) : entry)

function isInside(element: HTMLElement, container: HTMLElement | null) {
  if (!container) return false
  const inner = element.getBoundingClientRect()
  const outer = container.getBoundingClientRect()
  return (
    inner.top >= outer.top &&
    inner.bottom <= outer.bottom &&
    inner.left >= outer.left &&
    inner.right <= outer.right
  )
}

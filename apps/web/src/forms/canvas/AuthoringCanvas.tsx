import {
  memo,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent
} from 'react'
import { useStore } from '@tanstack/react-form'
import { useQueries } from '@tanstack/react-query'
import {
  ActionIcon,
  Button,
  Group,
  Menu,
  Modal,
  Text,
  Tooltip,
  useComputedColorScheme,
  VisuallyHidden
} from '@mantine/core'
import { Background, BackgroundVariant, Controls, ReactFlow } from '@xyflow/react'
import { Ellipsis, Lock, Redo2, Undo2 } from 'lucide-react'
import '@xyflow/react/style.css'
import type { NodeRuntimeResolveResponseDto } from '@artificer-toolkit/schema/api/nodeRuntime'
import { expandNodeRuntimeResponse } from '@artificer-toolkit/schema/api/nodeRuntimeTransport'
import { getNodeRuntimeResolve } from '#app/data/nodeRuntime/queries'
import { withForm } from '../app-form/AppForm'
import {
  useAuthoringActions,
  useAuthoringSession,
  type AuthoringSubmitGate
} from '../layout/AuthoringFormContext'
import { ActivateAction, AuthoringMenuItems, DuplicateAction } from '../layout/Actions/Actions'
import { SaveState } from '../layout/Header/SaveState'
import { useBreakpoints } from '#app/ui/hooks/useBreakpoints'
import { AuthoringCanvasIssues } from './AuthoringCanvasIssues'
import { AuthoringCanvasScreen } from './AuthoringCanvasScreen'
import { listCanvasScreenPath } from './canvasScreenPath'
import { useCanvasScreenHistory } from './useCanvasScreenHistory'
import { toResolvedNodeValues } from '../node-map/nodeFormUtils'
import { describeIssuePath } from '../rendering/authoringIssueLabel'
import { MissingFieldMarking } from '../rendering/missingFieldMarking'
import { ShortRows } from '../rendering/shortRows'
import { StructuralChangeConfirmationModal } from '../rendering/StructuralChangeConfirmationModal'
import { cloneAuthoringGroupValue } from '../rendering/authoringCollectionValues'
import { createDefaultAuthoringObjectItem } from '../rendering/authoringNodeDefaults'
import { useStructuralChangeGuard } from '../rendering/useStructuralChangeGuard'
import { getAuthoringFieldValue, parseAuthoringFieldName } from '../utils/pathUtils'
import { isRecord } from '../utils/valueGuards'
import {
  findMissingRequiredFields,
  type MissingRequiredField
} from '../validation/authoringProgress'
import { AuthoringCanvasAddMenu } from './AuthoringCanvasAddMenu'
import { CanvasOpenMenu } from './canvasOpenMenu'
import { AuthoringCanvasZoom } from './AuthoringCanvasZoom'
import { AuthoringCanvasChoiceMenu } from './AuthoringCanvasChoiceMenu'
import { AuthoringCanvasFields } from './AuthoringCanvasFields'
import { buildAuthoringCanvasGraph } from './authoringCanvasGraph'
import {
  findRepeatedRecord,
  getFullListReason,
  locateRefusedBox,
  takesDuplicate,
  isMergedPart,
  locateCanvasField,
  markRow,
  getOpenKey,
  getShutKey,
  isSameOrInside,
  sharedResultList,
  type CanvasField,
  type CanvasForm,
  type CanvasNode,
  type CanvasRow,
  type CanvasSlot
} from './authoringCanvasModel'
import { CANVAS_NODE_OPEN_WIDTH, CANVAS_NODE_WIDTH } from './authoringCanvasLayout'
import { AuthoringCanvasNode } from './AuthoringCanvasNode'
import type { AuthoringCanvasFlowNode, AuthoringCanvasNodeData } from './authoringCanvasNode.types'
import { getKeysOpening } from './canvasFieldGroups'
import { holdCanvasPlace } from './canvasCarry'
import { changesOneValue, useCanvasHistory } from './useCanvasHistory'
import { useCanvasParts } from './useCanvasParts'
import { useCanvasRefusals } from './useCanvasRefusals'
import { useCanvasShortcuts } from './useCanvasShortcuts'
import { useCanvasView } from './useCanvasView'
import { listSelectionLines } from './canvasSelectionLines'
import { toRowIdKey, toRowPositionKey } from '../utils/rowStableKeys'
import { clearUntouchedBlanks } from './untouchedBlanks'
import { useRowStableKeys } from './useRowStableKeys'
import { createDefaultCanvasPart, withoutIds } from './createCanvasPart'
import { AuthoringCanvasText } from './AuthoringCanvasText'
import * as styles from './AuthoringCanvas.css'

type FormValues = Record<string, unknown>

type AuthoringCanvasProps = {
  model: NodeRuntimeResolveResponseDto
  /** What the root node is, such as "Spell". */
  rootKindLabel: string
  systemId: string
  /**
   * Transitional: the canvas draws its own title and Activate. Inside the authoring layout the
   * header has both, and reaches the canvas through its submit gate.
   */
  standalone?: boolean
  /** What is open to begin with, by row id. */
  openAtFirst?: ReadonlySet<string>
  /** The box a phone shows to begin with, by row id. */
  screenAtFirst?: string
  /** Changes to the guided steps, while the record can be written that way. */
  onGuided?: () => void
}

const nodeTypes = { authoring: AuthoringCanvasNode }

/** Marks a record whose shared settings were asked for. */
const SHARED = 'shared:'

/** A second view of an authored form: the same node map and form state, edited as a tree. */
export const AuthoringCanvas = withForm({
  defaultValues: {} as FormValues,
  props: {} as AuthoringCanvasProps,
  render: function AuthoringCanvas({
    form,
    model,
    onGuided,
    openAtFirst,
    rootKindLabel,
    screenAtFirst,
    standalone,
    systemId
  }) {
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
        onGuided={onGuided}
        openAtFirst={openAtFirst}
        rootKindLabel={rootKindLabel}
        screenAtFirst={screenAtFirst}
        standalone={standalone}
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
    onGuided,
    openAtFirst,
    rootKindLabel,
    screenAtFirst,
    standalone,
    systemId,
    values,
    fieldMeta
  }) {
    const canvasForm: CanvasForm = form
    // A locked record is read on the canvas: nothing on it adds, removes, moves or changes a part.
    const { mode, readOnly = false, validationIssues } = useAuthoringSession()
    const guard = useStructuralChangeGuard({ form, rootMapId: model.mapId, rootSystemId: systemId })
    /**
     * Settings opened while empty, by row id, each with the blank it was given to show its fields.
     * Left as it was, a blank is taken away again, and no step of the history keeps one.
     */
    const untouched = useRef(new Map<string, string>())
    const withoutUntouched = (kept: Record<string, unknown>) =>
      clearUntouchedBlanks(kept, untouched.current).values
    const history = useCanvasHistory(form, withoutUntouched)
    // A blank is not the author's doing: no step of the history, and nothing to save.
    const writeBlank = (fieldName: string, value: unknown) =>
      history.silently(() => canvasForm.setFieldValue(fieldName, value, { dontUpdateMeta: true }))
    const colorScheme = useComputedColorScheme('dark')
    const { isMobile } = useBreakpoints()
    const containerRef = useRef<HTMLDivElement>(null)
    /** The box a phone shows as its screen. */
    const [screen, setScreen] = useState<HTMLElement | null>(null)
    const readValues = () => form.state.values
    const [expanded, setExpanded, open] = useRowStableKeys(values, readValues, openAtFirst)
    const [selection, setSelection] = useRowStableKeys(
      values,
      readValues,
      screenAtFirst === undefined ? undefined : new Set([screenAtFirst])
    )
    /** The boxes a phone came through to its screen, to stay among when the screen's own box goes. */
    const [way, setWay] = useRowStableKeys(values, readValues)
    const [selectedId] = selection
    const setSelectedId = (id: string | undefined) =>
      setSelection(() => (id === undefined ? [] : [id]))
    const [menuId, setMenuId] = useState<string>()
    const openMenu = useMemo(() => ({ openKey: menuId, setOpenKey: setMenuId }), [menuId])
    const [failedNames, setFailedNames] = useRowStableKeys(values, readValues)
    const refused = useCanvasRefusals(readValues, values)
    const [asksRepeated, setAsksRepeated] = useState(false)
    const [listsIssues, setListsIssues] = useState(false)
    // A refusal opens the list beside the canvas. On a phone the list would lie over the field the
    // refusal leads to, so there it waits to be opened.
    const listFailure = () => {
      if (!isMobile) setListsIssues(true)
    }

    // The tree is read again only when what it is read from changes: selecting a box, or opening a
    // menu on one, leaves every box as it was, and none of them is drawn again.
    const savedValues = form.options.defaultValues
    const drawn = useMemo(
      () => ({
        editedFieldNames: new Set(
          Object.entries(fieldMeta).flatMap(([name, meta]) => (meta?.isDirty ? [name] : []))
        ),
        expanded,
        model,
        openedRecords: new Set(
          [...expanded].flatMap((key) => (key.startsWith(SHARED) ? [key.slice(SHARED.length)] : []))
        ),
        rootKindLabel,
        savedIds: collectIds(savedValues),
        values
      }),
      [expanded, fieldMeta, model, rootKindLabel, savedValues, values]
    )
    // Which results a list can hold comes from resolving a blank record of its own.
    const unread = useMemo(() => buildAuthoringCanvasGraph(drawn), [drawn])
    const blankSlots = [
      ...new Map(listResultSlots(unread).map((slot) => [blankKey(slot), slot])).values()
    ]
    const blankModels = useQueries({
      queries: blankSlots.map((slot) => ({
        ...getNodeRuntimeResolve({
          mapId: slot.group.childMapId,
          systemId,
          values: withoutIds(createDefaultCanvasPart(slot, 0)),
          parentValues: slot.holderKind
        }),
        select: expandNodeRuntimeResponse
      })),
      // The same list for as long as no blank record resolves anew.
      combine: readResolvedModels
    })
    const recordModels = useMemo(() => {
      const slots = listResultSlots(unread)
      const keys = [...new Set(slots.map(blankKey))]
      return new Map(
        slots.flatMap((slot) => {
          const data = blankModels[keys.indexOf(blankKey(slot))]
          return data ? [[slot.fieldName, data] as const] : []
        })
      )
    }, [blankModels, unread])
    // Without one there is nothing more to read into the tree.
    const graph = useMemo(
      () => (recordModels.size ? buildAuthoringCanvasGraph({ ...drawn, recordModels }) : unread),
      [drawn, recordModels, unread]
    )
    const missing = useMemo(() => listMissing(model, values), [model, values])
    const nodesById = useMemo(() => new Map(graph.map((node) => [node.id, node])), [graph])
    const { measure, positions, setFlow, setFocus, sizes } = useCanvasView({
      container: containerRef,
      form: canvasForm,
      graph,
      screen,
      selectedId
    })
    // A phone shows one box at a time: the selected one, and the record's own when none is.
    const screenPath = useMemo(
      () => (isMobile ? listCanvasScreenPath(nodesById, selectedId, way) : []),
      [isMobile, nodesById, selectedId, way]
    )
    const screenId = screenPath.at(-1)?.id
    useEffect(() => {
      const ids = screenPath.map((node) => node.id)
      if (ids.length && ids.join() !== [...way].join()) setWay(() => ids)
    }, [screenPath])
    useCanvasScreenHistory(Math.max(screenPath.length - 1, 0), (depth) =>
      setSelectedId(screenPath[depth]?.id)
    )

    const toggleExpanded = (key: string) =>
      setExpanded((current) => {
        const next = new Set(current)
        if (!next.delete(key)) next.add(key)
        return next
      })
    /** Takes away the blanks still as they were written, and names the settings they were under. */
    const dropUntouched = (only?: string) => {
      const { cleared } = clearUntouchedBlanks(form.state.values, untouched.current, only)
      for (const key of [...untouched.current.keys()]) {
        const fieldName = toRowPositionKey(key, form.state.values)
        if (!fieldName || only === undefined || isSameOrInside(fieldName, only))
          untouched.current.delete(key)
      }
      for (const fieldName of cleared) writeBlank(fieldName, undefined)
      return cleared
    }
    // What draws in the canvas's place, the form on a phone or the guided steps, is given no blank.
    const latestDropUntouched = useRef(dropUntouched)
    useEffect(() => {
      latestDropUntouched.current = dropUntouched
    })
    useEffect(() => () => void latestDropUntouched.current(), [])
    /** Takes a step back or forward. A setting still open keeps the fields it was opened to show. */
    const step = (restore: () => void) => {
      restore()
      for (const [key, blank] of untouched.current) {
        const fieldName = toRowPositionKey(key, form.state.values)
        if (!fieldName) untouched.current.delete(key)
        else if ((getAuthoringFieldValue(form.state.values, fieldName) ?? undefined) === undefined)
          writeBlank(fieldName, JSON.parse(blank))
      }
    }
    const toggleField = ({ fieldName, node, value }: CanvasField) => {
      if (expanded.has(fieldName)) dropUntouched(fieldName)
      else if (
        node.kind === 'GROUP' &&
        node.groupKind === 'OBJECT' &&
        (value === undefined || value === null)
      ) {
        // There is nothing to read in a setting a locked record leaves empty.
        if (readOnly) return
        const blank = createDefaultAuthoringObjectItem(node)
        // A merged map's fields join the box, where its own Remove takes them away.
        if (isMergedPart(node)) {
          canvasForm.setFieldValue(fieldName, blank)
          return
        }
        // Looking at a setting is not a step to undo.
        writeBlank(fieldName, blank)
        untouched.current.set(toRowIdKey(fieldName, form.state.values), JSON.stringify(blank))
      }
      toggleExpanded(fieldName)
    }
    const {
      add,
      addShaped,
      askRemoval,
      cancelRemoval,
      confirmRemoval,
      copied,
      copy,
      duplicate,
      isBusy,
      moveRow,
      removal,
      reportFailure,
      resolveCurrent,
      setIsBusy,
      split,
      whenArrived
    } = useCanvasParts({
      form: canvasForm,
      graph,
      group: history.group,
      model,
      recordModels,
      rootKindLabel,
      setExpanded,
      show: (id) => {
        setSelectedId(id)
        if (id !== undefined) setFocus({ nodeId: id })
      },
      systemId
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

    /** Where a value is with everything open: the box publication refused, or the field's own. */
    const locate = (whole: readonly CanvasNode[], fieldName: string, refused: boolean) => {
      const box = refused ? locateRefusedBox(whole, fieldName) : undefined
      // A refused field says so itself: its box is opened to it and it is given the focus.
      const place = box ? undefined : locateCanvasField(whole, fieldName)
      const node = box ?? place?.node
      return node && { field: place?.field, node }
    }
    /** Opens the way to a value and brings it into view. */
    const show = (whole: readonly CanvasNode[], fieldName: string, refused: boolean) => {
      const place = locate(whole, fieldName, refused)
      if (!place) return
      const { field, node } = place
      reveal(whole, [node.id])
      if (field) {
        setExpanded(
          (current) => new Set([...current, ...getKeysOpening(node, field, fieldName)])
        )
      }
      setSelectedId(node.id)
      setFocus({ nodeId: node.id, fieldName: field ? fieldName : undefined })
    }
    const openWhole = () =>
      buildAuthoringCanvasGraph({ model, openAll: true, recordModels, rootKindLabel, values })

    // Publication refused the values: the first thing it named is brought into view. Settling one
    // refusal of several leaves the author where they are.
    const ledTo = useRef(validationIssues)
    useEffect(() => {
      const isNew = validationIssues.some((issue) => !ledTo.current.includes(issue))
      ledTo.current = validationIssues
      if (!isNew || !refused[0]) return
      listFailure()
      show(openWhole(), refused[0].fieldName, true)
    }, [validationIssues])

    /**
     * Settles the values before they are saved or activated. A draft only loses the blanks written
     * to show an empty setting, which closes again. An activation also needs nothing to be missing:
     * fields that are not on screen have no validators, so the node map itself says what is.
     */
    const settle: AuthoringSubmitGate = async (submit) => {
      // A part on its way from the server is added first, and saved with the rest.
      const arriving = whenArrived()
      if (arriving) {
        await arriving
        return latestSettle.current(submit)
      }
      if (readOnly || isBusy || guard.blocked) return false
      setIsBusy(true)
      try {
        const dropped = dropUntouched()
        if (submit === 'draft') {
          if (dropped.length)
            setExpanded((keys) => new Set([...keys].filter((key) => !dropped.includes(key))))
          // Saving a new record draws a new canvas at its own address, which goes on from here.
          if (mode === 'create')
            holdCanvasPlace({
              open: new Set([...open].filter((key) => !dropped.includes(key))),
              screen: screenId === undefined ? undefined : toRowIdKey(screenId, form.state.values)
            })
          return true
        }
        const current = toResolvedNodeValues(form.state.values)
        const currentModel = await resolveCurrent()
        const stillMissing = listMissing(currentModel, current)
        const [first] = stillMissing
        setFailedNames(() => stillMissing.map((entry) => entry.fieldName))
        if (first) listFailure()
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
          if (!refused) return true
          listFailure()
          reveal(currentGraph, [refused.nodeId])
          setSelectedId(refused.nodeId)
          setFocus({ nodeId: refused.nodeId })
          return false
        }
        // Open every grouped field that hides something still empty.
        const hiding = listMissing(currentModel, current).flatMap((entry) => {
          const place = locateCanvasField(currentGraph, entry.fieldName)
          return place?.field ? getKeysOpening(place.node, place.field, entry.fieldName) : []
        })
        setExpanded((keys) => new Set([...keys, ...hiding]))
        reveal(
          currentGraph,
          stillMissing.flatMap(
            (entry) => locateCanvasField(currentGraph, entry.fieldName)?.node.id ?? []
          )
        )
        const place = locateCanvasField(currentGraph, first.fieldName)
        if (!place) return false
        const { node } = place
        setSelectedId(node.id)
        setFocus({ nodeId: node.id, fieldName: first.fieldName })
        return false
      } catch {
        reportFailure('The changes could not be checked')
        return false
      } finally {
        setIsBusy(false)
      }
    }
    // The layout's Save Draft and Activate come through the gate, which always runs the latest check.
    const latestSettle = useRef(settle)
    useEffect(() => {
      latestSettle.current = settle
    })
    // Whatever draws in its place has read what it left by the time it is taken down.
    useEffect(() => () => holdCanvasPlace(undefined), [])
    const { setSubmitGate } = useAuthoringActions()
    useEffect(() => {
      setSubmitGate((submit) => latestSettle.current(submit))
      return () => setSubmitGate(undefined)
    }, [setSubmitGate])

    // Read from the live values, so the message leaves as soon as the two differ.
    const repeated = useMemo(
      () => (asksRepeated ? findRepeatedRecord(graph, values) : undefined),
      [asksRepeated, graph, values]
    )
    const isRefused =
      missing.some((entry) => failedNames.has(entry.fieldName)) ||
      Boolean(repeated) ||
      refused.length > 0
    // Every entry is named by its box with everything open, so it is only worked out to be read.
    const listIssues = () => {
      const whole = openWhole()
      return [
        ...missing.map(({ fieldName, invalid, label }) => ({
          key: fieldName,
          place: locate(whole, fieldName, false)?.node.title,
          // The field says what is wrong with it; the list says where it is.
          text: invalid ? `${label}: check the value` : label,
          onShow: () => show(openWhole(), fieldName, false)
        })),
        ...(repeated
          ? [
              {
                key: `repeated ${repeated.nodeId}`,
                place: nodesById.get(repeated.nodeId)?.title,
                text: repeated.message,
                onShow: () => {
                  setSelectedId(repeated.nodeId)
                  setFocus({ nodeId: repeated.nodeId })
                }
              }
            ]
          : []),
        ...refused.map(({ fieldName, message }, index) => {
          const place = locate(whole, fieldName, true)
          return {
            key: `refused ${index}`,
            place:
              describeIssuePath(model, parseAuthoringFieldName(fieldName)) || place?.node.title,
            text: message,
            // What no box holds is still read here.
            onShow: place ? () => show(openWhole(), fieldName, true) : undefined
          }
        })
      ]
    }
    // What a box does is read when it is done, so a box is not drawn again to be told of it.
    const acts = {
      add,
      addShaped,
      askRemoval,
      copy,
      duplicate,
      moveRow,
      setExpanded,
      setFocus,
      setSelectedId,
      split,
      toggleExpanded,
      toggleField,
      toggleRow
    }
    const latest = useRef(acts)
    useEffect(() => {
      latest.current = acts
    })
    const isFixed = readOnly || guard.blocked || isBusy
    /** Each box's contents, the same for as long as nothing it is drawn from has changed. */
    const flowData = useMemo(() => {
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
      // A box says everything publication refused about it, in the order it was told.
      const refusals = new Map<string, string>()
      for (const { fieldName, message } of refused) {
        const box = locateRefusedBox(graph, fieldName)
        if (box) refusals.set(box.id, [refusals.get(box.id), message].filter(Boolean).join(' '))
      }
      return new Map(
        graph.map((node) => {
          const nodeRemoval = readOnly ? undefined : node.removal
          // A box asks for its empty fields once the author has moved on past it, or tried to activate.
          const isAsking = followedIds.has(node.id) || failedNames.size > 0
          const nodeMissing = (missingIn.get(node.id) ?? []).filter(
            (entry) => isAsking || entry.invalid
          )
          const fields = (
            <MissingFieldMarking value={isAsking ? failedNames : null}>
              <AuthoringCanvasFields
                form={form}
                expanded={expanded}
                guard={guard}
                missing={nodeMissing}
                node={node}
                onOpenShared={(recordId) => {
                  latest.current.setExpanded((keys) => new Set([...keys, `${SHARED}${recordId}`]))
                  latest.current.setSelectedId(recordId)
                  latest.current.setFocus({ nodeId: recordId })
                }}
                onSplit={(field) => void latest.current.split(node, field)}
                readOnly={readOnly}
                onRemove={({ fieldName, label }) =>
                  latest.current.askRemoval({
                    title: label,
                    target: { fieldName },
                    nextSelectedId: node.id
                  })
                }
                onToggle={(key) => latest.current.toggleExpanded(key)}
                onToggleField={(field) => latest.current.toggleField(field)}
                systemId={systemId}
              />
            </MissingFieldMarking>
          )
          const resultList = sharedResultList(node.rows)
          // A row that only adds, or that nothing was set on, has nothing to say on a locked record.
          const shownRows = readOnly
            ? node.rows.filter(
                (row) =>
                  !row.plain && (row.connected || row.value || row.toggle || row.choice?.hasContent)
              )
            : node.rows
          const rows = shownRows.map((row, rowIndex) => {
            const menuKey = `${node.id} ${row.id}`
            const { choice, slot, toggle } = row
            const rowRemoval = readOnly ? undefined : row.removal
            const leadsTo = ledToBy.get(`${node.id} ${row.id}`) ?? []
            // The boxes the row shows, or would once it is opened.
            const held =
              toggle && !toggle.open
                ? toggle.holds?.length
                  ? toggle.holds
                  : [toggle.fieldName]
                : leadsTo
            return {
              id: row.id,
              label: row.label,
              value: row.value,
              description: row.description,
              fieldNames: row.fieldNames,
              connected: row.connected,
              unlisted: row.unlisted,
              unidentified: row.unidentified,
              place: row.place,
              join: row.join,
              plain: row.plain,
              missing: markRow(
                nodeMissing,
                { toggle, fieldNames: row.fieldNames.filter((name) => name !== resultList) },
                failedNames
              ),
              open: toggle?.open,
              onToggle: toggle && (() => latest.current.toggleRow(toggle)),
              // A row that is closed is opened on the way to its one box.
              jump:
                isMobile && held.length === 1
                  ? {
                      toId: held[0]!,
                      onGo: () => {
                        if (toggle && !toggle.open) latest.current.toggleRow(toggle)
                        latest.current.setSelectedId(held[0])
                      }
                    }
                  : undefined,
              parts:
                isMobile && leadsTo.length > 1
                  ? leadsTo.map((id) => ({
                      id,
                      title: nodesById.get(id)?.title ?? '',
                      onGo: () => latest.current.setSelectedId(id)
                    }))
                  : undefined,
              onRemove:
                rowRemoval &&
                (() =>
                  latest.current.askRemoval({
                    title: row.label,
                    target: rowRemoval,
                    nextSelectedId: node.id
                  })),
              // Once chosen, the choice is changed on the box it opens.
              control:
                choice && !toggle ? (
                  <AuthoringCanvasChoiceMenu
                    disabled={readOnly || guard.blocked}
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
                ) : slot && !readOnly ? (
                  <AuthoringCanvasAddMenu
                    disabled={isBusy || guard.blocked}
                    // A result's effects go to whichever record takes their kind, known once picked.
                    fullReason={
                      row.result ? undefined : getFullListReason(form.state.values, slot.fieldName)
                    }
                    label={
                      row.result ? `Add to ${row.label}` : `Add ${slot.label.toLocaleLowerCase()}`
                    }
                    onAdd={(chosen, kind) => void latest.current.add(row, chosen, kind)}
                    rowItem={row.plain ? slot.label : undefined}
                    // Mid-box, a bare + would not say which of the box's lists it adds to.
                    rowName={row.plain && rowIndex < shownRows.length - 1 ? row.label : undefined}
                    paste={
                      copied && slot.group.childMapId === copied.mapId
                        ? { title: copied.title, kind: copied.kind }
                        : undefined
                    }
                    onPaste={(chosen) => {
                      const pasted = cloneAuthoringGroupValue(copied?.value, 0)
                      if (isRecord(pasted))
                        void latest.current.add(row, chosen, copied?.kind, pasted)
                    }}
                    menuKey={menuKey}
                    onShape={(shape) => void latest.current.addShaped(row, shape)}
                    shapes={row.result?.shapes}
                    sheetTitle={isMobile ? `Add to ${row.label}` : undefined}
                    slots={[slot]}
                    systemId={systemId}
                  />
                ) : null
            }
          })

          const data: AuthoringCanvasNodeData = {
            title: node.title,
            description: node.description,
            parentTitle: parentTitleOf(node),
            kind: node.kind,
            kindUnlisted: node.kindUnlisted,
            isRoot: node.parentId === undefined,
            isDetail: node.isDetail,
            rows,
            onMoveRow: isFixed
              ? undefined
              : (place, toIndex) => latest.current.moveRow(place, toIndex),
            missingResult: resultList
              ? markRow(nodeMissing, { fieldNames: [resultList] }, failedNames)
              : undefined,
            problem: repeated?.nodeId === node.id ? repeated.message : refusals.get(node.id),
            onSelect: () => latest.current.setSelectedId(node.id),
            onCopy: node.entry && (() => latest.current.copy(node)),
            onDuplicate:
              takesDuplicate(node) && !isFixed
                ? () => void latest.current.duplicate(node)
                : undefined,
            onRemove: nodeRemoval
              ? () =>
                  latest.current.askRemoval({
                    title: node.title,
                    target: nodeRemoval,
                    nextSelectedId: node.parentId
                  })
              : undefined,
            fields:
              node.blocks.every((block) => !block.fields.length) && node.rows.length ? null : fields
          }
          return [node.id, data] as const
        })
      )
    }, [
      canvasForm,
      copied,
      expanded,
      failedNames,
      form,
      graph,
      guard,
      isBusy,
      isFixed,
      isMobile,
      missing,
      nodesById,
      readOnly,
      refused,
      repeated,
      systemId
    ])
    const flowNodes: AuthoringCanvasFlowNode[] = graph.map((node) => ({
      id: node.id,
      type: 'authoring',
      position: positions.get(node.id) ?? { x: 0, y: 0 },
      width:
        node.isDetail ||
        node.blocks.some((block) => block.fields.some((field) => expanded.has(field.fieldName)))
          ? CANVAS_NODE_OPEN_WIDTH
          : CANVAS_NODE_WIDTH,
      measured: sizes[node.id],
      zIndex: node.id === selectedId ? 1 : 0,
      // A box whose menu is open is marked as the one being worked on.
      selected: node.id === selectedId || Boolean(menuId?.startsWith(`${node.id} `)),
      data: flowData.get(node.id)!
    }))
    const selectionLines = listSelectionLines(graph, selectedId)
    const lines = graph.flatMap((node) =>
      node.parentId === undefined
        ? []
        : [
            {
              id: `edge:${node.id}`,
              source: node.parentId,
              target: node.id,
              focusable: false,
              sourceHandle: node.parentRow,
              className: selectionLines.has(node.id) ? styles.selectionLine : undefined
            }
          ]
    )
    // Later lines are drawn over earlier ones, so the selection's cross the rest on top.
    const flowEdges = [
      ...lines.filter((line) => !line.className),
      ...lines.filter((line) => line.className)
    ]
    const deselectOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented) setSelectedId(undefined)
    }
    const isLocked = readOnly || isBusy || guard.blocked || removal !== undefined
    const undo = isLocked || !history.canUndo ? undefined : () => step(history.undo)
    const redo = isLocked || !history.canRedo ? undefined : () => step(history.redo)
    const selectedEntry = graph.find((node) => node.id === selectedId && node.entry)
    useCanvasShortcuts({
      undo,
      redo,
      copy: selectedEntry && (() => copy(selectedEntry)),
      duplicate:
        selectedEntry && takesDuplicate(selectedEntry) && !isLocked
          ? () => void duplicate(selectedEntry)
          : undefined
    })

    const issueCount = missing.length + (repeated ? 1 : 0) + refused.length
    const refusal = (
      <VisuallyHidden role='status'>
        {missing[0] && failedNames.has(missing[0].fieldName)
          ? `Not activated. ${missing[0].invalid ? 'Correct' : 'Fill in'} the highlighted fields, starting with ${missing[0].label}.`
          : repeated
            ? `Not activated. ${repeated.message}`
            : refused[0]
              ? `Not activated. ${refused[0].message}`
              : ''}
      </VisuallyHidden>
    )
    const issues = (
      <AuthoringCanvasIssues
        count={issueCount}
        covers={isMobile}
        failed={isRefused}
        issues={listsIssues ? listIssues() : []}
        opened={listsIssues}
        onToggle={() => setListsIssues((lists) => !lists)}
      />
    )
    // Not disabled, which would take the focus off the one that was just used up.
    const undoButton = (
      <Tooltip label='Undo (Ctrl+Z)'>
        <ActionIcon
          type='button'
          variant='subtle'
          color='gray'
          size={isMobile ? 44 : 'lg'}
          className={styles.barAction}
          aria-label='Undo'
          aria-disabled={!undo}
          data-disabled={!undo || undefined}
          onClick={undo}
        >
          <Undo2 size={18} aria-hidden='true' />
        </ActionIcon>
      </Tooltip>
    )
    const activateButton = (
      <Button
        type='button'
        loading={isBusy}
        disabled={guard.blocked}
        onClick={async () => {
          if (await settle('activate')) await form.handleSubmit()
        }}
      >
        Activate
      </Button>
    )
    // A record without a name is called by its kind, which is then not said a second time.
    const isUnnamed = graph[0]?.title === rootKindLabel
    return (
      <ShortRows value={{ systemId }}>
        <CanvasOpenMenu value={openMenu}>
          <div ref={containerRef} className={styles.workspace} data-standalone={standalone}>
            {isMobile ? (
              <div className={styles.phoneBar}>
                <div className={styles.phoneBarName}>
                  <h1 className={styles.barTitle}>
                    <AuthoringCanvasText text={graph[0]?.title ?? ''} />
                  </h1>
                  <span className={styles.phoneBarState}>
                    {readOnly ? (
                      <>
                        <Lock size={12} aria-hidden='true' />
                        {isUnnamed ? 'Locked' : `Locked ${rootKindLabel.toLowerCase()}`}
                      </>
                    ) : isUnnamed ? null : (
                      rootKindLabel
                    )}
                    {standalone ? null : <SaveState />}
                  </span>
                </div>
                {readOnly ? null : refusal}
                {readOnly ? null : undoButton}
                {/* A locked record on its own has nothing to list. */}
                {readOnly && standalone ? null : (
                  <Menu position='bottom-end' withinPortal>
                    <Menu.Target>
                      <ActionIcon
                        type='button'
                        variant='subtle'
                        color='gray'
                        size={44}
                        aria-label='More actions'
                      >
                        <Ellipsis size={20} aria-hidden='true' />
                      </ActionIcon>
                    </Menu.Target>
                    <Menu.Dropdown>
                      {readOnly ? null : (
                        <Menu.Item
                          disabled={!redo}
                          leftSection={<Redo2 size={16} aria-hidden='true' />}
                          onClick={redo}
                        >
                          Redo
                        </Menu.Item>
                      )}
                      {standalone ? null : <AuthoringMenuItems onGuided={onGuided} />}
                    </Menu.Dropdown>
                  </Menu>
                )}
                {standalone ? (
                  readOnly ? null : (
                    activateButton
                  )
                ) : (
                  <>
                    <ActivateAction />
                    <DuplicateAction />
                  </>
                )}
              </div>
            ) : readOnly ? null : (
              // Nothing is undone or activated on a locked record.
              <div className={styles.bar}>
                {standalone ? (
                  <>
                    <h1 className={styles.barTitle}>
                      <AuthoringCanvasText text={graph[0]?.title ?? ''} />
                    </h1>
                    {isUnnamed ? null : <span className={styles.barKind}>{rootKindLabel}</span>}
                  </>
                ) : null}
                {issues}
                {refusal}
                {undoButton}
                <Tooltip label='Redo (Ctrl+Shift+Z)'>
                  <ActionIcon
                    type='button'
                    variant='subtle'
                    color='gray'
                    size='lg'
                    className={styles.barAction}
                    aria-label='Redo'
                    aria-disabled={!redo}
                    data-disabled={!redo || undefined}
                    onClick={redo}
                  >
                    <Redo2 size={18} aria-hidden='true' />
                  </ActionIcon>
                </Tooltip>
                {standalone ? activateButton : null}
              </div>
            )}
            {isMobile ? (
              <AuthoringCanvasScreen
                data={flowData.get(screenId ?? '')}
                onGo={setSelectedId}
                onScreen={setScreen}
                path={screenPath}
              >
                {/* The path has the line to itself while nothing is left to fill in. */}
                {readOnly || !issueCount ? null : issues}
              </AuthoringCanvasScreen>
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
              onClose={cancelRemoval}
              title={`Remove ${removal?.title}?`}
            >
              <Text size='sm'>This discards its values and every part attached to it.</Text>
              <Group justify='flex-end' mt='md'>
                <Button type='button' variant='default' onClick={cancelRemoval}>
                  Cancel
                </Button>
                <Button type='button' color='red' onClick={confirmRemoval}>
                  Remove
                </Button>
              </Group>
            </Modal>
            <StructuralChangeConfirmationModal guard={guard} />
          </div>
        </CanvasOpenMenu>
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

function listResultSlots(nodes: readonly CanvasNode[]): CanvasSlot[] {
  return nodes.flatMap((node) =>
    node.rows.flatMap((row) => {
      const slot = row.result?.records ?? row.slot
      return slot?.group.authoring.part?.applies ? [slot] : []
    })
  )
}

/** Holders of the same kind share a blank record, and so one query. */
const blankKey = (slot: CanvasSlot) => JSON.stringify([slot.group.childMapId, slot.holderKind])

const readResolvedModels = (results: readonly { data?: NodeRuntimeResolveResponseDto }[]) =>
  results.map((result) => result.data)

function collectIds(value: unknown, ids = new Set<string>()): ReadonlySet<string> {
  if (Array.isArray(value)) value.forEach((entry) => collectIds(entry, ids))
  else if (isRecord(value)) {
    if (typeof value.id === 'string') ids.add(value.id)
    Object.values(value).forEach((entry) => collectIds(entry, ids))
  }
  return ids
}

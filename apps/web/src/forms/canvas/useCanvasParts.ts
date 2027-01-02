import { useEffect, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { notifications } from '@mantine/notifications'
import { useConvex } from 'convex/react'
import type { NodeRuntimeResolveResponseDto } from '@artificer-toolkit/schema/api/nodeRuntime'
import { fetchNodeRuntimeResolve } from '#app/data/nodeRuntime/queries'
import { errorMessage } from '#app/lib/errorMessage'
import { toResolvedNodeValues } from '../node-map/nodeFormUtils'
import { moveAndRenumberCollectionRows } from '../rendering/collectionOrdering'
import { cloneAuthoringGroupValue } from '../rendering/authoringCollectionValues'
import { createDefaultAuthoringObjectItem } from '../rendering/authoringNodeDefaults'
import { getAuthoringFieldValue, setAuthoringFieldValue } from '../utils/pathUtils'
import { isRecord } from '../utils/valueGuards'
import { buildAuthoringCanvasGraph } from './authoringCanvasGraph'
import {
  attachCanvasPart,
  CanvasListFullError,
  draftCanvasForm,
  getOpenKey,
  isSameOrInside,
  removeCanvasPart,
  type CanvasField,
  type CanvasForm,
  type CanvasNode,
  type CanvasRemoval,
  type CanvasRow,
  type CanvasSlot
} from './authoringCanvasModel'
import { getRevealKey } from './canvasFieldGroups'
import { createCanvasPart } from './createCanvasPart'

type PendingRemoval = {
  title: string
  target: CanvasRemoval
  nextSelectedId?: string
}

/**
 * What changes the tree's shape: adding, pasting, duplicating, splitting off, reordering and
 * removing parts. One change runs at a time, as one step of the history, and while a new part is
 * on its way from the server nothing else may move the place it was asked for.
 */
export function useCanvasParts({
  form,
  graph,
  group,
  model,
  recordModels,
  rootKindLabel,
  setExpanded,
  show,
  systemId
}: {
  form: CanvasForm
  graph: readonly CanvasNode[]
  /** Runs a change as one step of the history. */
  group: (apply: () => Promise<string>) => Promise<string>
  model: NodeRuntimeResolveResponseDto
  recordModels: ReadonlyMap<string, NodeRuntimeResolveResponseDto>
  rootKindLabel: string
  setExpanded: (update: (keys: ReadonlySet<string>) => Iterable<string>) => void
  /** Selects a box and brings it into view, or clears the selection. */
  show: (id: string | undefined) => void
  systemId: string
}) {
  const convex = useConvex()
  const queryClient = useQueryClient()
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
  /** Whether a change is on its way, and who waits for the canvas to have drawn what it brings. */
  const arrival = useRef<{ isDue: boolean; waiting: (() => void)[] }>({
    isDue: false,
    waiting: []
  }).current
  useEffect(() => {
    if (!isBusy) for (const arrived of arrival.waiting.splice(0)) arrived()
  }, [isBusy])
  /** Settles once the change on its way has been drawn, or is nothing when none is. */
  const whenArrived = () =>
    arrival.isDue ? new Promise<void>((resolve) => arrival.waiting.push(resolve)) : undefined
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
      form.setFieldValue(
        place.list,
        moveAndRenumberCollectionRows(rows, place.index, toIndex, place.orderPath)
      )
  }
  const build = (
    slot: CanvasSlot,
    kind?: string,
    shape?: Record<string, string>,
    pasted?: Record<string, unknown>,
    values = form.state.values
  ) => {
    const rows = getAuthoringFieldValue(values, slot.fieldName)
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
    arrival.isDue = true
    try {
      const id = await group(apply)
      show(id)
    } catch (error) {
      if (error instanceof CanvasListFullError) {
        notifications.show({
          color: 'yellow',
          title: 'Nothing was added',
          message: errorMessage(error)
        })
      } else reportFailure(failure)
    } finally {
      arrival.isDue = false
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
  const add = (row: CanvasRow, slot: CanvasSlot, kind?: string, pasted?: Record<string, unknown>) =>
    change('The part was not added', async () => {
      const { result } = row
      if (!result) {
        return opened(attachCanvasPart(form, slot, await build(slot, kind, undefined, pasted)))
      }

      const joined = result.join(kind)
      if (joined) {
        return opened(attachCanvasPart(form, joined, await build(joined, kind, undefined, pasted)))
      }

      // No record takes the effect yet. Where its new record puts it is worked out on a draft, so
      // that the form gets both or, when a request fails, neither.
      const blocks = result.grow()
      const records = blocks ?? result.records
      const record = await build(records, blocks ? undefined : result.code)
      const draft = draftCanvasForm(form.state.values)
      attachCanvasPart(draft, records, record)
      const list = buildAuthoringCanvasGraph({
        model: await resolve(draft.state.values),
        openAll: true,
        recordModels,
        rootKindLabel,
        values: draft.state.values
      })
        .flatMap((node) => node.rows)
        .find((candidate) => candidate.id === row.id)
        ?.result?.join(kind)
      if (!list) throw new Error('No record accepts the new effect.')
      const effect = await build(list, kind, undefined, pasted, draft.state.values)
      attachCanvasPart(form, records, record)
      return opened(attachCanvasPart(form, list, effect))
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
        attachCanvasPart(form, slot, cloneAuthoringGroupValue(value, index + 2), index + 1)
      )
    })
  const addShaped = ({ result }: CanvasRow, shape: Record<string, string>) =>
    change('The part was not added', async () => {
      const { records, code } = result!
      return opened(attachCanvasPart(form, records, await build(records, code, shape)))
    })
  // A new effect leaves the record it shares, so that the setting does not reach the others.
  const split = (node: CanvasNode, field: CanvasField) =>
    change('The setting was not added', async () => {
      const { index, list, listOrderPath, result, soleChoice, ...holder } = node.sharedRecord!
      const { code, recordId, records } = result?.fieldNames.includes(field.fieldName)
        ? { ...result, code: undefined }
        : holder
      // Asked for first: what the author goes on to change meanwhile is read after it, and kept.
      const blank = await build(records, code)
      const held = getAuthoringFieldValue(form.state.values, list)
      const effects: unknown[] = Array.isArray(held) ? held : []
      const relative = (fieldName: string) => fieldName.slice(recordId.length + 1)
      // The effect keeps what its record already says; only the new setting tells the two apart.
      const source = getAuthoringFieldValue(form.state.values, recordId)
      const own = ['id', 'order', relative(list).split(/[.[]/)[0]]
      const kept = Object.fromEntries(
        Object.entries(isRecord(source) ? source : {}).filter(([key]) => !own.includes(key))
      )
      // Its record goes on holding the others: what is taken over is a copy, with ids of its own.
      const copied = cloneAuthoringGroupValue(kept, 0)
      let record = setAuthoringFieldValue(
        { ...blank, ...(isRecord(copied) ? copied : {}) },
        relative(list),
        [effects[index]]
      )
      if (soleChoice) {
        record = setAuthoringFieldValue(record, relative(soleChoice.fieldName), soleChoice.value)
      }
      removeCanvasPart(form, {
        fieldName: list,
        rowIndex: index,
        orderPath: listOrderPath,
        restores: effects.length === 2 ? soleChoice : undefined
      })
      const id = attachCanvasPart(form, records, record)
      const fieldName = `${id}.${relative(field.fieldName)}`
      if (field.node.kind === 'GROUP' && field.node.groupKind === 'OBJECT') {
        form.setFieldValue(fieldName, createDefaultAuthoringObjectItem(field.node))
      }
      setExpanded((keys) => new Set([...keys, fieldName, getRevealKey(fieldName)]))
      return `${id}.${relative(list)}[0]`
    })
  const resolve = (values: Record<string, unknown>) =>
    fetchNodeRuntimeResolve(queryClient, {
      mapId: model.mapId,
      systemId,
      values: toResolvedNodeValues(values)
    })
  const resolveCurrent = () => resolve(form.state.values)

  const confirmRemoval = () => {
    if (!removal) return
    const { nextSelectedId, target } = removal
    removeCanvasPart(form, target)
    // A removed row drops its own open keys; a removed object has to be told.
    if (target.rowIndex === undefined)
      setExpanded(
        (keys) => new Set([...keys].filter((key) => !isSameOrInside(key, target.fieldName)))
      )
    removalOpener.current = null
    setRemoval(undefined)
    show(nextSelectedId)
  }

  return {
    add,
    addShaped,
    askRemoval,
    cancelRemoval: () => setRemoval(undefined),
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
  }
}

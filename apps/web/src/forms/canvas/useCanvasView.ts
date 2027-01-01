import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import type { NodeChangeset, ReactFlowInstance } from '@xyflow/react'
import { isSameOrInside, type CanvasForm, type CanvasNode } from './authoringCanvasModel'
import {
  layoutAuthoringCanvas,
  type CanvasPosition,
  type CanvasSize
} from './authoringCanvasLayout'
import type { AuthoringCanvasFlowNode } from './authoringCanvasNode.types'

/** A box to bring into view, and the field in it to give the focus to. */
type CanvasFocus = { nodeId: string; fieldName?: string }

/**
 * Where the tree is drawn and what of it is in view: each box's measured size and place, the first
 * fit, the view kept still around the box being edited, and the box or field that was asked for
 * brought into view and given the focus, on the canvas or in a phone's sheet.
 */
export function useCanvasView({
  container,
  form,
  graph,
  selectedId,
  sheet
}: {
  container: RefObject<HTMLDivElement | null>
  form: CanvasForm
  graph: readonly CanvasNode[]
  selectedId: string | undefined
  /** The open part's sheet on a phone, which is drawn outside the workspace. */
  sheet: HTMLElement | null
}) {
  const [flow, setFlow] = useState<ReactFlowInstance<AuthoringCanvasFlowNode>>()
  const [sizes, setSizes] = useState<Record<string, CanvasSize>>({})
  const [focus, setFocus] = useState<CanvasFocus>()
  const handledFocus = useRef(focus)
  const hasFitted = useRef(false)
  const anchor = useRef<{ id: string; position: CanvasPosition }>(undefined)
  const isPointing = useRef(false)

  const positions = layoutAuthoringCanvas(graph, sizes)
  const isMeasured = graph.every((node) => sizes[node.id])
  const selectedPosition = selectedId === undefined ? undefined : positions.get(selectedId)

  useEffect(() => {
    if (!flow || !isMeasured || hasFitted.current) return
    hasFitted.current = true
    void flow.fitView({ minZoom: 0.65, maxZoom: 1, padding: 40 }).then(() => {
      // A tree too large to fit starts at its first box, not at its middle.
      const first = graph[0] && positions.get(graph[0].id)
      if (!first) return
      const { x, y, zoom } = flow.getViewport()
      const top = Math.min(...[...positions.values()].map((position) => position.y))
      if (first.x * zoom + x >= 0 && top * zoom + y >= 0) return
      void flow.setViewport({ x: 40 - first.x * zoom, y: 40 - top * zoom, zoom })
    })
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

  // The canvas does not scroll, so the browser cannot bring a stop the keyboard reaches into view:
  // the view is moved by what the stop is short of it. A pointer only reaches what is in view.
  useEffect(() => {
    const workspace = container.current
    if (!flow || !workspace) return
    const onPointerDown = () => {
      isPointing.current = true
    }
    const onKeyDown = () => {
      isPointing.current = false
    }
    const bringIntoView = ({ target }: FocusEvent) => {
      if (!isPointing.current) moveViewOver(flow, target)
    }
    workspace.addEventListener('pointerdown', onPointerDown, true)
    workspace.addEventListener('keydown', onKeyDown, true)
    workspace.addEventListener('focusin', bringIntoView)
    return () => {
      workspace.removeEventListener('pointerdown', onPointerDown, true)
      workspace.removeEventListener('keydown', onKeyDown, true)
      workspace.removeEventListener('focusin', bringIntoView)
    }
  }, [container, flow])

  // Entering a box can rearrange the tree under the stop that was just reached.
  useEffect(() => {
    if (!flow || isPointing.current) return
    const frame = requestAnimationFrame(() => {
      const stop = document.activeElement
      if (container.current?.contains(stop)) moveViewOver(flow, stop)
    })
    return () => cancelAnimationFrame(frame)
  }, [container, flow, selectedId])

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
    form.validateField(focus.fieldName, 'blur')
  }, [form, focus, sheet])

  useEffect(() => {
    if (!flow || !focus || handledFocus.current === focus) return
    const position = positions.get(focus.nodeId)
    const size = sizes[focus.nodeId]
    if (!position || !size) return

    handledFocus.current = focus
    const element = findFocusElement(container.current, focus)
    element?.focus({ preventScroll: true })
    if (focus.fieldName) form.validateField(focus.fieldName, 'blur')
    if (element && isInside(element, container.current)) return

    // Not animated: the tree may still be rearranging around what was just opened or added.
    const y = position.y + Math.min(size.height / 2, 260)
    void flow.setCenter(position.x + size.width / 2, y, { zoom: Math.max(flow.getZoom(), 0.75) })
  }, [container, form, flow, focus, positions, sizes])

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

  return { measure, positions, setFlow, setFocus, sizes }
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

/** How far a span has to move to lie inside another with a margin, starting at its start if it cannot. */
/** Moves the view by what a stop in it lies outside it. */
function moveViewOver(flow: ReactFlowInstance<AuthoringCanvasFlowNode>, stop: unknown) {
  if (!(stop instanceof HTMLElement)) return
  const view = stop.closest('.react-flow')?.getBoundingClientRect()
  if (!view?.width) return
  const at = stop.getBoundingClientRect()
  const x = distanceOutside(at.left, at.right, view.left, view.right)
  const y = distanceOutside(at.top, at.bottom, view.top, view.bottom)
  if (!x && !y) return
  const viewport = flow.getViewport()
  void flow.setViewport({ ...viewport, x: viewport.x + x, y: viewport.y + y })
}

function distanceOutside(start: number, end: number, from: number, to: number) {
  const margin = 24
  if (start < from + margin) return from + margin - start
  return end > to - margin ? Math.max(to - margin - end, from + margin - start) : 0
}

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

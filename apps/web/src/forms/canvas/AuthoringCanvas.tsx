import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { useStore } from '@tanstack/react-form'
import { useQueryClient } from '@tanstack/react-query'
import { Button, Group, Modal, Text, useComputedColorScheme, VisuallyHidden } from '@mantine/core'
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
import '@xyflow/react/style.css'
import type { NodeRuntimeResolveResponseDto } from '@artificer-toolkit/schema/api/nodeRuntime'
import { fetchNodeRuntimeResolve } from '#app/data/nodeRuntime/queries'
import { withForm } from '../app-form/AppForm'
import { toResolvedNodeValues } from '../node-map/nodeFormUtils'
import { MissingFieldMarking } from '../rendering/missingFieldMarking'
import { StructuralChangeConfirmationModal } from '../rendering/StructuralChangeConfirmationModal'
import { useStructuralChangeGuard } from '../rendering/useStructuralChangeGuard'
import { getAuthoringFieldValue } from '../utils/pathUtils'
import {
  findMissingRequiredFields,
  type MissingRequiredField
} from '../validation/authoringProgress'
import { AuthoringCanvasAddMenu } from './AuthoringCanvasAddMenu'
import { AuthoringCanvasFields } from './AuthoringCanvasFields'
import {
  attachCanvasPart,
  buildAuthoringCanvasGraph,
  isSameOrInside,
  locateCanvasField,
  markSlots,
  removeCanvasPart,
  type CanvasForm,
  type CanvasNode,
  type CanvasSlot
} from './authoringCanvasGraph'
import {
  CANVAS_NODE_OPEN_WIDTH,
  CANVAS_NODE_WIDTH,
  layoutAuthoringCanvas,
  type CanvasPosition,
  type CanvasSize
} from './authoringCanvasLayout'
import { AuthoringCanvasNode } from './AuthoringCanvasNode'
import type { AuthoringCanvasFlowNode } from './authoringCanvasNode.types'
import { createCanvasPart } from './createCanvasPart'
import * as styles from './AuthoringCanvas.css'

type FormValues = Record<string, unknown>

type AuthoringCanvasProps = {
  model: NodeRuntimeResolveResponseDto
  /** What the root node is, such as "Spell". */
  rootKindLabel: string
  systemId: string
}

type CanvasFocus = { nodeId: string; fieldName?: string }
type CanvasRemoval = {
  title: string
  target: NonNullable<CanvasNode['removal']>
  nextSelectedId?: string
}

const nodeTypes = { authoring: AuthoringCanvasNode }
const ALL_FIELDS = 'all:'

/** A second view of an authored form: the same node map and form state, edited as a tree. */
export const AuthoringCanvas = withForm({
  defaultValues: {} as FormValues,
  props: {} as AuthoringCanvasProps,
  render: function AuthoringCanvas({ form, model, rootKindLabel, systemId }) {
    const canvasForm: CanvasForm = form
    const values = useStore(form.store, (state) => state.values)
    const fieldMeta = useStore(form.store, (state) => state.fieldMeta)
    const convex = useConvex()
    const queryClient = useQueryClient()
    const guard = useStructuralChangeGuard({ form, rootMapId: model.mapId, rootSystemId: systemId })
    const colorScheme = useComputedColorScheme('dark')
    const containerRef = useRef<HTMLDivElement>(null)
    const [flow, setFlow] = useState<ReactFlowInstance<AuthoringCanvasFlowNode>>()
    const [selectedId, setSelectedId] = useState<string>()
    const [menuId, setMenuId] = useState<string>()
    const [expanded, setExpanded] = useState<ReadonlySet<string>>(() => new Set())
    const [sizes, setSizes] = useState<Record<string, CanvasSize>>({})
    const [focus, setFocus] = useState<CanvasFocus>()
    const [removal, setRemoval] = useState<CanvasRemoval>()
    const [isBusy, setIsBusy] = useState(false)
    const [failedNames, setFailedNames] = useState<ReadonlySet<string>>(new Set())
    const handledFocus = useRef(focus)
    const hasFitted = useRef(false)
    const anchor = useRef<{ id: string; position: CanvasPosition }>(undefined)

    const graph = buildAuthoringCanvasGraph({ model, rootKindLabel, values })
    const positions = layoutAuthoringCanvas(graph, sizes)
    const missing = listMissing(model, values)
    const editedFieldNames = new Set(
      Object.entries(fieldMeta).flatMap(([name, meta]) => (meta?.isDirty ? [name] : []))
    )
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

    const add = async (slot: CanvasSlot, kind?: string) => {
      setIsBusy(true)
      try {
        const rows = getAuthoringFieldValue(values, slot.fieldName)
        const part = await createCanvasPart({
          convex,
          kind,
          queryClient,
          rowCount: Array.isArray(rows) ? rows.length : 0,
          slot,
          systemId
        })
        const id = attachCanvasPart(canvasForm, slot, part)
        setSelectedId(id)
        setFocus({ nodeId: id })
      } catch {
        reportFailure('The part was not added')
      } finally {
        setIsBusy(false)
      }
    }

    // Fields that are not on screen have no validators, so the node map itself says what is missing.
    const activate = async () => {
      setIsBusy(true)
      try {
        const current = toResolvedNodeValues(form.state.values)
        const currentModel = await fetchNodeRuntimeResolve(queryClient, {
          mapId: model.mapId,
          systemId,
          values: current
        })
        const stillMissing = listMissing(currentModel, current)
        const [first] = stillMissing
        setFailedNames(new Set(stillMissing.map((entry) => entry.fieldName)))
        if (!first) {
          await form.handleSubmit()
          return
        }

        const currentGraph = buildAuthoringCanvasGraph({
          model: currentModel,
          rootKindLabel,
          values: current
        })
        // Open every grouped field that hides something still empty.
        const hiding = listMissing(currentModel, current).flatMap((entry) => {
          const field = locateCanvasField(currentGraph, entry.fieldName)?.field
          return field && (field.node.kind === 'GROUP' || field.node.type === 'RICH_TEXT')
            ? [field.fieldName]
            : []
        })
        setExpanded((keys) => new Set([...keys, ...hiding]))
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

    const titles = new Map(graph.map((node) => [node.id, node.title]))
    const flowNodes: AuthoringCanvasFlowNode[] = graph.map((node) => {
      const nodeRemoval = node.removal
      const nodeMissing = missing.filter(
        (entry) => locateCanvasField(graph, entry.fieldName)?.node.id === node.id
      )
      const hasOpenField =
        node.isDetail ||
        node.blocks.some((block) => block.fields.some((field) => expanded.has(field.fieldName)))
      const [slot, ...otherSlots] = node.slots
      const hasNext = graph.some((other) => other.parentId === node.id && !other.isDetail)
      const emptyAdd =
        slot && !hasNext
          ? {
              label: otherSlots.length ? 'Add part' : `Add ${slot.label.toLocaleLowerCase()}`,
              disabled: isBusy || guard.blocked,
              missing: markSlots(nodeMissing, node.slots, failedNames),
              onOpen: () => {
                setSelectedId(node.id)
                setMenuId(node.id)
              }
            }
          : undefined

      return {
        id: node.id,
        type: 'authoring',
        position: positions.get(node.id) ?? { x: 0, y: 0 },
        width: hasOpenField ? CANVAS_NODE_OPEN_WIDTH : CANVAS_NODE_WIDTH,
        measured: sizes[node.id],
        zIndex: node.id === selectedId ? 1 : 0,
        data: {
          title: node.title,
          parentTitle: node.parentId === undefined ? undefined : titles.get(node.parentId),
          kind: node.kind,
          kindUnlisted: node.kindUnlisted,
          isRoot: node.parentId === undefined,
          isDetail: node.isDetail,
          emptyAdd,
          isSelected: node.id === selectedId || node.id === menuId,
          onSelect: () => setSelectedId(node.id),
          onRemove: nodeRemoval
            ? () =>
                setRemoval({
                  title: node.title,
                  target: nodeRemoval,
                  nextSelectedId: node.parentId
                })
            : undefined,
          fields: (
            <AuthoringCanvasFields
              form={form}
              editedFieldNames={editedFieldNames}
              expanded={expanded}
              guard={guard}
              missing={nodeMissing}
              node={node}
              onRemove={({ fieldName, label }) =>
                setRemoval({ title: label, target: { fieldName }, nextSelectedId: node.id })
              }
              onToggle={toggleExpanded}
              onToggleAll={() => toggleExpanded(`${ALL_FIELDS}${node.id}`)}
              showsAll={expanded.has(`${ALL_FIELDS}${node.id}`)}
              systemId={systemId}
            />
          ),
          addMenu: node.slots.length ? (
            <AuthoringCanvasAddMenu
              disabled={isBusy || guard.blocked}
              nodeTitle={node.title}
              onAdd={(slot, kind) => void add(slot, kind)}
              onOpenedChange={(opened) => setMenuId(opened ? node.id : undefined)}
              opened={menuId === node.id}
              slots={node.slots}
              systemId={systemId}
            />
          ) : null
        }
      }
    })
    const flowEdges = graph.flatMap((node) =>
      node.parentId === undefined
        ? []
        : [
            {
              id: `edge:${node.id}`,
              source: node.parentId,
              target: node.id,
              focusable: false,
              ...(node.isDetail && {
                sourceHandle: 'detail',
                targetHandle: 'detail',
                type: 'straight',
                className: styles.detailEdge
              })
            }
          ]
    )
    const deselectOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented) setSelectedId(undefined)
    }

    return (
      <MissingFieldMarking value={failedNames}>
        <div ref={containerRef} className={styles.workspace}>
          <header className={styles.bar}>
            <h1 className={styles.barTitle}>{graph[0]?.title}</h1>
            <span className={styles.barKind}>{rootKindLabel}</span>
            <VisuallyHidden role='status'>
              {missing[0] && failedNames.has(missing[0].fieldName)
                ? `Not activated. Fill in the highlighted fields, starting with ${missing[0].label}.`
                : ''}
            </VisuallyHidden>
            <Button
              type='button'
              loading={isBusy}
              disabled={guard.blocked}
              onClick={() => void activate()}
            >
              Activate
            </Button>
          </header>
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
            </ReactFlow>
          </div>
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
                  // Later rows move up, so what was open under this collection no longer matches.
                  setExpanded(
                    (keys) =>
                      new Set(
                        [...keys].filter(
                          (key) => !isSameOrInside(key.replace(ALL_FIELDS, ''), target.fieldName)
                        )
                      )
                  )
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
      </MissingFieldMarking>
    )
  }
})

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
  const row = [...node.querySelectorAll<HTMLElement>('[data-field-name]')].find((candidate) =>
    isSameOrInside(fieldName, candidate.dataset.fieldName ?? '')
  )
  return (
    row?.querySelector<HTMLElement>('[contenteditable="true"], button') ??
    node.querySelector<HTMLElement>('[data-add-menu]')
  )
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

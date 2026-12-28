import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { useStore } from '@tanstack/react-form'
import { Button, Group, Modal, Text, useComputedColorScheme } from '@mantine/core'
import { useReducedMotion } from '@mantine/hooks'
import { Controls, ReactFlow, type ReactFlowInstance } from '@xyflow/react'
import '@xyflow/react/style.css'
import type { NodeRuntimeResolveResponseDto } from '@artificer-toolkit/schema/api/nodeRuntime'
import { withForm } from '../app-form/AppForm'
import { StructuralChangeConfirmationModal } from '../rendering/StructuralChangeConfirmationModal'
import { useStructuralChangeGuard } from '../rendering/useStructuralChangeGuard'
import {
  attachCanvasPart,
  buildAuthoringCanvasGraph,
  canAttach,
  CANVAS_NODE_HEIGHT,
  CANVAS_NODE_WIDTH,
  getCanvasPalette,
  removeCanvasPart
} from './authoringCanvasGraph'
import { AuthoringCanvasInspector } from './AuthoringCanvasInspector'
import { AuthoringCanvasNode } from './AuthoringCanvasNode'
import type { AuthoringCanvasFlowNode } from './authoringCanvasNode.types'
import * as styles from './AuthoringCanvas.css'

type FormValues = Record<string, unknown>

type AuthoringCanvasProps = {
  model: NodeRuntimeResolveResponseDto
  /** What the root node is, such as "Spell". */
  rootKindLabel: string
  systemId: string
}

const nodeTypes = { authoring: AuthoringCanvasNode }

/** A second view of an authored form: the same node map and form state, drawn as a tree. */
export const AuthoringCanvas = withForm({
  defaultValues: {} as FormValues,
  props: {} as AuthoringCanvasProps,
  render: function AuthoringCanvas({ form, model, rootKindLabel, systemId }) {
    const values = useStore(form.store, (state) => state.values)
    const guard = useStructuralChangeGuard({ form, rootMapId: model.mapId, rootSystemId: systemId })
    const colorScheme = useComputedColorScheme('dark')
    const reducedMotion = useReducedMotion()
    const [selectedId, setSelectedId] = useState<string>()
    const [pickedKey, setPickedKey] = useState<string>()
    const [draggedKey, setDraggedKey] = useState<string>()
    const [focus, setFocus] = useState<{ id: string; target: 'node' | 'attach' }>()
    const [isConfirmingRemoval, setIsConfirmingRemoval] = useState(false)
    const [flow, setFlow] = useState<ReactFlowInstance<AuthoringCanvasFlowNode>>()
    const centeredFocus = useRef(focus)

    const graph = buildAuthoringCanvasGraph({ model, rootKindLabel, values })
    const selected = graph.find((node) => node.id === selectedId)
    const palette = getCanvasPalette(graph, selected?.id)
    const placingKey = draggedKey ?? pickedKey
    const placing = getCanvasPalette(graph, undefined).find((entry) => entry.key === placingKey)

    useEffect(() => {
      if (!flow || !focus || centeredFocus.current === focus) return
      const target = graph.find((node) => node.id === focus.id)
      if (!target) return

      centeredFocus.current = focus
      void flow.setCenter(
        target.position.x + CANVAS_NODE_WIDTH / 2,
        target.position.y + CANVAS_NODE_HEIGHT / 2,
        { zoom: flow.getZoom(), duration: reducedMotion ? 0 : 200 }
      )
    }, [flow, focus, graph, reducedMotion])

    const select = (id: string) => {
      setSelectedId(id)
      setFocus(undefined)
    }
    const stopPlacing = () => {
      setPickedKey(undefined)
      setDraggedKey(undefined)
    }
    const attach = (nodeId: string, key: string) => {
      const target = graph.find((node) => node.id === nodeId)
      stopPlacing()
      if (!target || guard.blocked) return

      const addedId = attachCanvasPart(form, target, key)
      if (addedId === undefined) return
      setSelectedId(addedId)
      setFocus({ id: addedId, target: 'node' })
    }
    const choose = (key: string, targetIds: readonly string[]) => {
      if (selected) {
        attach(selected.id, key)
        return
      }
      if (pickedKey === key) {
        stopPlacing()
        return
      }
      stopPlacing()
      setPickedKey(key)
      if (targetIds[0] !== undefined) setFocus({ id: targetIds[0], target: 'attach' })
    }
    const cancelOnEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      if (placingKey) stopPlacing()
      else setSelectedId(undefined)
    }

    const flowNodes: AuthoringCanvasFlowNode[] = graph.map((node) => ({
      id: node.id,
      type: 'authoring',
      position: node.position,
      width: CANVAS_NODE_WIDTH,
      height: CANVAS_NODE_HEIGHT,
      data: {
        title: node.title,
        kindLabel: node.kindLabel,
        isSelected: node.id === selected?.id,
        placing:
          placingKey && placing
            ? { label: placing.label, accepts: canAttach(node, placingKey) }
            : undefined,
        focusTarget: focus?.id === node.id ? focus.target : undefined,
        onSelect: select,
        onAttach: (id) => {
          if (placingKey) attach(id, placingKey)
        }
      }
    }))
    const flowEdges = graph.flatMap((node) =>
      node.parentId === undefined
        ? []
        : [{ id: `edge:${node.id}`, source: node.parentId, target: node.id, focusable: false }]
    )

    return (
      <div className={styles.workspace}>
        <section className={styles.palette} aria-label='Parts palette' onKeyDown={cancelOnEscape}>
          <h2 className={styles.heading}>{selected ? `Add to ${selected.title}` : 'Parts'}</h2>
          <Text size='xs' c='dimmed'>
            {selected
              ? 'Choose a part to add it, or drag it onto the canvas.'
              : 'Choose or drag a part to see where it can go.'}
          </Text>
          {selected ? (
            <Button
              type='button'
              size='compact-sm'
              variant='subtle'
              onClick={() => setSelectedId(undefined)}
            >
              Show all parts
            </Button>
          ) : null}
          <ul className={styles.paletteList}>
            {palette.map((entry) => {
              const owners = new Set(
                graph
                  .filter((node) => entry.targetIds.includes(node.id))
                  .map((node) => node.kindLabel)
              )
              return (
                <li key={entry.key}>
                  <button
                    type='button'
                    className={styles.paletteItem}
                    draggable
                    disabled={guard.blocked}
                    aria-pressed={selected ? undefined : pickedKey === entry.key}
                    onClick={() => choose(entry.key, entry.targetIds)}
                    onDragStart={(event) => {
                      event.dataTransfer.effectAllowed = 'copy'
                      event.dataTransfer.setData('text/plain', entry.label)
                      setPickedKey(undefined)
                      setDraggedKey(entry.key)
                    }}
                    onDragEnd={stopPlacing}
                  >
                    <span className={styles.nodeTitle}>{entry.label}</span>
                    <span className={styles.nodeKind}>{`On ${[...owners].join(', ')}`}</span>
                  </button>
                </li>
              )
            })}
          </ul>
          {palette.length === 0 ? (
            <Text size='sm' c='dimmed'>
              Nothing else can be added here.
            </Text>
          ) : null}
        </section>
        <div className={styles.canvas} onKeyDown={cancelOnEscape}>
          <p className={styles.status} role='status'>
            {placing
              ? `Placing ${placing.label}: ${placing.targetIds.length} ${placing.targetIds.length === 1 ? 'place accepts' : 'places accept'} it.${pickedKey ? ' Escape cancels.' : ''}`
              : ''}
          </p>
          <ReactFlow
            aria-label={`${rootKindLabel} parts`}
            nodes={flowNodes}
            edges={flowEdges}
            nodeTypes={nodeTypes}
            forceColorMode={colorScheme}
            onInit={setFlow}
            fitView
            fitViewOptions={{ minZoom: 0.75, maxZoom: 1 }}
            minZoom={0.25}
            nodesDraggable={false}
            nodesConnectable={false}
            nodesFocusable={false}
            edgesFocusable={false}
            elementsSelectable={false}
            deleteKeyCode={null}
            onPaneClick={() => {
              stopPlacing()
              setSelectedId(undefined)
            }}
            // Gives nodes pointer events; their own buttons handle the click.
            onNodeClick={(_, node) => (placingKey ? undefined : select(node.id))}
          >
            <Controls showInteractive={false} />
          </ReactFlow>
        </div>
        <section className={styles.inspector} aria-label='Part fields'>
          {selected ? (
            <AuthoringCanvasInspector
              key={selected.id}
              form={form}
              guard={guard}
              node={selected}
              onRemove={() => setIsConfirmingRemoval(true)}
              systemId={systemId}
            />
          ) : (
            <Text size='sm' c='dimmed'>
              Select a part on the canvas to edit its fields.
            </Text>
          )}
        </section>
        <Modal
          centered
          returnFocus={false}
          opened={isConfirmingRemoval}
          onClose={() => setIsConfirmingRemoval(false)}
          title={`Remove ${selected?.title}?`}
        >
          <Text size='sm'>This discards its values and every part attached to it.</Text>
          <Group justify='flex-end' mt='md'>
            <Button type='button' variant='default' onClick={() => setIsConfirmingRemoval(false)}>
              Cancel
            </Button>
            <Button
              type='button'
              color='red'
              onClick={() => {
                if (!selected) return
                removeCanvasPart(form, selected)
                setIsConfirmingRemoval(false)
                setSelectedId(selected.parentId)
                if (selected.parentId !== undefined) {
                  setFocus({ id: selected.parentId, target: 'node' })
                }
              }}
            >
              Remove
            </Button>
          </Group>
        </Modal>
        <StructuralChangeConfirmationModal guard={guard} />
      </div>
    )
  }
})

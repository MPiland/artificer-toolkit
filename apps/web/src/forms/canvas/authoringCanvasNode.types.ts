import type { Node } from '@xyflow/react'

export type AuthoringCanvasNodeData = {
  title: string
  kindLabel: string
  isSelected: boolean
  /** Set while a palette part is picked up or dragged. */
  placing?: { label: string; accepts: boolean }
  focusTarget?: 'node' | 'attach'
  onSelect: (id: string) => void
  onAttach: (id: string) => void
}

export type AuthoringCanvasFlowNode = Node<AuthoringCanvasNodeData, 'authoring'>

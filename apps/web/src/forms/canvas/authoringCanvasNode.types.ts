import type { ReactNode } from 'react'
import type { Node } from '@xyflow/react'

export type AuthoringCanvasNodeData = {
  title: string
  parentTitle?: string
  kind?: string
  kindUnlisted: boolean
  isRoot: boolean
  isSelected: boolean
  missingCount: number
  fields: ReactNode
  addMenu: ReactNode
  /** Present when the part can be removed. */
  onRemove?: () => void
  onSelect: () => void
}

export type AuthoringCanvasFlowNode = Node<AuthoringCanvasNodeData, 'authoring'>

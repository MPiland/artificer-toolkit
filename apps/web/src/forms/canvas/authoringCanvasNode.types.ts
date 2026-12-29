import type { ReactNode } from 'react'
import type { Node } from '@xyflow/react'

export type AuthoringCanvasNodeData = {
  title: string
  parentTitle?: string
  kind?: string
  kindUnlisted: boolean
  isRoot: boolean
  isSelected: boolean
  isDetail?: boolean
  /** A labelled way in, for a node that has nothing attached to it yet. */
  emptyAdd?: {
    label: string
    disabled: boolean
    missing?: 'to-fill' | 'failed'
    onOpen: () => void
  }
  fields: ReactNode
  addMenu: ReactNode
  /** Present when the part can be removed. */
  onRemove?: () => void
  onSelect: () => void
}

export type AuthoringCanvasFlowNode = Node<AuthoringCanvasNodeData, 'authoring'>

import type { ReactNode } from 'react'
import type { Node } from '@xyflow/react'

export type AuthoringCanvasNodeData = {
  title: string
  /** The help of what the title names. */
  description?: string
  parentTitle?: string
  kind?: string
  kindUnlisted: boolean
  isRoot: boolean
  isSelected: boolean
  isDetail?: boolean
  /** The lines other nodes connect to, each with what adds to it. */
  rows: readonly {
    id: string
    label: string
    description?: string
    fieldNames: readonly string[]
    connected: boolean
    unlisted?: boolean
    missing?: 'to-fill' | 'failed'
    control: ReactNode
  }[]
  /** Set while the result rows still have nothing between them, which any one of them fills. */
  missingResult?: 'to-fill' | 'failed'
  fields: ReactNode
  /** Present when the part can be removed. */
  onRemove?: () => void
  onSelect: () => void
}

export type AuthoringCanvasFlowNode = Node<AuthoringCanvasNodeData, 'authoring'>

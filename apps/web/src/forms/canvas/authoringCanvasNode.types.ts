import type { CanvasRow } from './authoringCanvasModel'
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
  isDetail?: boolean
  /** The lines other nodes connect to, each with what adds to it. */
  rows: readonly {
    id: string
    label: string
    description?: string
    fieldNames: readonly string[]
    value?: string
    connected: boolean
    unlisted?: boolean
    unidentified?: CanvasRow['unidentified']
    missing?: 'to-fill' | 'failed'
    control: ReactNode
    place?: CanvasRow['place']
    join?: CanvasRow['join']
    plain?: CanvasRow['plain']
    /** Set on an entry whose definition the row opens and closes. */
    open?: boolean
    onToggle?: () => void
    /** On a phone, where no boxes are drawn beside a row: goes to the one box the row leads to. */
    jump?: { toId: string; onGo: () => void }
    /** On a phone: the boxes the row shows when it leads to several, each gone to by itself. */
    parts?: readonly { id: string; title: string; onGo: () => void }[]
    onRemove?: () => void
  }[]
  /** Moves a row of an arranged list; absent while the form cannot be changed. */
  onMoveRow?: (place: NonNullable<CanvasRow['place']>, toIndex: number) => void
  /** Set while the result rows still have nothing between them, which any one of them fills. */
  missingResult?: 'to-fill' | 'failed'
  /** Why publication would refuse this box as it stands; set once activation was tried. */
  problem?: string
  fields: ReactNode
  /** Present on an entry of a list, which can be copied to paste where its kind fits. */
  onCopy?: () => void
  /** Present while a copy of the entry can be added after it. */
  onDuplicate?: () => void
  /** Present when the part can be removed. */
  onRemove?: () => void
  onSelect: () => void
}

export type AuthoringCanvasFlowNode = Node<AuthoringCanvasNodeData, 'authoring'>

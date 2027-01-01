import type { ReactNode } from 'react'

type ManualCollectionOrderingItem = {
  id: string
  label: string
}

export type ManualCollectionOrderingProviderProps = {
  children: ReactNode
  disabled: boolean
  enabled: boolean
  items: readonly ManualCollectionOrderingItem[]
  onMove: (fromIndex: number, toIndex: number) => void
}

export type ManualCollectionOrderingRowProps = ManualCollectionOrderingItem & {
  children: ReactNode
  disabled: boolean
  index: number
  /**
   * The row sits in a list item of its own. The item is then what moves: the drag
   * library moves a row among its siblings, and would take the row out of its item.
   */
  inListItem?: boolean
}

export type ManualCollectionOrderingContextValue = {
  instructionsId: string
}

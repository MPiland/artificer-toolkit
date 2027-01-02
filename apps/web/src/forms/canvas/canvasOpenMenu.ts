import { createContext } from 'react'

/**
 * Which row's list of what it can hold is open, by the box and row it adds to, and how another is
 * opened or all are closed. Read by each list beside the contents of its box, so that opening one
 * draws no box again.
 */
export const CanvasOpenMenu = createContext<{
  openKey: string | undefined
  setOpenKey: (key: string | undefined) => void
}>({ openKey: undefined, setOpenKey: () => undefined })

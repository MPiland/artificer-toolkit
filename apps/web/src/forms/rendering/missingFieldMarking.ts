import { createContext } from 'react'

/**
 * Set on a surface that marks its empty required fields itself: the names of those that were empty
 * when activation was refused, which show as errors, or null on a canvas box that does not ask
 * yet. Unset, as on the form, leaves marking to the field validators.
 */
export const MissingFieldMarking = createContext<ReadonlySet<string> | null | undefined>(undefined)

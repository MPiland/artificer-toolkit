import { createContext } from 'react'

/**
 * Set on a surface that marks its empty required fields as still to fill in: the names of those
 * that were empty when activation was refused, which show as errors instead. Unset, as on the
 * form or on a canvas box that does not ask yet, leaves marking to the field validators.
 */
export const MissingFieldMarking = createContext<ReadonlySet<string> | undefined>(undefined)

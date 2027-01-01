import { useState } from 'react'
import { toRowIdKey, toRowPositionKey } from '../utils/rowStableKeys'

/**
 * A set of keys holding field paths, such as what is open, that stays with its rows. Read and written
 * as positional keys; `current` reads the values as they are at the moment of writing.
 */
export function useRowStableKeys(
  values: Record<string, unknown>,
  current: () => Record<string, unknown>,
  /** Keys by row id to start with, as the third value returned gave them. */
  initial?: ReadonlySet<string>
) {
  const [stored, setStored] = useState<ReadonlySet<string>>(() => initial ?? new Set())
  const place = (keys: ReadonlySet<string>, at: Record<string, unknown>) =>
    new Set([...keys].flatMap((key) => toRowPositionKey(key, at) ?? []))
  const set = (update: (keys: ReadonlySet<string>) => Iterable<string>) =>
    setStored((keys) => {
      const at = current()
      return new Set([...update(place(keys, at))].map((key) => toRowIdKey(key, at)))
    })

  return [place(stored, values), set, stored] as const
}

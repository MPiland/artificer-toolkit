import { useState } from 'react'
import { toRowIdKey, toRowPositionKey } from '../utils/rowStableKeys'

/**
 * A set of keys holding field paths, such as what is open, that stays with its rows. Read and written
 * as positional keys; `current` reads the values as they are at the moment of writing.
 */
export function useRowStableKeys(
  values: Record<string, unknown>,
  current: () => Record<string, unknown>
) {
  const [stored, setStored] = useState<ReadonlySet<string>>(() => new Set())
  const place = (keys: ReadonlySet<string>, at: Record<string, unknown>) =>
    new Set([...keys].flatMap((key) => toRowPositionKey(key, at) ?? []))
  const set = (update: (keys: ReadonlySet<string>) => Iterable<string>) =>
    setStored((keys) => {
      const at = current()
      return new Set([...update(place(keys, at))].map((key) => toRowIdKey(key, at)))
    })

  return [place(stored, values), set] as const
}

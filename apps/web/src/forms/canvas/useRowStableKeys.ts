import { useMemo, useState } from 'react'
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
  const set = (update: (keys: ReadonlySet<string>) => Iterable<string>) =>
    setStored((keys) => {
      const at = current()
      return new Set([...update(place(keys, at))].map((key) => toRowIdKey(key, at)))
    })

  // The same set until a key or the rows move, so what is drawn from it is not drawn again for nothing.
  const placed = useMemo(() => place(stored, values), [stored, values])

  return [placed, set, stored] as const
}

const place = (keys: ReadonlySet<string>, at: Record<string, unknown>) =>
  new Set([...keys].flatMap((key) => toRowPositionKey(key, at) ?? []))

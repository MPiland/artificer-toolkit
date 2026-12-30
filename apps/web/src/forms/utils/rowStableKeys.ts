import { getAuthoringFieldValue } from './pathUtils'
import { isRecord } from './valueGuards'

// UI state such as what is open or selected is named by a field path, or by a key that holds one.
// A path names a list row by its position, which dragging or removing changes, so state is kept with
// each row named by its id and turned back into positions against the values on screen.

const FIELD_PATH = /[A-Za-z_]\w*(?:\.[A-Za-z_]\w*|\[(?:\d+|#[^\]]*)\])*/g

/** Names each row in a key's paths by its id. A row without one keeps its position. */
export function toRowIdKey(key: string, values: unknown): string {
  if (!isRecord(values)) return key
  return key.replace(FIELD_PATH, (path) =>
    path.replace(/\[(\d+)\]/g, (step, index: string, offset: number) => {
      const list = getAuthoringFieldValue(values, path.slice(0, offset))
      const row: unknown = Array.isArray(list) ? list[Number(index)] : undefined
      return isRecord(row) && typeof row.id === 'string' ? `[#${row.id}]` : step
    })
  )
}

/** The key as the values now place its rows, or nothing once a row it names is gone. */
export function toRowPositionKey(key: string, values: Record<string, unknown>): string | undefined {
  let gone = false
  const positioned = key.replace(FIELD_PATH, (path) => {
    let resolved = path
    for (let start = resolved.indexOf('[#'); start >= 0; start = resolved.indexOf('[#')) {
      const end = resolved.indexOf(']', start)
      const id = resolved.slice(start + 2, end)
      const list = getAuthoringFieldValue(values, resolved.slice(0, start))
      const index = Array.isArray(list)
        ? list.findIndex((row) => isRecord(row) && row.id === id)
        : -1
      if (index < 0) {
        gone = true
        return path
      }
      resolved = `${resolved.slice(0, start)}[${index}]${resolved.slice(end + 1)}`
    }
    return resolved
  })
  return gone ? undefined : positioned
}

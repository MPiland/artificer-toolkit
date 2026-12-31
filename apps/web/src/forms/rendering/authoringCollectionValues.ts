import { isRecord } from '../utils/valueGuards'

/**
 * Copies a complete authored subtree while replacing every nested identity. A reference to an
 * identity inside the subtree follows the copy; a reference to anything outside it is kept.
 */
export function cloneAuthoringGroupValue(value: unknown, rootOrder: number): unknown {
  const copiedIds = new Map<string, string>()
  collectIds(value, copiedIds)
  return cloneValue(value, rootOrder, true, copiedIds)
}

function collectIds(value: unknown, copiedIds: Map<string, string>) {
  if (Array.isArray(value)) value.forEach((item) => collectIds(item, copiedIds))
  if (!isRecord(value)) return
  if (typeof value.id === 'string') copiedIds.set(value.id, crypto.randomUUID())
  Object.values(value).forEach((item) => collectIds(item, copiedIds))
}

function cloneValue(
  value: unknown,
  rootOrder: number,
  isRoot: boolean,
  copiedIds: ReadonlyMap<string, string>
): unknown {
  if (typeof value === 'string') return copiedIds.get(value) ?? value
  if (Array.isArray(value))
    return value.map((item) => cloneValue(item, rootOrder, false, copiedIds))
  if (!isRecord(value)) return value

  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => {
      if (key === 'id' && typeof item !== 'string') return [key, crypto.randomUUID()]
      if (isRoot && key === 'order') return [key, rootOrder]
      return [key, cloneValue(item, rootOrder, false, copiedIds)]
    })
  )
}

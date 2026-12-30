import { canonicalizeJson } from '../../../utils/canonicalJson.js'

/** The fields a path owns; its results are not among them (ADR 0043, validator 1). */
const PATH_LEVEL_FIELDS = [
  'pathCode',
  'originKind',
  'restrictions',
  'usage',
  'rangeOverride',
  'targetingOverride',
  'chosenItem'
] as const

type RepeatablePath = { id: string; selectionKind: string } & Partial<
  Record<(typeof PATH_LEVEL_FIELDS)[number], unknown>
>

/** The `pathIds` of every repeat offer held anywhere under `value`. */
function repeatOfferPathIds(value: unknown): string[][] {
  if (Array.isArray(value)) return value.flatMap(repeatOfferPathIds)
  if (typeof value !== 'object' || value === null) return []
  const { kind, pathIds } = value as { kind?: unknown; pathIds?: unknown }
  if (kind === 'REPEAT_SOURCE_PATH' && Array.isArray(pathIds))
    return [pathIds.filter((id): id is string => typeof id === 'string')]
  return Object.values(value).flatMap(repeatOfferPathIds)
}

/**
 * The FIXED paths of one effect that are one path written more than once (ADR 0043): equal in every
 * path-level field, and named by the same repeat offers, since a path an offer names is separately
 * addressable. Each group lists the positions of its paths in `paths`, in order; a path written
 * once is in no group.
 */
export function repeatedFixedPaths(paths: readonly RepeatablePath[]): number[][] {
  const offers = repeatOfferPathIds(paths)
  const groups = new Map<string, number[]>()
  paths.forEach((path, index) => {
    if (path.selectionKind !== 'FIXED') return
    const key = canonicalizeJson([
      PATH_LEVEL_FIELDS.map((field) => path[field] ?? null),
      offers.map((pathIds) => pathIds.includes(path.id))
    ])
    groups.set(key, [...(groups.get(key) ?? []), index])
  })
  return [...groups.values()].filter((group) => group.length > 1)
}

import type { JsonValue } from '@artificer-toolkit/schema/projections/identity'
import {
  canonicalizeRuleDocument,
  checksumCanonicalRuleDocument
} from '@artificer-toolkit/shared/rules/checksum'
import { repeatedFixedPaths } from '@artificer-toolkit/shared/compilers'

/** The key each entry-list selection kind used before every kind kept its entries in `results`. */
const FORMER_ENTRY_LIST: Record<string, string> = {
  CHOICE: 'options',
  ROLL_TABLE: 'rows',
  HIT_POINT_TIERS: 'rows'
}

export function isRecord(value: JsonValue | undefined): value is { [key: string]: JsonValue } {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function converted(value: JsonValue, isEntry: boolean): JsonValue {
  if (Array.isArray(value)) return value.map((item) => converted(item, false))
  if (!isRecord(value)) return value

  const entryList =
    typeof value.selectionKind === 'string' ? FORMER_ENTRY_LIST[value.selectionKind] : undefined
  const result: { [key: string]: JsonValue } = {}
  const put = (key: string, next: JsonValue) => {
    if (key in result) throw new Error(`A path or entry holds \`${key}\` twice.`)
    result[key] = next
  }
  for (const [key, child] of Object.entries(value)) {
    if (key === 'resultBlock' && isRecord(child)) {
      const block = converted(child, false) as { [key: string]: JsonValue }
      put(isEntry ? 'resultBlocks' : 'results', [{ ...block, order: block.order ?? 1 }])
    } else if (key === entryList && Array.isArray(child))
      put(
        'results',
        child.map((entry) => converted(entry, true))
      )
    else if (key === 'results' && entryList !== undefined && Array.isArray(child))
      put(
        key,
        child.map((entry) => converted(entry, true))
      )
    else put(key, converted(child, false))
  }
  return result
}

/** `paths` with each group of repeated FIXED paths as its first path, holding every block in order. */
function mergedPaths(paths: { [key: string]: JsonValue }[]): JsonValue[] {
  const repeatable = paths.filter(
    (
      path
    ): path is { id: string; selectionKind: string; results: { [key: string]: JsonValue }[] } =>
      typeof path.id === 'string' &&
      typeof path.selectionKind === 'string' &&
      Array.isArray(path.results) &&
      path.results.every(isRecord)
  )
  if (repeatable.length !== paths.length) return paths
  const groups = repeatedFixedPaths(repeatable)
  if (groups.length === 0) return paths
  const keptIdByRemovedId = new Map<string, string>()
  const resultsByKeptIndex = new Map<number, JsonValue[]>()
  for (const [first = 0, ...rest] of groups) {
    const blocks = [first, ...rest].flatMap((index) =>
      [...repeatable[index]!.results].sort(
        (left, right) => (Number(left.order) || 0) - (Number(right.order) || 0)
      )
    )
    resultsByKeptIndex.set(
      first,
      blocks.map((block, index) => ({ ...block, order: index + 1 }))
    )
    for (const index of rest) keptIdByRemovedId.set(repeatable[index]!.id, repeatable[first]!.id)
  }
  const withOfferPaths = (value: JsonValue): JsonValue => {
    if (Array.isArray(value)) return value.map(withOfferPaths)
    if (!isRecord(value)) return value
    const result = Object.fromEntries(
      Object.entries(value).map(([key, child]) => [key, withOfferPaths(child)])
    )
    if (result.kind !== 'REPEAT_SOURCE_PATH' || !Array.isArray(result.pathIds)) return result
    const pathIds = result.pathIds.map((id) =>
      typeof id === 'string' ? (keptIdByRemovedId.get(id) ?? id) : id
    )
    return { ...result, pathIds: [...new Set(pathIds)] }
  }
  return repeatable.flatMap((path, index) =>
    keptIdByRemovedId.has(path.id)
      ? []
      : [withOfferPaths({ ...path, results: resultsByKeptIndex.get(index) ?? path.results })]
  )
}

/** `value` with the repeated FIXED paths of every authored effect in it merged. */
function mergeRepeatedPaths(value: JsonValue): JsonValue {
  if (Array.isArray(value)) return value.map(mergeRepeatedPaths)
  if (!isRecord(value)) return value
  const result = Object.fromEntries(
    Object.entries(value).map(([key, child]) => [key, mergeRepeatedPaths(child)])
  )
  return isRecord(result.invocation) && Array.isArray(result.paths) && result.paths.every(isRecord)
    ? { ...result, paths: mergedPaths(result.paths) }
    : result
}

/**
 * Rewrites every authored effect path in a stored JSON value to the `results` shape (ADR 0043):
 * a path's `resultBlock` becomes `results: [block]`, a CHOICE path's `options` and a ROLL_TABLE or
 * HIT_POINT_TIERS path's `rows` become `results`, and an entry's `resultBlock` becomes
 * `resultBlocks: [block]`. A block with no `order` gets 1.
 *
 * It then merges the paths `repeatedFixedPaths` says are one path written more than once (slice 4b):
 * they become the first of them, holding every block in the order the paths held them, and a repeat
 * offer that named a removed path names the kept one. A draft path with no id, selection kind or
 * results is not compared, so its effect is left as it is.
 *
 * It is the one conversion for every store. A path is recognised by its own keys wherever it sits,
 * so the value may be a document, a draft with unfinished paths, an Effect inside a repeat offer or
 * a snapshot holding any of them. A value already converted comes back equal, so a second
 * run changes nothing. A path that holds the entries of two selection kinds throws, so nothing an
 * author wrote is dropped. Deleted with the migration once staging has migrated.
 */
export function convertPathResults(value: JsonValue): JsonValue {
  return mergeRepeatedPaths(converted(value, false))
}

/** `value` with every stored compilation inside it holding its converted projection and checksum. */
function withConvertedProjections(value: JsonValue): JsonValue {
  if (Array.isArray(value)) return value.map(withConvertedProjections)
  if (!isRecord(value)) return value
  const result = Object.fromEntries(
    Object.entries(value).map(([key, child]) => [key, withConvertedProjections(child)])
  )
  if (typeof result.projectionJson !== 'string' || typeof result.projectionChecksum !== 'string')
    return result
  const stored: JsonValue = JSON.parse(result.projectionJson)
  const projection = convertPathResults(stored)
  if (JSON.stringify(projection) === JSON.stringify(stored)) return result
  const projectionJson = canonicalizeRuleDocument(projection)
  return {
    ...result,
    projectionJson,
    projectionChecksum: checksumCanonicalRuleDocument(projectionJson)
  }
}

/**
 * `convertPathResults` for a stored row. A stored compilation keeps its projection as JSON text
 * under a checksum, and a repeat offer in it embeds the authored Effect, so that text is converted
 * and its checksum follows. The compilation's `authoredChecksum` is its owner's to move.
 */
export function convertStoredPathResults(value: JsonValue): JsonValue {
  return convertPathResults(withConvertedProjections(value))
}

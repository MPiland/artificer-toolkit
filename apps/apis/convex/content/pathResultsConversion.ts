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

/** The casting time a spell states for the activation its casting effect was stored with. */
const CASTING_TIME_UNIT_BY_ACTIVATION: Record<string, string> = {
  ACTION: 'ACTION',
  BONUS_ACTION: 'BONUS_ACTION',
  REACTION: 'REACTION'
}

/** The `effectId` of every repeat offer held anywhere under `value`: Effects that are not cast. */
function offeredEffectIds(value: JsonValue): JsonValue[] {
  if (Array.isArray(value)) return value.flatMap(offeredEffectIds)
  if (!isRecord(value)) return []
  const nested = Object.values(value).flatMap(offeredEffectIds)
  return value.kind === 'REPEAT_SOURCE_PATH' && value.effectId !== undefined
    ? [value.effectId, ...nested]
    : nested
}

/**
 * What a casting time stored in rounds becomes (ADR 0044): the activation of the spell's casting
 * effect, which is its first activated Effect that no repeat offer names. A spell with none, or
 * whose casting effect is Free, is cast as an action. More than one round becomes 1 minute.
 */
function statedCastingTime(holder: { [key: string]: JsonValue }):
  | {
      label: string
      rounds: number
      castingTime: { [key: string]: JsonValue }
      reason: 'CASTING_EFFECT' | 'FREE_CASTING_EFFECT' | 'NO_CASTING_EFFECT' | 'SEVERAL_ROUNDS'
    }
  | undefined {
  const stored = holder.castingTime
  if (!isRecord(stored) || stored.unit !== 'ROUND') return undefined
  const rounds = typeof stored.amount === 'number' ? stored.amount : 1
  const subject = { label: typeof holder.label === 'string' ? holder.label : '', rounds }
  if (rounds > 1)
    return {
      ...subject,
      castingTime: { unit: 'MINUTE', amount: 1 },
      reason: 'SEVERAL_ROUNDS'
    }
  const effects = Array.isArray(holder.effects) ? holder.effects.filter(isRecord) : []
  const offered = new Set(offeredEffectIds(effects))
  const activation = effects
    .filter((effect) => !offered.has(effect.id ?? null))
    .map(({ invocation }) =>
      isRecord(invocation) && isRecord(invocation.activation)
        ? invocation.activation.code
        : undefined
    )
    .find((code) => typeof code === 'string')
  const unit = typeof activation === 'string' && CASTING_TIME_UNIT_BY_ACTIVATION[activation]
  return {
    ...subject,
    castingTime: { unit: unit || 'ACTION' },
    reason:
      activation === undefined
        ? 'NO_CASTING_EFFECT'
        : unit
          ? 'CASTING_EFFECT'
          : 'FREE_CASTING_EFFECT'
  }
}

/** `value` with every casting time stored in rounds stated as `statedCastingTime` gives it. */
function withStatedCastingTimes(value: JsonValue): JsonValue {
  if (Array.isArray(value)) return value.map(withStatedCastingTimes)
  if (!isRecord(value)) return value
  const result = Object.fromEntries(
    Object.entries(value).map(([key, child]) => [key, withStatedCastingTimes(child)])
  )
  const stated = statedCastingTime(result)
  return stated ? { ...result, castingTime: stated.castingTime } : result
}

/**
 * Every casting time `convertPathResults` restates in `value`, for the migration's report: the
 * spell's label, the rounds it was stored with, what it states now and why. `FREE_CASTING_EFFECT`
 * is a spell cast as an action whose casting effect keeps its Free activation.
 */
export function restatedCastingTimes(
  value: JsonValue
): NonNullable<ReturnType<typeof statedCastingTime>>[] {
  if (Array.isArray(value)) return value.flatMap(restatedCastingTimes)
  if (!isRecord(value)) return []
  const stated = statedCastingTime(value)
  return [...(stated ? [stated] : []), ...Object.values(value).flatMap(restatedCastingTimes)]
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
 * Last, a casting time stored in rounds is stated as the book prints it (ADR 0044, see
 * `statedCastingTime`): the record that holds it, a spell document or its compiled projection, also
 * holds the Effects that decide it.
 *
 * It is the one conversion for every store. A path is recognised by its own keys wherever it sits,
 * so the value may be a document, a draft with unfinished paths, an Effect inside a repeat offer or
 * a snapshot holding any of them. A value already converted comes back equal, so a second
 * run changes nothing. A path that holds the entries of two selection kinds throws, so nothing an
 * author wrote is dropped. Deleted with the migration once staging has migrated.
 */
export function convertPathResults(value: JsonValue): JsonValue {
  return withStatedCastingTimes(mergeRepeatedPaths(converted(value, false)))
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

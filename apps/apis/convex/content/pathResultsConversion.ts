import type { JsonValue } from '@artificer-toolkit/schema/projections/identity'
import {
  canonicalizeRuleDocument,
  checksumCanonicalRuleDocument
} from '@artificer-toolkit/shared/rules/checksum'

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

/**
 * Rewrites every authored effect path in a stored JSON value to the `results` shape (ADR 0043):
 * a path's `resultBlock` becomes `results: [block]`, a CHOICE path's `options` and a ROLL_TABLE or
 * HIT_POINT_TIERS path's `rows` become `results`, and an entry's `resultBlock` becomes
 * `resultBlocks: [block]`. A block with no `order` gets 1.
 *
 * It is the one conversion for every store. A path is recognised by its own keys wherever it sits,
 * so the value may be a document, a draft with unfinished paths, an Effect inside a repeat offer or
 * a snapshot holding any of them. A value already in the new shape comes back equal, so a second
 * run changes nothing. A path that holds the entries of two selection kinds throws, so nothing an
 * author wrote is dropped. Deleted with the migration once staging has migrated.
 */
export function convertPathResults(value: JsonValue): JsonValue {
  return converted(value, false)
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

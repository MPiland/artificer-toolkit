import type { ConditionIfBuilder, ConditionIfExpr } from '#utils'
import type { NodeSubjectCode, PredicateCode } from '#core'

/**
 * What a facet's holder narrows it to: while the holder's `field` holds one of `values`, the facet
 * offers only `subject`, and of its properties only `predicateCodes`.
 */
export type FacetNarrowing = {
  field: string
  values: readonly string[]
  subject: NodeSubjectCode
  predicateCodes: readonly PredicateCode[]
}

/** Whether the narrowing holds of the holder, `up` levels above the map that asks. */
export function facetNarrowingHolds<TLocal extends object>(
  cond: ConditionIfBuilder<TLocal>,
  up: number,
  narrowing: FacetNarrowing
): ConditionIfExpr {
  const holder = cond.ancestor<Record<string, string>>(up)
  return {
    kind: 'OR',
    expressions: narrowing.values.map((value) => holder.field([narrowing.field]).eq(value))
  }
}

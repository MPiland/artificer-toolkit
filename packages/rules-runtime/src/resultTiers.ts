import type { CompiledEffectGroup } from '@artificer-toolkit/shared/compilers'
import { selectHitPointTier } from './hitPointTiers.js'

/** The row of a tiered result a compiled entry or plan belongs to, of whichever fact picks the row. */
type Tiered = {
  hitPointTier?: { atMost: number } | undefined
  failedByTier?: { failedBy: number } | undefined
}

export type ResultTier =
  | { hitPointTier: { atMost: number } }
  | { failedByTier: { failedBy: number } }

/**
 * The bounds of every row an action's tiered results author, once each and lowest first, by the fact
 * that picks the row. An action compiled to run keeps them, since a row may hold no plan of its own.
 */
export type ResultTiers = { hitPointTiers?: number[]; failedByTiers?: number[] }

type FollowUpEntry = Pick<
  Extract<CompiledEffectGroup['entries'][number], { outcome: unknown }>,
  'outcome'
>

/** The Failed By rows of the follow-up save an entry calls for, or null when it has none. */
export function followUpSaveRows({ outcome }: FollowUpEntry) {
  return outcome.effectKind === 'FOLLOW_UP_SAVE' && outcome.onFailure.kind === 'FAILED_BY_TIERS'
    ? outcome.onFailure.results
    : null
}

/** What picks a row: the target's current hit points, and how much its save failed by. */
type ResultTierFacts = { currentHitPoints?: number; saveFailedBy?: number }

/** The row an entry or plan names, or null when it holds whatever the row. */
export function resultTierOf(value: object): ResultTier | null {
  const { hitPointTier, failedByTier } = value as Tiered
  return hitPointTier ? { hitPointTier } : failedByTier ? { failedByTier } : null
}

/** Every row an entry holds: its own, or those of the follow-up save it calls for. */
function resultTiersIn(entry: object): ResultTier[] {
  const own = resultTierOf(entry)
  if (own) return [own]
  return 'outcome' in entry
    ? (followUpSaveRows(entry as FollowUpEntry)?.map(({ failedBy }) => ({
        failedByTier: { failedBy }
      })) ?? [])
    : []
}

const tierBound = (tier: ResultTier) =>
  'hitPointTier' in tier ? tier.hitPointTier.atMost : tier.failedByTier.failedBy

/** Whether two entries or plans name the same row. */
export function sameResultTier(left: ResultTier | null, right: ResultTier | null): boolean {
  return left === null || right === null
    ? left === right
    : 'hitPointTier' in left === 'hitPointTier' in right && tierBound(left) === tierBound(right)
}

export function resultTiersOf(entries: readonly object[]): ResultTiers {
  const tiers = entries.flatMap(resultTiersIn)
  const bounds = (kind: 'hitPointTier' | 'failedByTier') =>
    [...new Set(tiers.filter((tier) => kind in tier).map(tierBound))].sort(
      (left, right) => left - right
    )
  const hitPointTiers = bounds('hitPointTier')
  const failedByTiers = bounds('failedByTier')
  return {
    ...(hitPointTiers.length > 0 && { hitPointTiers }),
    ...(failedByTiers.length > 0 && { failedByTiers })
  }
}

/** Every row of an action's tiered results, lowest bound first. */
export function resultTierList({
  hitPointTiers = [],
  failedByTiers = []
}: ResultTiers): ResultTier[] {
  return [
    ...hitPointTiers.map((atMost) => ({ hitPointTier: { atMost } })),
    ...failedByTiers.map((failedBy) => ({ failedByTier: { failedBy } }))
  ]
}

/**
 * How much a save failed by, as the rows of its failed result read it. A save that fails
 * automatically has no total to compare, so it is the least failure; so is every settled save a row
 * is read for, since a failure is at least 1 and a made save's failed rows are never applied.
 */
export function saveFailureMargin(save: { dc: number; total: number; automatic: boolean }): number {
  return save.automatic ? 1 : Math.max(1, save.dc - save.total)
}

/**
 * The one place a tiered result's row is chosen: exactly one applies, never several. Hit points pick
 * the row whose band holds them, and a failed save the highest row it reached; null when none does.
 */
export function selectResultTier(tiers: ResultTiers, facts: ResultTierFacts): ResultTier | null {
  const { hitPointTiers, failedByTiers } = tiers
  if (hitPointTiers) {
    if (facts.currentHitPoints === undefined)
      throw new Error('Hit-point tiers need the current hit points of the target.')
    const atMost = selectHitPointTier(hitPointTiers, facts.currentHitPoints)
    return atMost === null ? null : { hitPointTier: { atMost } }
  }
  if (failedByTiers) {
    const { saveFailedBy } = facts
    if (saveFailedBy === undefined)
      throw new Error('Failed-by rows need the total of the completed saving throw.')
    const failedBy = failedByTiers.filter((margin) => margin <= saveFailedBy).at(-1)
    return failedBy === undefined ? null : { failedByTier: { failedBy } }
  }
  return null
}

/**
 * The plans of an action that hold for one outcome: every plan of the row its facts pick, and every
 * plan that names no row. A row that authors no plan (an instant kill) is still picked, so its
 * targets get no other row's plan.
 */
export function selectResultTierPlans<TPlan extends Tiered>(
  tiers: ResultTiers,
  plans: readonly TPlan[],
  facts: ResultTierFacts
): TPlan[] {
  const selected = selectResultTier(tiers, facts)
  return plans.filter((plan) => {
    const tier = resultTierOf(plan)
    return tier === null || sameResultTier(tier, selected)
  })
}

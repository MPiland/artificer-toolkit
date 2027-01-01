import {
  followUpSaveRows,
  resultTierList,
  resultTierOf,
  resultTiersOf,
  sameResultTier,
  type ResultTier
} from '../../resultTiers.js'
import type { Dnd5eCompiledEffectActionSource } from './effectActionContracts.js'
import { followUpSaveOnRow } from './effectActionFollowUp.js'

type Entry = Dnd5eCompiledEffectActionSource['compiledEffect']['entries'][number]

/**
 * The action narrowed to each variant its entries author (a hit-point tier, a roll-table row), in
 * authored order: a variant keeps its own entries, as `own` rewrites them, and the entries no variant
 * owns ride every variant. Null for an action that authors no variant.
 */
export function narrowedActions<Key>(
  action: Dnd5eCompiledEffectActionSource,
  variantOf: (entry: Entry) => Key | undefined,
  own: (entry: Entry) => Entry
): { key: Key; narrowed: Dnd5eCompiledEffectActionSource }[] | null {
  const { entries } = action.compiledEffect
  const keys = [
    ...new Set(
      entries.flatMap((entry) => {
        const key = variantOf(entry)
        return key === undefined ? [] : [key]
      })
    )
  ]
  if (keys.length === 0) return null
  return keys.map((key) => ({
    key,
    narrowed: {
      ...action,
      compiledEffect: {
        ...action.compiledEffect,
        entries: entries.flatMap((entry) => {
          const variant = variantOf(entry)
          return variant === undefined ? [entry] : variant === key ? [own(entry)] : []
        })
      }
    }
  }))
}

/** An entry whose follow-up save fails with what its row for this margin does. */
function followUpSaveRowEntry(entry: Entry, tier: ResultTier): Entry {
  if (!('outcome' in entry) || entry.outcome.effectKind !== 'FOLLOW_UP_SAVE') return entry
  const row = followUpSaveRows(entry)?.find(({ failedBy }) =>
    sameResultTier(tier, { failedByTier: { failedBy } })
  )
  if (!row) return entry
  return { ...entry, outcome: followUpSaveOnRow(entry.outcome, row) }
}

/**
 * The action narrowed to each row of its tiered results (hit-point tiers, a failed save's margins,
 * its own or its follow-up save's), with the entries no row owns (a success path's immunity) riding
 * every one; null for an action that authors no tier.
 */
export function resultTierActions(
  action: Dnd5eCompiledEffectActionSource
): { tier: ResultTier; tierAction: Dnd5eCompiledEffectActionSource }[] | null {
  const { entries } = action.compiledEffect
  const tiers = resultTierList(resultTiersOf(entries))
  if (entries.some((entry) => 'outcome' in entry && followUpSaveRows(entry)))
    return tiers.map((tier) => ({
      tier,
      tierAction: {
        ...action,
        compiledEffect: {
          ...action.compiledEffect,
          entries: entries.map((entry) => followUpSaveRowEntry(entry, tier))
        }
      }
    }))
  const indexOf = (entry: Entry) => {
    const named = resultTierOf(entry)
    return named ? tiers.findIndex((tier) => sameResultTier(tier, named)) : undefined
  }
  return (
    narrowedActions(action, indexOf, (entry) => {
      if (!('outcome' in entry)) return entry
      const { hitPointTier: _hitPointTier, failedByTier: _failedByTier, ...untiered } = entry
      return untiered
    })?.map(({ key, narrowed }) => ({ tier: tiers[key]!, tierAction: narrowed })) ?? null
  )
}

/** The action a tiered entry's outcomes resolve in: narrowed to its row, or the action whole. */
export function resultTierActionOf(
  action: Dnd5eCompiledEffectActionSource,
  entry: Entry
): Dnd5eCompiledEffectActionSource {
  const named = resultTierOf(entry)
  return (
    (named &&
      resultTierActions(action)?.find(({ tier }) => sameResultTier(tier, named))?.tierAction) ??
    action
  )
}

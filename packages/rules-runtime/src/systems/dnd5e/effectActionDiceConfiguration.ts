import { type CompiledEffectGroup } from '@artificer-toolkit/shared/compilers'
import { selectScalingRow } from '../../scalingRowSelection.js'
import { unsupported, type SpecializedPath } from './effectActionContracts.js'
import { scalingLevel, type Dnd5eEffectScalingFacts } from './effectActionScalingFacts.js'
import {
  fixedAmountDiceConfiguration,
  resolvedDiceMatchAuthored
} from './effectActionTestOutcomes.js'

/** The dice one authored entry states. */
export function compiledDiceConfiguration(entry: CompiledEffectGroup['entries'][number]): string {
  if (
    !('outcome' in entry) ||
    !('diceConfig' in entry.outcome) ||
    typeof entry.outcome.diceConfig !== 'string'
  )
    unsupported('D&D dice configuration is unavailable.')
  return entry.outcome.diceConfig
}

/** The dice a selected outcome rolls: its authored dice, scaled and matched to the resolved expression. */
export function exactDiceConfiguration(
  outcomes: readonly Partial<
    Record<
      | 'effectKind'
      | 'valueKind'
      | 'scalingKind'
      | 'scalingSource'
      | 'classId'
      | 'dice'
      | 'halfHitPointsDice'
      | 'bonuses'
      | 'level'
      | 'order',
      unknown
    >
  >[],
  facts: Dnd5eEffectScalingFacts,
  selectedPath: SpecializedPath,
  outcomeId: string,
  optionalRider: boolean
): string {
  const outcome = outcomes[0]
  if (!outcome) unsupported('D&D selected outcome has no authored dice value.')
  if (outcome.valueKind === 'FIXED')
    return fixedAmountDiceConfiguration(facts, outcomeId, optionalRider)
  if (outcome.valueKind !== 'DICE') unsupported('D&D outcome is not a supported dice value.')
  let authored: string
  if (outcome.scalingKind === 'NONE' && typeof outcome.dice === 'string') {
    authored = outcome.dice
  } else {
    const selected = selectScalingRow(
      outcomes.filter((candidate) => typeof candidate.dice === 'string'),
      scalingLevel(outcome, facts)
    )
    if (!selected || typeof selected.dice !== 'string')
      unsupported('D&D dice scaling does not select an authored value.')
    authored = selected.dice
  }
  // Half-hit-point dice are selected from the source's locked hit points when facts are bound.
  const halfHitPointsDice =
    outcome.scalingKind === 'NONE' && typeof outcome.halfHitPointsDice === 'string'
      ? outcome.halfHitPointsDice
      : null
  // The path's one resolved expression is the weapon's own; an optional rider is not part of the action's
  // listed outcomes, so it rolls its authored dice rather than the weapon's.
  const resolved =
    facts.resolvedDamageOutcomeExpressions[outcomeId] ??
    (optionalRider ? undefined : facts.resolvedDamageExpressions[selectedPath])
  if (!resolved) {
    if ((Array.isArray(outcome.bonuses) && outcome.bonuses.length > 0) || halfHitPointsDice)
      unsupported('D&D resolved damage expression is unavailable.')
    return authored
  }
  if (!resolvedDiceMatchAuthored(resolved, authored, halfHitPointsDice, facts, optionalRider))
    unsupported('D&D resolved damage expression does not match the authored dice.')
  return resolved
}

import type { ActiveRuleEffectRecord } from '@artificer-toolkit/schema/projections/activeRuleEffectPersistence'
import type { GrantedAction } from '@artificer-toolkit/schema/effects/grantedAction'
import type { FeatureDto } from '@artificer-toolkit/schema/features/feature'

import {
  encounterBasicActionDefinitionId,
  GRANTED_ACTION_ID_SEPARATOR
} from './encounterBasicActionCapabilityDiscovery.js'
import { snapshotFeatureDefinitions } from './encounterActorState.js'

/** One offer of a held effect, with the identity its uses are counted under (D160). */
export interface HeldGrantedAction {
  effectId: string
  offerIndex: number
  offer: GrantedAction
}

type HeldEffect = Pick<ActiveRuleEffectRecord, 'id' | 'definition'>

/** The id of a basic action taken through an offer: the basic action's id plus the offer's identity. */
export function grantedActionId(baseActionId: string, effectId: string, offerIndex: number) {
  return `${baseActionId}${GRANTED_ACTION_ID_SEPARATOR}${effectId}:${offerIndex}`
}

/** The basic action and the offer a granted action id names; null for any other id. */
export function parseGrantedActionId(actionId: string) {
  const at = actionId.lastIndexOf(GRANTED_ACTION_ID_SEPARATOR)
  if (at < 0) return null
  const [effectId, index, ...rest] = actionId
    .slice(at + GRANTED_ACTION_ID_SEPARATOR.length)
    .split(':')
  const offerIndex = Number(index)
  if (!effectId || rest.length > 0 || !Number.isInteger(offerIndex) || offerIndex < 0) return null
  return { baseActionId: actionId.slice(0, at), effectId, offerIndex }
}

/** The once-per-turn key of one use of a capped offer, shared by everything the offer grants. */
function grantedActionUseKey(effectId: string, offerIndex: number, use: number) {
  return `granted:${effectId}:${offerIndex}:${use}`
}

/** The offers the effects a holder keeps make, in a stable order. */
export function heldGrantedActions(effects: readonly HeldEffect[]): HeldGrantedAction[] {
  return effects.flatMap((effect) =>
    effect.definition.stateContributions.flatMap((contribution) =>
      contribution.kind !== 'MODIFIER_GRANT'
        ? []
        : (contribution.grantedActions ?? []).map((offer, offerIndex) => ({
            effectId: effect.id,
            offerIndex,
            offer
          }))
    )
  )
}

/**
 * The offers a Creature's traits make on every turn: a passive trait whose grant has no duration
 * (Goblin's Nimble Escape). The trait's effect id stands in for the held effect's id.
 */
export function standingGrantedActions(features: readonly FeatureDto[]): HeldGrantedAction[] {
  return features.flatMap((feature) =>
    (feature.effects ?? []).flatMap((effect) =>
      effect.invocation.kind !== 'PASSIVE'
        ? []
        : (effect.paths ?? [])
            .flatMap((path) => (path.selectionKind === 'FIXED' ? path.results : []))
            .flatMap((resultBlock) =>
              resultBlock.duration ||
              !resultBlock.outcomes.some(({ effectKind }) => effectKind === 'APPLY_GRANT')
                ? []
                : (resultBlock.lifecycle?.grantedActions ?? [])
            )
            .map((offer, offerIndex) => ({ effectId: effect.id, offerIndex, offer }))
    )
  )
}

/** The once-per-turn key the first of these offers with a use left would spend; null when none. */
export function firstGrantedActionUseKey(
  holds: readonly HeldGrantedAction[],
  spentKeys: readonly string[]
): string | null {
  return (
    holds
      .map((held) => nextGrantedActionUseKey(held, spentKeys))
      .find((key): key is string => typeof key === 'string') ?? null
  )
}

/** How a granted weapon attack is charged: a `FREE` offer's use key, or an offer's own allowance. */
export type GrantedAttackCharge = { useKey: string } | { activation: GrantedAction['activation'] }

/**
 * How the next of these weapon-attack offers is charged: a `FREE` offer's unspent use first, else
 * the first offer charged to an allowance (Frenzy's Bonus Action); null when none can be.
 */
export function nextGrantedAttackCharge(
  holds: readonly HeldGrantedAction[],
  spentKeys: readonly string[]
): GrantedAttackCharge | null {
  const useKey = firstGrantedActionUseKey(holds, spentKeys)
  if (useKey) return { useKey }
  const charged = holds.find(({ offer }) => offer.activation !== 'FREE')
  return charged ? { activation: charged.offer.activation } : null
}

/**
 * The authored Effects of the weapon-attack offers that can still charge an attack now (an unspent
 * use, or an offer charged to an allowance). A strike made while one is open is one of its strikes,
 * so the options that Effect names are offered on it. A held effect's authored Effect is read from
 * its definition; a standing offer's is its own effect id.
 */
export function openGrantedAttackEffectIds(
  holds: readonly HeldGrantedAction[],
  heldEffects: readonly HeldEffect[],
  spentKeys: readonly string[]
): string[] {
  return [
    ...new Set(
      holds
        .filter(
          (held) =>
            nextGrantedActionUseKey(held, spentKeys) !== undefined && held.offer.weaponAttack
        )
        .map(
          (held) =>
            heldEffects.find(({ id }) => id === held.effectId)?.definition.authoredEffectId ??
            held.effectId
        )
    )
  ]
}

/** The rules a Character's standing offers are read from; see `compiledStandingGrantedActions`. */
export type StandingGrantedActionCharacterRules = {
  standingGrantedActions: readonly HeldGrantedAction[]
}

/**
 * The offers an actor's own traits and features make on every turn: a Creature's from its stat
 * block, a Character's from its current rules (none when they are unavailable).
 */
export function actorStandingGrantedActions(
  actor: Parameters<typeof snapshotFeatureDefinitions>[0],
  characterRules: StandingGrantedActionCharacterRules | null | undefined
): HeldGrantedAction[] {
  return actor.kind === 'CHARACTER'
    ? [...(characterRules?.standingGrantedActions ?? [])]
    : standingGrantedActions(snapshotFeatureDefinitions(actor))
}

/** Every offer the actor holds: its held effects' and its own traits' and features'. */
export function actorGrantedActions(
  heldEffects: readonly HeldEffect[],
  actor: Parameters<typeof snapshotFeatureDefinitions>[0],
  characterRules: StandingGrantedActionCharacterRules | null | undefined
): HeldGrantedAction[] {
  return [...heldGrantedActions(heldEffects), ...actorStandingGrantedActions(actor, characterRules)]
}

/**
 * The key the next use of an offer spends: null for an offer that spends an allowance instead of a
 * count, and `undefined` when a capped offer has no use left this turn (`spentKeys` is the turn's
 * spent once-per-turn keys).
 */
export function nextGrantedActionUseKey(
  held: HeldGrantedAction,
  spentKeys: readonly string[]
): string | null | undefined {
  const { usesPerTurn } = held.offer
  if (held.offer.activation !== 'FREE' || usesPerTurn === undefined) return null
  for (let use = 1; use <= usesPerTurn; use += 1) {
    const key = grantedActionUseKey(held.effectId, held.offerIndex, use)
    if (!spentKeys.includes(key)) return key
  }
  return undefined
}

/**
 * The offer a granted action id names, read from the holder's effects (and its standing offers) as
 * they stand now: an effect that has ended, or an offer that no longer names the action, makes the
 * id stale. `useKey` is the key the action spends, null when it spends an allowance.
 */
export function resolveGrantedAction(input: {
  actionId: string
  heldEffects: readonly HeldEffect[]
  standing?: readonly HeldGrantedAction[]
  spentKeys: readonly string[]
}) {
  const parsed = parseGrantedActionId(input.actionId)
  const held = parsed
    ? [...heldGrantedActions(input.heldEffects), ...(input.standing ?? [])].find(
        ({ effectId, offerIndex }) =>
          effectId === parsed.effectId && offerIndex === parsed.offerIndex
      )
    : undefined
  if (
    !parsed ||
    !held ||
    !held.offer.actionDefinitionIds.includes(encounterBasicActionDefinitionId(parsed.baseActionId))
  )
    throw new Error('The selected granted action is stale.')
  const useKey = nextGrantedActionUseKey(held, input.spentKeys)
  if (useKey === undefined)
    throw new Error('The selected granted action has no use left this turn.')
  return { baseActionId: parsed.baseActionId, offer: held.offer, useKey }
}

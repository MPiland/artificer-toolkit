import type {
  EncounterRunActorState,
  EncounterRunState
} from '@artificer-toolkit/schema/projections/encounterRunState'
import { serverAggregateChoicePendingSnapshotDtoSchema } from '@artificer-toolkit/schema/shared/ruleExecutionPendingSnapshots'
import { reactionOfferOptionId } from '@artificer-toolkit/schema/shared/ruleExecutionReactionOffer'
import { encounterActorEffectiveSize } from '@artificer-toolkit/rules-runtime/encounterMovementTargets'
import type { prepareEncounterActionMechanics } from '@artificer-toolkit/rules-runtime/encounterActionMechanicsPreparation'
import { encounterActionSourceLabel } from '@artificer-toolkit/rules-runtime/encounterActionSources'
import { characterReactionCandidates } from '@artificer-toolkit/rules-runtime/encounterReactors'
import { reactionOfferOccurrenceId } from '@artificer-toolkit/rules-runtime/encounterSystemTrigger'
import { discoverEncounterEventHooks } from '@artificer-toolkit/rules-runtime/events/encounterEventHooks'
import type { EncounterEvent } from '@artificer-toolkit/rules-runtime/events/encounterEventTable'
import { REACTION_TRIGGERS } from '@artificer-toolkit/rules-runtime/events/reactionTriggers'
import { resolveEncounterSceneGrid } from '@artificer-toolkit/rules-runtime/sceneGridPolicy'

import {
  firstNativeReactorOffered,
  type CastScene,
  type ReactorTarget
} from './nativeEncounterCastReaction.js'
import { offerNativeReactions } from './nativeEncounterReactionCandidate.js'

type OfferInput = Parameters<typeof offerNativeReactions>[0]

/**
 * The reaction offer a settled action leaves one creature it reached, for its commit to queue (D219):
 * one for a Character that holds a reaction to what the action did to it, with its menu. Each attack
 * roll that hit or missed it is one such moment, and damage that reached it is another (RULES-8); an
 * action may be several, and the Character is still offered once. An action that reached several
 * creatures (an area, a list) plans each one's offer here. The event table decides whether a moment
 * meets a reaction's trigger: the outcome and attack range it names, a holder that sees the acting
 * creature, a creature of the size and within the distance it names. The reaction is prepared
 * against the acting creature, which its own range and target requirements are held to. The offer
 * keeps the reactor's reaction allowance as read here; the room raises it later against committed
 * state alone. A defeated Character (D63) and one with no token on the Scene are offered nothing. The
 * Scene is read only for a holder of such a reaction, and sight only when a moment would otherwise
 * meet it.
 */
export async function planNativeResolvedActionOffers(input: {
  state: EncounterRunState
  /** The acting creature, which the reaction answers. */
  attacker: EncounterRunActorState
  attackerTarget: ReactorTarget
  /** The creature the action reached. */
  attacked: EncounterRunActorState
  /** The attack rolls the action made at the creature: whether each hit, and whether it was a melee attack. */
  attacks: readonly { hit: boolean; melee: boolean }[]
  /** Whether the action's damage reached the creature (`damageRowHits`). */
  damaged: boolean
  /** The action's own command and the occurrence it settles, which the offer answers. */
  parentCommandId: string
  parentOccurrenceId: string
  /** The Scene the attack is made in, read from the attacker. */
  loadScene(): Promise<CastScene>
  loadTarget(actor: EncounterRunActorState): Promise<ReactorTarget>
  /** The Scene's sight, which judges whether the holder sees the attacker. */
  loadAttackPerception: NonNullable<
    Parameters<typeof prepareEncounterActionMechanics>[0]['loadAttackPerception']
  >
  /** The reaction prepared against the attacker. */
  prepareReaction(
    reactor: EncounterRunActorState,
    reactorTarget: ReactorTarget,
    actionId: string
  ): ReturnType<OfferInput['prepare']>
  capture: OfferInput['capture']
}) {
  const { state, attacker, attackerTarget, parentCommandId, attacks } = input
  const found = await firstNativeReactorOffered({
    actors: [input.attacked],
    filter: { declinedReactorActorIds: [] },
    concerns: (actor) => actor.id !== attacker.id,
    loadTarget: input.loadTarget,
    offer: async (reactor, reactorTarget) => {
      const held = characterReactionCandidates(reactorTarget).filter(({ mechanicFacts }) => {
        const trigger = mechanicFacts.invocation.reactionTrigger
        const moment = trigger && REACTION_TRIGGERS[trigger.kind].moment
        return (
          (moment === 'ATTACK_RESOLVED_ON_HOLDER' && attacks.length > 0) ||
          (moment === 'HOLDER_DAMAGED_BY_CREATURE' && input.damaged)
        )
      })
      if (held.length === 0) return []
      const scene = await input.loadScene()
      const reactorToken = scene.tokens.find((token) => token.actorId === reactor.id)
      if (!reactorToken) return []
      const range = {
        grid: resolveEncounterSceneGrid({ encounter: state, sceneGrid: scene.sceneGrid }),
        sourceToken: reactorToken,
        targetToken: scene.sourceToken
      }
      const resolved = (attackerSeen: boolean): EncounterEvent[] => [
        ...attacks.map((attack) => ({
          kind: 'ATTACK_RESOLVED_ON_HOLDER' as const,
          gameSystemId: state.gameSystemId,
          ...attack,
          attackerSeen,
          attackerSizeCode: encounterActorEffectiveSize(attackerTarget),
          attackerScene: range
        })),
        ...(input.damaged
          ? [
              {
                kind: 'HOLDER_DAMAGED_BY_CREATURE' as const,
                damagerSeen: attackerSeen,
                damagerScene: range
              }
            ]
          : [])
      ]
      if (
        discoverEncounterEventHooks({ reactions: held, events: resolved(true) }).reactions
          .length === 0
      )
        return []
      const { actual } = await input.loadAttackPerception({
        sourceFacts: reactorTarget,
        targetFacts: attackerTarget,
        roller: 'ATTACKER'
      })
      return offerNativeReactions({
        state,
        reactorActorId: reactor.id,
        reactorTarget,
        held,
        events: resolved(actual.attackerSeesTarget !== 'UNSEEN'),
        answering: undefined,
        prepare: (actionId) => input.prepareReaction(reactor, reactorTarget, actionId),
        admit: () => ({}),
        range,
        targetIds: [attacker.id],
        capture: input.capture
      })
    }
  })
  // A Character has one reaction a round, so every reaction of its menu spends the same allowance.
  const allowance = found?.reactions[0]?.candidate.allowance
  if (!found || !allowance) return []
  const reactorActorId = found.reactor.id
  return [
    serverAggregateChoicePendingSnapshotDtoSchema.parse({
      snapshotKind: 'AGGREGATE_CHOICE',
      schemaVersion: 1,
      occurrenceId: reactionOfferOccurrenceId(parentCommandId, reactorActorId),
      applicationContext: {
        kind: 'ENCOUNTER_REACTION_OFFER',
        schemaVersion: 1,
        parentCommandId,
        parentOccurrenceId: input.parentOccurrenceId,
        reactorActorId,
        attackerActorId: attacker.id,
        reactionAllowance: {
          definitionId: allowance.definitionId,
          beforeUsed: allowance.beforeUsed
        },
        options: found.reactions.map(({ candidate: { actionId }, prepared }) => ({
          optionId: reactionOfferOptionId({ parentCommandId, reactorActorId, actionId }),
          actionId,
          label: encounterActionSourceLabel(prepared.source)
        }))
      }
    })
  ]
}

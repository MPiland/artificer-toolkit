import type { SceneSpatialPreparation } from '@artificer-toolkit/schema/projections/sceneSpatialPreparation'
import type {
  EncounterRunActorState,
  EncounterRunState
} from '@artificer-toolkit/schema/projections/encounterRunState'
import {
  liveSessionMovementSettlementSchema,
  type LiveSessionMovementSettlement
} from '@artificer-toolkit/schema/api/liveSessionMovementCommit'
import type { ActiveRuleEffectRecord } from '@artificer-toolkit/schema/projections/activeRuleEffectPersistence'
import type { EncounterActionEconomyConsumption } from '@artificer-toolkit/rules-runtime/encounterActionEconomyConsumption'
import { moveEndHolds } from '@artificer-toolkit/rules-runtime/encounterEndedEffectRelease'
import { passiveDamageGrantsOf } from '@artificer-toolkit/rules-runtime/encounterActionEffects'
import { spatialEffectTransition } from '@artificer-toolkit/rules-runtime/encounterSpatialMovementEffects'
import {
  endsOnLeavingZone,
  leavingAreaHolds
} from '@artificer-toolkit/rules-runtime/encounterSpatialHeldCondition'
import {
  encounterActorsAfterEscape,
  encounterEscapeEndedConditionIds
} from '@artificer-toolkit/rules-runtime/encounterEscapeCheck'
import { buildEncounterActorRuleFacts } from '@artificer-toolkit/rules-runtime/encounterActorRuleFacts'
import {
  bindEncounterActorRuleOutputToFacts,
  reconcileEncounterActorRuleOutput
} from '@artificer-toolkit/rules-runtime/encounterActorRuleOutput'
import { answersDamage } from '@artificer-toolkit/rules-runtime/events/encounterEventHooks'
import { encounterMassiveDamageRule } from '@artificer-toolkit/rules-runtime/encounterMassiveDamage'
import { evaluateInstalledEncounterActors } from '@artificer-toolkit/rules-runtime/platformEncounterPolicy'
import {
  prepareEncounterSpatialMovement,
  projectPreparedSpatialMovementReceipt,
  type PreparedSpatialMovementPlan
} from '@artificer-toolkit/rules-runtime/encounterSpatialMovementPreparation'
import type {
  MovementContinuationInput,
  prepareEncounterMovementContinuation
} from '@artificer-toolkit/rules-runtime/encounterMovementContinuation'
import type { EffectFailedSaveDiscovery } from '@artificer-toolkit/rules-runtime/encounterEffectFailedSave'
import type { EncounterAutoRollByActorId } from '@artificer-toolkit/rules-runtime/encounterEvidenceMode'
import type { MovementConcentrationSettlement } from '@artificer-toolkit/rules-runtime/encounterMovementConcentration'
import type { readNativeLiveMovementInputs } from './nativeEncounterMovementInputs.js'
import {
  prepareNativeLiveMovementConcentration,
  readNativeLiveMovementConcentrationStates
} from './nativeEncounterMovementConcentration.js'
import type { NativeLiveMovementMaintenanceProjection } from './nativeEncounterMaintenance.js'
import { readNativeLivePointSight } from './nativeAttackPerception.js'
import type { PreparedLiveCharacterSheet } from './nativeCharacterRules.js'

export type CharacterFacts = PreparedLiveCharacterSheet
export type ContinuationInput = MovementContinuationInput<
  CharacterFacts,
  NativeLiveMovementMaintenanceProjection
>
export type NativeLiveMovementSettlement =
  | { kind: 'SPATIAL'; plan: PreparedSpatialMovementPlan<CharacterFacts> }
  | { kind: 'CONCENTRATION'; plan: MovementConcentrationSettlement }
  | {
      kind: 'PASSAGE'
      plan: {
        actor: EncounterRunActorState
        consumption: EncounterActionEconomyConsumption
        consumedGrants: ActiveRuleEffectRecord[]
        createdEffects: ActiveRuleEffectRecord[]
      }
    }

type ContinuationCallbacks = Parameters<
  typeof prepareEncounterMovementContinuation<
    CharacterFacts,
    NativeLiveMovementMaintenanceProjection,
    PreparedSpatialMovementPlan<CharacterFacts>,
    NativeLiveMovementSettlement
  >
>[1]

type Captured = Pick<
  Awaited<ReturnType<typeof readNativeLiveMovementInputs>>,
  'actors' | 'capture' | 'drag' | 'loadLiveTarget' | 'spatialEffects' | 'runtime' | 'system'
>

/**
 * The spatial contact steps of one movement continuation: a voluntary move and the forced move an
 * action carries (D170) settle their zone contacts, and the Concentration saves they cause, through
 * these. `finalActors` collects each actor the contacts leave changed.
 */
export function nativeSpatialStepCallbacks(
  context: {
    state: EncounterRunState
    userId: string
    autoRoll: EncounterAutoRollByActorId
    carefully: boolean | undefined
    captured: Captured
    random(maximum: number): number
    finalActors: Map<string, EncounterRunActorState>
    discoverFailedSave: EffectFailedSaveDiscovery
    /** How many contacts the move had committed when this command began. */
    committedExecutions: number
  },
  step: Pick<ContinuationInput, 'occurrenceId' | 'executionCommandId' | 'occurredAt'>
): Pick<ContinuationCallbacks, 'evaluateSpatial' | 'spatialSettlement' | 'prepareConcentration'> {
  const { state, userId, autoRoll, carefully, captured, random, finalActors } = context
  const { actors, capture, drag, runtime, system } = captured
  // A zone whose Concentration a contact ended leaves the Scene for the rest of the move (D220).
  const removedZoneIds = new Set<string>()
  const spatialEffects = () => captured.spatialEffects.filter(({ id }) => !removedZoneIds.has(id))
  return {
    evaluateSpatial: (spatial, targets, stageTerminalSettlement) =>
      prepareEncounterSpatialMovement({
        input: {
          ...spatial,
          carefully,
          draggedTokenIds: drag?.tokens.map(({ tokenId }) => tokenId),
          leavingAreaHolds: leavingAreaHolds(targets.values()),
          moveEndHolds: moveEndHolds(targets.values()),
          // A zone that needs to be seen is seen from where its occupant began the move (D223).
          loadPointSight: async ({ occupantActorId, from, point }) => {
            const occupant = targets.get(occupantActorId)
            if (!occupant) throw new Error('Movement zone sight actor is unavailable.')
            return (
              (await readNativeLivePointSight({
                state,
                system,
                observer: occupant,
                point,
                observerPosition: from,
                sceneContext: {
                  sceneId: spatial.sceneId,
                  sceneVersion: spatial.sceneVersion,
                  grid: spatial.sceneGrid
                },
                capture
              })) === 'SEES'
            )
          }
        },
        state,
        actors,
        userId,
        runtime: state.automationMode === 'MANUAL' ? undefined : runtime,
        random,
        discoverFailedSave: context.discoverFailedSave,
        committedExecutions: context.committedExecutions,
        spatialScope: {
          list: async () => spatialEffects(),
          get: async (id) => spatialEffects().find((effect) => effect.id === id) ?? null
        },
        loadTargets: async (actorIds) =>
          new Map(
            actorIds.map((id) => {
              const target = targets.get(id)
              if (
                !target ||
                target.actor.id !== id ||
                target.actor.encounterId !== state.id ||
                target.actor.systemId !== state.gameSystemId ||
                !state.actorIds.includes(id)
              )
                throw new Error('Projected spatial target does not match the Run.')
              return [id, target] as const
            })
          ),
        determineConcentrationActorIds:
          state.automationMode === 'MANUAL'
            ? undefined
            : async (actorIds, selected) => {
                // Under a massive-damage rule any damaged actor may owe its save: the chain decides.
                if (encounterMassiveDamageRule(state)) return new Set(actorIds)
                // A damaged actor settles before the move goes on when it holds Concentration, an
                // effect damage may end or repeat a save for, or a passive damage trigger (D220).
                const active = await Promise.all(
                  actorIds.map(async (targetActorId) => {
                    const target = selected.get(targetActorId)
                    if (!target) throw new Error('Damaged movement target is unavailable.')
                    return target.activeEffects.some(answersDamage) ||
                      passiveDamageGrantsOf(target.actor).length ||
                      (
                        await readNativeLiveMovementConcentrationStates({
                          state,
                          targetActorId,
                          targets: selected,
                          projection: spatial.maintenanceProjection,
                          capture
                        })
                      ).length
                      ? targetActorId
                      : null
                  })
                )
                return new Set(active.filter((id): id is string => id !== null))
              },
        settleTerminal: async (plan) => {
          if (plan.executions.length) {
            for (const { plan: settlement } of plan.mechanicsPlan.settlements)
              finalActors.set(settlement.updatedActor.id, settlement.updatedActor)
            stageTerminalSettlement(plan)
          }
          return projectPreparedSpatialMovementReceipt(plan)
        }
      }),
    spatialSettlement: (plan) => {
      for (const { plan: settlement } of plan.mechanicsPlan.settlements)
        finalActors.set(settlement.updatedActor.id, settlement.updatedActor)
      return { kind: 'SPATIAL', plan }
    },
    prepareConcentration: async ({ executionOrdinal, ...args }) => {
      const prepared = await prepareNativeLiveMovementConcentration({
        ...args,
        state,
        userId,
        autoRoll,
        occurrenceId: step.occurrenceId,
        sourceCommandId: step.executionCommandId,
        occurredAt: step.occurredAt,
        source: { executionOrdinal },
        capture,
        runtime,
        random,
        discoverFailedSave: context.discoverFailedSave,
        committedExecutions: context.committedExecutions,
        loadLiveTarget: captured.loadLiveTarget
      })
      for (const target of prepared.targets.values()) finalActors.set(target.actor.id, target.actor)
      for (const plan of prepared.settlements)
        if (plan.kind === 'END' || plan.kind === 'CHECK')
          for (const id of plan.execution.result.applicationOutputs.cleanup?.removedZoneIds ?? [])
            removedZoneIds.add(id)
      return {
        ...prepared,
        settlements: prepared.settlements.map((plan) => ({
          kind: 'CONCENTRATION' as const,
          plan
        }))
      }
    }
  }
}

/**
 * The receipts a continuation's settlements persist as (a contact's damage ends and grants settle
 * with it, D220), the releases a terminal move owes (a zone left, a held effect ended by moving),
 * and the rule output of the actors it leaves; `finalActors` gathers each actor those releases
 * change.
 */
export function nativeMovementSettlementInputs(input: {
  state: EncounterRunState
  actors: readonly EncounterRunActorState[]
  finalActors: Map<string, EncounterRunActorState>
  planned: {
    outcome: SceneSpatialPreparation['outcome']
    settlements: readonly NativeLiveMovementSettlement[]
    /** Every target as the move's settled children left it: a release never sees an effect a child already ended. */
    targets: ReadonlyMap<string, { activeEffects: ActiveRuleEffectRecord[] }>
  }
}) {
  const { state, actors, finalActors, planned } = input
  const { targets } = planned
  const settlementInputs = planned.settlements.map((settlement): LiveSessionMovementSettlement => {
    if (settlement.kind === 'CONCENTRATION') {
      const { plan } = settlement
      if (plan.kind === 'DAMAGE_END') {
        const { kind, damageEnd, endedEffect, removedConditionIds } = plan
        return liveSessionMovementSettlementSchema.parse({
          kind,
          damageEnd,
          endedEffect,
          removedConditionIds
        })
      }
      if (plan.kind === 'DAMAGE_GRANT') {
        const { kind, damageGrant, createdEffect } = plan
        return liveSessionMovementSettlementSchema.parse({ kind, damageGrant, createdEffect })
      }
      return liveSessionMovementSettlementSchema.parse({
        kind:
          plan.kind === 'END'
            ? 'CONCENTRATION_END'
            : plan.kind === 'CHECK'
              ? 'CONCENTRATION'
              : plan.kind,
        execution: plan.execution
      })
    }
    if (settlement.kind === 'PASSAGE')
      return liveSessionMovementSettlementSchema.parse({
        kind: 'PASSAGE',
        actorId: settlement.plan.actor.id,
        consumption: settlement.plan.consumption,
        consumedGrants: settlement.plan.consumedGrants,
        createdEffects: settlement.plan.createdEffects
      })
    return liveSessionMovementSettlementSchema.parse({
      kind: 'SPATIAL',
      executions: settlement.plan.executions,
      transitions: [
        ...new Set(settlement.plan.executions.map((entry) => entry.candidate.candidate.effectId))
      ]
        .sort()
        .map((effectId) => {
          const effect = settlement.plan.effects.get(effectId)
          if (!effect) throw new Error('Prepared movement spatial effect is missing.')
          return { effectId, transition: spatialEffectTransition(effect) }
        })
    })
  })
  // A creature that left a zone holding it until it leaves, or that moved while holding an effect
  // until it moved, is released after every other contact.
  const outcome = planned.outcome.kind === 'TERMINAL' ? planned.outcome : null
  const releases = [
    ...(outcome?.areaDepartures ?? []).map((departure) => ({
      kind: 'AREA_DEPARTURE' as const,
      key: { departure },
      holderActorId: departure.holderActorId,
      isHeld: (effect: ActiveRuleEffectRecord) => endsOnLeavingZone(effect, departure.zoneEffectId)
    })),
    ...(outcome?.moveEnds ?? []).map((moveEnd) => ({
      kind: 'MOVE_END' as const,
      key: { moveEnd },
      holderActorId: moveEnd.holderActorId,
      isHeld: (effect: ActiveRuleEffectRecord) => effect.id === moveEnd.effectId
    }))
  ]
  // Each release sees the holder without the effects the releases before it ended, as the commit does.
  const remainingEffects = new Map<string, ActiveRuleEffectRecord[]>()
  for (const release of releases) {
    const holderEffects =
      remainingEffects.get(release.holderActorId) ??
      targets.get(release.holderActorId)?.activeEffects
    const endedEffect = holderEffects?.find(release.isHeld)
    if (!holderEffects || !endedEffect) throw new Error('Movement release holder is missing.')
    remainingEffects.set(
      release.holderActorId,
      holderEffects.filter((effect) => effect.id !== endedEffect.id)
    )
    settlementInputs.push(
      liveSessionMovementSettlementSchema.parse({
        kind: release.kind,
        ...release.key,
        endedEffect,
        removedConditionIds: encounterEscapeEndedConditionIds(holderEffects, endedEffect.id)
      })
    )
    for (const actor of encounterActorsAfterEscape({
      encounterId: state.id,
      actors: actors.map((entry) => finalActors.get(entry.id)!),
      holderId: release.holderActorId,
      holderEffects,
      activeEffectId: endedEffect.id
    }))
      finalActors.set(actor.id, actor)
  }
  const ruleFacts =
    planned.outcome.kind === 'TERMINAL' || settlementInputs.length
      ? buildEncounterActorRuleFacts({
          actors: actors.map((actor) => finalActors.get(actor.id)!)
        })
      : null
  const rules = ruleFacts
    ? bindEncounterActorRuleOutputToFacts(
        reconcileEncounterActorRuleOutput(
          evaluateInstalledEncounterActors({ gameSystemId: state.gameSystemId, facts: ruleFacts }),
          ruleFacts
        ),
        ruleFacts
      )
    : null
  return { settlementInputs, rules }
}

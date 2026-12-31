import { resourceOwner } from '@artificer-toolkit/rules-runtime/character/characterNativeActionResources'
import type { CharacterRuleEvaluationResult } from '@artificer-toolkit/rules-runtime/character/characterRuleEvaluation'
import { deriveEncounterCharacterMechanicsEventCommandId } from '@artificer-toolkit/rules-runtime/encounterCharacterMechanicsBatch'
import type { CharacterResourceRestore } from '@artificer-toolkit/rules-runtime/encounterInitiativeRestores'
import type { EncounterMechanicsBatchInput } from '@artificer-toolkit/rules-runtime/encounterMechanicsBatchPlan'
import type {
  EncounterRunActorState,
  EncounterRunState
} from '@artificer-toolkit/schema/projections/encounterRunState'
import type { TurnCoordinatorRootDto } from '@artificer-toolkit/schema/shared/ruleExecutionTurnPending'

import { readCharacterMaximumHitPoints } from './characterMaximumHitPoints.js'
import type { EncounterMechanicsBatchResult } from './mechanicsBatchPersistence.js'
import type { EncounterCharacterWriteTransaction } from './ports.js'
import type { EncounterDocument } from './store.js'

/** The pools a Character's turn resets are checked against. */
export type EncounterTurnResetCharacterRules = {
  output: Pick<CharacterRuleEvaluationResult['output'], 'resources'>
}

/**
 * Restores the entering Character's pools that the sealed turn reset: those staged to refill at the
 * start of its turn, and those whose recharge roll succeeded. The pools are held on the Character,
 * so they are written as one Character mechanics batch under a command id fixed by the occurrence
 * (a replayed commit never restores twice), after every stage that plans against the Character's
 * stream version. A pool that moved since the turn was planned is stale.
 */
export async function persistEncounterCharacterTurnResets(
  ctx: EncounterCharacterWriteTransaction,
  input: {
    state: EncounterRunState
    campaign: EncounterDocument<'campaigns'>
    actors: readonly EncounterRunActorState[]
    root: TurnCoordinatorRootDto
    occurrenceId: string
    occurredAt: string
  },
  callbacks: {
    readCharacterRules(
      campaign: EncounterDocument<'campaigns'>,
      characterId: string
    ): Promise<EncounterTurnResetCharacterRules | null>
    applyMechanics(
      batch: Omit<EncounterMechanicsBatchInput, 'expectedCharacterStreamVersion'>
    ): Promise<EncounterMechanicsBatchResult>
  }
): Promise<void> {
  const { state, root, occurrenceId } = input
  const planned = [
    ...(root.stagedTurnStartChargeResets ?? []).flatMap((reset) =>
      'poolId' in reset
        ? [{ ...reset, resetKind: 'TURN_START' as const, minimumRoll: undefined }]
        : []
    ),
    ...(root.completedRechargePlan?.executions ?? []).flatMap(({ candidate, recharged }) =>
      'poolId' in candidate && recharged
        ? [
            {
              ...candidate,
              resetKind: 'RECHARGE_ROLL' as const,
              minimumRoll: candidate.policy.minimumRoll
            }
          ]
        : []
    )
  ]
  if (planned.length === 0) return
  const enteringId = root.proposedTerminalTransition.currentActorId
  const actor = input.actors.find(({ id }) => id === enteringId)
  if (
    actor?.kind !== 'CHARACTER' ||
    actor.frozenState ||
    planned.some((entry) => entry.actorId !== actor.id) ||
    new Set(planned.map((entry) => entry.poolId)).size !== planned.length
  )
    throw new Error('Live Session Character turn reset owner is stale.')
  const rules = await callbacks.readCharacterRules(input.campaign, actor.sourceId)
  const row = await ctx.ports.readCharacterRow(actor.sourceId)
  if (!rules || !row) throw new Error('Live Session Character turn reset owner is stale.')
  const restores = planned.map((entry): CharacterResourceRestore => {
    const pool = rules.output.resources.find(({ poolId }) => poolId === entry.poolId)
    if (
      !pool ||
      pool.maximum === null ||
      pool.remaining === null ||
      pool.chargeId !== entry.chargeId ||
      pool.resetKind !== entry.resetKind ||
      pool.rechargeMinimumRoll !== entry.minimumRoll ||
      pool.rawUsed !== entry.beforeUsed
    )
      throw new Error('Live Session Character turn reset pool is stale.')
    return {
      poolId: pool.poolId,
      chargeId: pool.chargeId,
      owner: resourceOwner(pool),
      beforeUsed: pool.rawUsed,
      afterUsed: 0,
      beforeRemaining: pool.remaining,
      afterRemaining: pool.maximum
    }
  })
  await callbacks.applyMechanics({
    encounterId: state.id,
    targetActorId: actor.id,
    expectedEncounterVersion: state.version,
    occurrenceId,
    sourceCommandId: root.rootCommandId,
    commandId: deriveEncounterCharacterMechanicsEventCommandId({
      occurrenceId,
      sourceCommandId: root.rootCommandId,
      phase: 'TURN_RESET',
      ordinal: 0,
      targetCharacterId: actor.sourceId
    }),
    occurredAt: input.occurredAt,
    applications: [],
    characterResourceRestores: restores,
    effectiveMaximumHitPoints: await readCharacterMaximumHitPoints(ctx, row.play),
    forceVersionAdvance: false
  })
}

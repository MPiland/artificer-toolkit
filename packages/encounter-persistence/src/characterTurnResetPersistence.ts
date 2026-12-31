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
 * stream version.
 *
 * The Character's Sheet may have changed since the turn was planned, so each pool is restored from
 * its current value: one already full needs nothing, and one spent further is refilled all the same.
 * A pool that is gone, or whose charge, reset or roll no longer matches what was planned, is left
 * as it is, and the next turn plans against what it says then. So does a Character who has left.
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
    planned.some((entry) => entry.actorId !== actor.id) ||
    new Set(planned.map((entry) => entry.poolId)).size !== planned.length
  )
    throw new Error('Live Session Character turn reset owner is stale.')
  if (actor.frozenState) return
  const rules = await callbacks.readCharacterRules(input.campaign, actor.sourceId)
  const row = await ctx.ports.readCharacterRow(actor.sourceId)
  if (!rules || !row) return
  const restores = planned.flatMap((entry): CharacterResourceRestore[] => {
    const pool = rules.output.resources.find(({ poolId }) => poolId === entry.poolId)
    if (
      !pool ||
      pool.maximum === null ||
      pool.remaining === null ||
      pool.rawUsed === 0 ||
      pool.remaining >= pool.maximum ||
      pool.chargeId !== entry.chargeId ||
      pool.resetKind !== entry.resetKind ||
      pool.rechargeMinimumRoll !== entry.minimumRoll
    )
      return []
    return [
      {
        poolId: pool.poolId,
        chargeId: pool.chargeId,
        owner: resourceOwner(pool),
        beforeUsed: pool.rawUsed,
        afterUsed: 0,
        beforeRemaining: pool.remaining,
        afterRemaining: pool.maximum
      }
    ]
  })
  if (restores.length === 0) return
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

import type {
  DamageSaveFailedSaveChoiceDto,
  FailedSaveSpendDto,
  HeldDamageSaveDto
} from '@artificer-toolkit/schema/shared/ruleExecutionFailedSaveChoice'
import type { EncounterRunState } from '@artificer-toolkit/schema/projections/encounterRunState'

import {
  projectEncounterActionTarget,
  type ProjectableCharacterFacts
} from './encounterActionProjection.js'
import { featureChargeUsed } from './encounterActorState.js'
import { deriveEncounterCharacterMechanicsEventCommandId } from './encounterCharacterMechanicsBatch.js'
import { concentrationCommandId } from './encounterConcentrationIdentity.js'
import {
  characterFailedSaveSpends,
  creatureAfterFailedSaveSpends
} from './encounterEffectFailedSave.js'
import {
  planEncounterMechanicsBatch,
  type EncounterMechanicsBatchInput
} from './encounterMechanicsBatchPlan.js'
import type { MovementTarget } from './encounterMovementTargets.js'

/** The Sheet batch that spends the use a Character turned its failed damage save into a success with. */
export function failedDamageSaveSpendBatch(input: {
  encounter: Pick<EncounterRunState, 'id' | 'version'>
  occurrenceId: string
  target: { id: string; sourceId: string }
  effectiveMaximumHitPoints: number
  spend: FailedSaveSpendDto
  occurredAt: string
}): Omit<EncounterMechanicsBatchInput, 'expectedCharacterStreamVersion'> {
  const { encounter, occurrenceId, target } = input
  const sourceCommandId = concentrationCommandId(occurrenceId)
  return {
    encounterId: encounter.id,
    targetActorId: target.id,
    expectedEncounterVersion: encounter.version,
    occurrenceId,
    sourceCommandId,
    commandId: deriveEncounterCharacterMechanicsEventCommandId({
      occurrenceId,
      sourceCommandId,
      phase: 'FAILED_DAMAGE_SAVE',
      ordinal: 0,
      targetCharacterId: target.sourceId
    }),
    occurredAt: input.occurredAt,
    applications: [],
    effectiveMaximumHitPoints: input.effectiveMaximumHitPoints,
    forceVersionAdvance: true,
    ...characterFailedSaveSpends([input.spend])
  }
}

/** The creature with the use its choice took spent, and what the commit will have spent. */
export function spendFailedDamageSaveUse<Facts extends ProjectableCharacterFacts>(input: {
  encounter: EncounterRunState
  userId: string
  occurrenceId: string
  target: MovementTarget<Facts>
  spend: FailedSaveSpendDto
  occurredAt: string
}): {
  target: MovementTarget<Facts>
  spent: NonNullable<DamageSaveFailedSaveChoiceDto['spent']>
} {
  const { encounter, target, spend } = input
  const { actor, characterFacts } = target
  if (actor.kind !== 'CHARACTER') {
    if (spend.source.kind !== 'CREATURE_FEATURE')
      throw new Error('The failed damage save spends no use of its creature.')
    const beforeUsed = featureChargeUsed(actor, spend.source.ownerFeatureId)
    return {
      target: { ...target, actor: creatureAfterFailedSaveSpends(actor, [spend]) },
      spent: { beforeUsed, afterUsed: beforeUsed + spend.cost, characterStreamVersion: null }
    }
  }
  if (!characterFacts) throw new Error('The failed damage save’s Character is unavailable.')
  const plan = planEncounterMechanicsBatch({
    batch: {
      ...failedDamageSaveSpendBatch({
        encounter,
        occurrenceId: input.occurrenceId,
        target: actor,
        effectiveMaximumHitPoints: target.effectiveMaximumHitPoints,
        spend,
        occurredAt: input.occurredAt
      }),
      sheetMaximumHitPoints: target.sheetMaximumHitPoints,
      expectedCharacterStreamVersion: characterFacts.active.play.streamVersion
    },
    actor,
    userId: input.userId,
    characterFacts
  })
  const [pool] = plan.failedSavePoolConsumptions
  if (!pool) throw new Error('The failed damage save’s use is no longer available.')
  const projected = projectEncounterActionTarget({
    target,
    actor: plan.updatedActor,
    plan,
    campaignId: encounter.campaignId,
    gameSystemId: encounter.gameSystemId,
    occurredAt: input.occurredAt
  })
  return {
    // Only the pool and the Sheet version move; what auras and defenses gave the target stays.
    target: {
      ...target,
      actor: projected.actor,
      characterFacts: projected.characterFacts,
      characterCurrentness: projected.characterCurrentness,
      effectiveRulePolicyOutput: projected.effectiveRulePolicyOutput
    },
    spent: {
      beforeUsed: pool.beforeUsed,
      afterUsed: pool.afterUsed,
      characterStreamVersion: plan.characterStreamVersion
    }
  }
}

/** The effect whose die a d20 window added to the save before it was held; the save's commit ends it. */
export const heldDamageSaveDieEffectId = ({ d20 }: HeldDamageSaveDto): string | null =>
  d20.addedDice?.find(({ spentEffectId }) => spentEffectId)?.spentEffectId ?? null

/** Whether a settled damage save's d20 failed, whatever its creature then made of it. */
export const damageSaveRollFailed = (output: {
  outcome: 'SAVE_SUCCESS' | 'SAVE_FAILURE'
  failedSaveChoice?: DamageSaveFailedSaveChoiceDto | undefined
}): boolean =>
  output.outcome === 'SAVE_FAILURE' || output.failedSaveChoice?.decision.selection === 'USE'

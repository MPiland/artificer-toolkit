import type {
  EncounterRunActorState,
  EncounterRunState
} from '@artificer-toolkit/schema/projections/encounterRunState'
import type {
  DamageSaveFailedSaveChoiceDto,
  FailedSaveSpendDto
} from '@artificer-toolkit/schema/shared/ruleExecutionFailedSaveChoice'
import { featureChargeUsed } from '@artificer-toolkit/rules-runtime/encounterActorState'
import { failedDamageSaveSpendBatch } from '@artificer-toolkit/rules-runtime/encounterFailedDamageSave'
import { creatureAfterFailedSaveSpends } from '@artificer-toolkit/rules-runtime/encounterEffectFailedSave'

import { writeSettledActor } from './actionSourceSpend.js'
import { readEncounterActorMaximumHitPoints } from './characterMaximumHitPoints.js'
import type { persistEncounterTurnCommit } from './turnCommitPersistence.js'
import type { EncounterWriteContext } from './store.js'

/** Spends a Creature's own charges for the failed saves it turned into successes, after their outcome. */
export const settleCreatureFailedSaveSpends = (
  ctx: EncounterWriteContext,
  input: {
    encounterId: string
    creature: EncounterRunActorState
    spends: readonly FailedSaveSpendDto[]
  }
): Promise<EncounterRunActorState> =>
  writeSettledActor(ctx, {
    encounterId: input.encounterId,
    before: input.creature,
    after: creatureAfterFailedSaveSpends(input.creature, input.spends)
  })

/** Spends the use a creature turned its failed damage save into a success with, exactly as it was planned. */
export async function settleFailedDamageSaveSpend(
  ctx: EncounterWriteContext,
  input: {
    encounter: Pick<EncounterRunState, 'id' | 'version'>
    occurrenceId: string
    creature: EncounterRunActorState
    choice: DamageSaveFailedSaveChoiceDto
    occurredAt: string
  },
  applyMechanics: Parameters<typeof persistEncounterTurnCommit>[2]['applyMechanics']
): Promise<EncounterRunActorState> {
  const { creature, encounter } = input
  const { spend } = input.choice.decision
  const { spent } = input.choice
  if (!spend || !spent) return creature
  if (creature.kind !== 'CHARACTER') {
    if (
      spend.source.kind !== 'CREATURE_FEATURE' ||
      featureChargeUsed(creature, spend.source.ownerFeatureId) !== spent.beforeUsed
    )
      throw new Error('The failed damage save’s use changed before it was spent.')
    return settleCreatureFailedSaveSpends(ctx, {
      encounterId: encounter.id,
      creature,
      spends: [spend]
    })
  }
  const effectiveMaximumHitPoints = await readEncounterActorMaximumHitPoints(ctx, {
    encounterId: encounter.id,
    actor: creature
  })
  if (effectiveMaximumHitPoints === null)
    throw new Error('The failed damage save’s Character has no play record.')
  const applied = await applyMechanics(
    failedDamageSaveSpendBatch({ ...input, target: creature, effectiveMaximumHitPoints, spend })
  )
  const [pool] = applied.failedSavePoolConsumptions
  if (
    pool?.beforeUsed !== spent.beforeUsed ||
    pool.afterUsed !== spent.afterUsed ||
    applied.characterStreamVersion !== spent.characterStreamVersion
  )
    throw new Error('The failed damage save’s use changed before it was spent.')
  return applied.updatedActor
}

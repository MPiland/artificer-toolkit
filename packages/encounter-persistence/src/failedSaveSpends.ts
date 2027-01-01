import type { EncounterRunActorState } from '@artificer-toolkit/schema/projections/encounterRunState'
import type { FailedSaveSpendDto } from '@artificer-toolkit/schema/shared/ruleExecutionFailedSaveChoice'
import { featureChargeUsed } from '@artificer-toolkit/rules-runtime/encounterActorState'
import type { EncounterMechanicsBatchInput } from '@artificer-toolkit/rules-runtime/encounterMechanicsBatchPlan'

import { settleActionSourceSpend } from './actionSourceSpend.js'
import type { EncounterWriteContext } from './store.js'

/** The Sheet pools a Character's mechanics batch spends for the failed saves it turned into successes. */
export function characterFailedSaveSpends(
  spends: readonly FailedSaveSpendDto[]
): Pick<EncounterMechanicsBatchInput, 'characterFailedSaveSpends'> {
  const pools = spends.flatMap(({ source, owner, cost, maximum }) =>
    owner ? [{ owner, chargeId: source.chargeId, cost, maximum }] : []
  )
  return pools.length ? { characterFailedSaveSpends: pools } : {}
}

/**
 * Spends a Creature's own charges for the failed saves it turned into successes, after their outcome. A
 * charge with too little left by then is not spent: the choice stands, as a Sheet pool's does.
 */
export async function settleCreatureFailedSaveSpends(
  ctx: EncounterWriteContext,
  input: {
    encounterId: string
    creature: EncounterRunActorState
    spends: readonly FailedSaveSpendDto[]
  }
): Promise<EncounterRunActorState> {
  let { creature } = input
  for (const { source, cost, maximum } of input.spends) {
    if (source.kind !== 'CREATURE_FEATURE') continue
    const { ownerFeatureId, chargeId } = source
    const beforeUsed = featureChargeUsed(creature, ownerFeatureId)
    if (beforeUsed + cost > maximum) continue
    creature = await settleActionSourceSpend(ctx, {
      encounterId: input.encounterId,
      source: creature,
      spend: {
        featureResourceConsumption: {
          ownerActorId: creature.id,
          ownerFeatureId,
          chargeId,
          cost,
          beforeUsed,
          afterUsed: beforeUsed + cost,
          beforeRemaining: maximum - beforeUsed,
          afterRemaining: maximum - beforeUsed - cost
        },
        actionEconomyTransition: null,
        attackActionTransition: undefined
      },
      economyOverridden: false
    })
  }
  return creature
}

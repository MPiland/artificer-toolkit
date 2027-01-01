import type { EncounterRunActorState } from '@artificer-toolkit/schema/projections/encounterRunState'
import type { FailedSaveSpendDto } from '@artificer-toolkit/schema/shared/ruleExecutionFailedSaveChoice'
import { creatureAfterFailedSaveSpends } from '@artificer-toolkit/rules-runtime/encounterEffectFailedSave'

import { writeSettledActor } from './actionSourceSpend.js'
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

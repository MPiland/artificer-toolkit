import {
  noEncounterRollModeReasons,
  type EncounterRollModeReasons
} from '@artificer-toolkit/rules-runtime/encounterRollModeReasons'
import { rollModeCapabilityRegistry } from '@artificer-toolkit/rules-runtime/platformPolicyModules'
import { pendingEncounterRuleOccurrenceSummaryDtoSchema } from '@artificer-toolkit/schema/api/encounterData'
import type { ServerRuleExecutionPendingSnapshotDto } from '@artificer-toolkit/schema/shared/ruleExecutionPendingSnapshots'
import {
  damageSaveContinuation,
  damageSaveRollPolicy,
  damageSaveRollTrigger
} from '@artificer-toolkit/rules-runtime/encounterConcentration'
import { projectEffectFailedSaveChoice } from '@artificer-toolkit/rules-runtime/encounterTurnPending'
import { damageSaveWindowResume } from '@artificer-toolkit/rules-runtime/encounterD20Window'
import { damageSaveContextBoundApplication } from '@artificer-toolkit/rules-runtime/encounterConcentrationIdentity'
import {
  concentrationCommandId,
  concentrationOccurrenceId
} from '@artificer-toolkit/rules-runtime/encounterConcentrationIdentity'
import type { EncounterDocument } from './store.js'

/**
 * `stored` is the occurrence's `readPendingSnapshot`: the save awaiting its d20, or the d20 window
 * that follows the roll (D168). `snapshot` is always the save as it paused; `window` is the window
 * when that is what pends, and `held` the
 * failed save when its creature's choice is.
 */
export function readNativeConcentrationPending(
  occurrence: EncounterDocument<'encounterRuleOccurrences'>,
  stored: ServerRuleExecutionPendingSnapshotDto | null
) {
  if (occurrence.state !== 'PENDING' || stored === null)
    throw new Error('The concentration occurrence is unavailable.')
  const resumed = stored.snapshotKind === 'KERNEL_EVIDENCE' ? damageSaveWindowResume(stored) : null
  const snapshot = resumed?.save ?? stored
  if (
    snapshot.snapshotKind !== 'KERNEL_EVIDENCE' ||
    snapshot.applicationContext.kind !== 'ENCOUNTER_DAMAGE_SAVE_CHECK' ||
    snapshot.occurrenceId !== occurrence.id ||
    occurrence.id !==
      concentrationOccurrenceId(
        snapshot.applicationContext.parentOccurrenceId,
        damageSaveContextBoundApplication(snapshot.applicationContext)
      ) ||
    occurrence.rootCommandId !== concentrationCommandId(occurrence.id) ||
    snapshot.request.kind !== 'INTEGER_RANGE' ||
    snapshot.request.min !== 1 ||
    snapshot.request.max !== 20
  )
    throw new Error('The concentration occurrence is unavailable.')
  return {
    stored,
    snapshot,
    context: snapshot.applicationContext,
    continuation: damageSaveContinuation(snapshot),
    window: resumed?.window ?? null,
    held: snapshot.heldDamageSave ?? null
  }
}

export function projectNativeConcentrationPending(
  occurrence: EncounterDocument<'encounterRuleOccurrences'>,
  pendingSnapshot: ServerRuleExecutionPendingSnapshotDto,
  reasons: EncounterRollModeReasons = noEncounterRollModeReasons
) {
  const { snapshot, context, window, held } = readNativeConcentrationPending(
    occurrence,
    pendingSnapshot
  )
  if (window) throw new Error('A damage save window projects as a d20 window.')
  if (held)
    return projectEffectFailedSaveChoice(
      {
        occurrenceId: occurrence.id,
        occurrenceVersion: occurrence.version,
        encounterVersion: occurrence.expectedEncounterVersion
      },
      held
    )
  const save = damageSaveRollPolicy(context)
  return pendingEncounterRuleOccurrenceSummaryDtoSchema.parse({
    kind: 'D20_EVIDENCE',
    occurrenceId: occurrence.id,
    occurrenceVersion: occurrence.version,
    encounterVersion: occurrence.expectedEncounterVersion,
    // The damaged holder makes the save; its controllers and the GM answer it.
    rollerActorId: context.application.targetActorId,
    trigger: damageSaveRollTrigger(context),
    request: {
      requestId: snapshot.request.requestId,
      min: 1,
      max: 20,
      rollMode: save.rollMode,
      keep: save.keep,
      rollModes: rollModeCapabilityRegistry.offeredRollModes(snapshot.graph.source.gameSystemId),
      derivedRollModeReasons: reasons({
        rollMode: save.rollMode,
        contributors: save.contributors
      }),
      ...(save.addedDice ? { addedDice: save.addedDice } : {})
    },
    allowedResponses: ['ENTER_DICE', 'SYSTEM_ROLL']
  })
}

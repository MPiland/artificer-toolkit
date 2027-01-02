import type { EffectFailedSaveChoiceDto } from '@artificer-toolkit/schema/shared/ruleExecutionFailedSaveChoice'

type PendingEvidence = {
  d20Policy: unknown
  diceStage: unknown
  failedSaveChoice?: EffectFailedSaveChoiceDto | undefined
}

/** Whether a paused effect or contact waits on its creature's choice about the save it just failed. */
export function awaitsFailedSaveChoice<Pending extends Pick<PendingEvidence, 'failedSaveChoice'>>(
  pending: Pending
): pending is Pending & { failedSaveChoice: EffectFailedSaveChoiceDto & { decision: null } } {
  return pending.failedSaveChoice?.decision === null
}

/**
 * Whether a paused spatial contact waits on its zone's damage dice rather than a save: the dice a
 * resolved save rolls once no choice about it waits, or those of an outcome with no save (D144).
 */
export function awaitsSpatialDamageDice(pending: PendingEvidence) {
  return (Boolean(pending.diceStage) && !awaitsFailedSaveChoice(pending)) || !pending.d20Policy
}

/**
 * The actor whose roll a pending spatial contact waits on: the contacted creature for its save
 * and for its choice about a failed one, then the zone's source for its damage dice (ADR 0034 decision 3).
 * A zone with no source actor falls back to the contacted creature, whom the GM also controls.
 */
export function spatialPendingRollerActorId(
  pending: PendingEvidence & {
    candidate: { sourceActorId: string | null; targetActorId: string }
  }
): string {
  return awaitsSpatialDamageDice(pending)
    ? (pending.candidate.sourceActorId ?? pending.candidate.targetActorId)
    : pending.candidate.targetActorId
}

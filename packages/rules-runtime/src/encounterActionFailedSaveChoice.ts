import { checksumRuleDocument } from '@artificer-toolkit/shared/rules'
import type { FailedSaveChoiceDecisionDto } from '@artificer-toolkit/schema/shared/ruleExecutionFailedSaveChoice'
import type { EncounterPausePayload } from '@artificer-toolkit/schema/shared/encounterPause'

import type { EncounterSealedChoiceSelection } from './encounterSealedChoice.js'
import {
  continueNativeActionAfterTest,
  type ResumedNativeActionGraphs
} from './encounterActionExecution.js'
import { reconstructNativeActionTest } from './encounterActionTestReconstruction.js'
import { encounterTargetFailedSaveChoice } from './encounterAreaFailedSaveChoice.js'
import {
  decideEncounterFailedSaveChoice,
  encounterFailedSaveChoiceAudit
} from './encounterFailedSaveChoice.js'
import type { EncounterFailedSaveChoiceCandidate } from './encounterFailedSaveDiscovery.js'

type ActionSource = Omit<
  Parameters<typeof continueNativeActionAfterTest>[0],
  'boundary' | 'effectivePath' | 'failedSaveChoice' | 'followUp' | 'followUpSaveChoice' | 'resume'
>
type RetainedOutcome = Extract<
  NonNullable<ResumedNativeActionGraphs['twoPhase']>,
  { phase: 'OUTCOME' }
>
type CurrentChoice = {
  candidate: EncounterFailedSaveChoiceCandidate
  targetStateChecksum: string
}

/**
 * Answers a single-target action's held failed-save choice. The failed TEST is rebuilt from the
 * retained faces, the creature's decision is checked against the offer and its uses as they are now,
 * and the OUTCOME that decision selects continues. Nothing is spent here: the returned record names
 * the use for the action's commit.
 */
export async function resolveNativeActionFailedSaveChoice(
  input: ActionSource &
    CurrentChoice & {
      offer: EncounterPausePayload<'FAILED_SAVE_CHOICE'>
      /** The OUTCOME a held follow-up save was rolled in; null for a failed TEST. */
      outcome: RetainedOutcome | null
      selection: EncounterSealedChoiceSelection
    }
) {
  const boundary = await reconstructNativeActionTest({
    ...input,
    execution: input.offer.originalExecution,
    d20: input.offer.originalD20
  })
  return continueNativeActionDecidedFailedSave({
    ...input,
    boundary,
    decision: await decideEncounterFailedSaveChoice({ ...input, boundary })
  })
}

/** Continues a single-target action from the failed save its target has decided about. */
export async function continueNativeActionDecidedFailedSave(
  input: ActionSource & {
    boundary: Parameters<typeof continueNativeActionAfterTest>[0]['boundary']
    offer: EncounterPausePayload<'FAILED_SAVE_CHOICE'>
    outcome: RetainedOutcome | null
    decision: FailedSaveChoiceDecisionDto
    candidate: EncounterFailedSaveChoiceCandidate
  }
) {
  const { boundary, candidate, offer } = input
  const audit = encounterFailedSaveChoiceAudit(offer, input.decision)
  return {
    execution: await continueNativeActionAfterTest({
      ...input,
      onHit: input.outcome?.onHit ?? null,
      failedSaveChoice: audit,
      followUp: offer.followUp
    }),
    failedSave: encounterTargetFailedSaveChoice({ audit, candidate, boundary })
  }
}

/**
 * Rebuilds the record of a decision a paused OUTCOME kept through its resume, so the completed action
 * still names what it used and the use it cost.
 */
export async function replayNativeActionFailedSaveChoice(
  input: ActionSource & CurrentChoice & { outcome: RetainedOutcome }
) {
  const { outcome } = input
  const audit = outcome.failedSaveChoice
  if (!audit) throw new Error('The retained action OUTCOME holds no failed-save decision.')
  const boundary = await reconstructNativeActionTest({
    ...input,
    execution: outcome.testExecution,
    d20: outcome.testRollEvidence
  })
  if (
    input.targetStateChecksum !== audit.targetStateChecksum ||
    (!audit.followUpD20 &&
      checksumRuleDocument(boundary.d20Policy) !== checksumRuleDocument(audit.d20))
  )
    throw new Error('The retained failed-save decision is stale.')
  return encounterTargetFailedSaveChoice({ audit, candidate: input.candidate, boundary })
}

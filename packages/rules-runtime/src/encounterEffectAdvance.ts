import type {
  ServerRuleExecutionContinuationDto,
  ServerRuleExecutionD20PolicyDto
} from '@artificer-toolkit/schema/shared/rulesExecution'
import type { EffectFailedSaveChoiceDto } from '@artificer-toolkit/schema/shared/ruleExecutionFailedSaveChoice'

import { decidedEffectInput, resumeFailedEffectSave } from './encounterEffectFailedSave.js'
import { EncounterConflictError } from './encounterErrors.js'
import type { EncounterResponseAnswer } from './encounterEvidenceAnswer.js'
import type { EncounterAutoRollByActorId } from './encounterEvidenceMode.js'
import {
  encounterFailedSaveChoicePin,
  openEncounterFailedSaveChoice
} from './encounterFailedSaveChoice.js'
import type { EncounterFailedSaveChoiceCandidate } from './encounterFailedSaveDiscovery.js'
import {
  settleAutomaticSpatialEvidence,
  type SpatialD20Roll
} from './encounterSpatialCandidateExecution.js'
import { awaitsFailedSaveChoice } from './encounterSpatialPendingRoller.js'
import {
  executeTargetBoundActiveRuleEffectWithPause,
  resumeTargetBoundActiveRuleEffectWithAnswer,
  type TargetBoundActiveRuleEffectExecutionInput,
  type TargetBoundActiveRuleEffectExecutionResult
} from './targetBoundActiveRuleEffectExecutor.js'

/** What a paused effect waits on: its save's policy, that save's resolved d20 and its failed save's choice. */
export type PausedEffectEvidence = {
  d20Policy: ServerRuleExecutionD20PolicyDto | null
  diceStage: SpatialD20Roll | null
  failedSaveChoice?: EffectFailedSaveChoiceDto | undefined
}

/**
 * Runs one effect or zone against its creature as far as it goes: to its outcome, or to the next thing
 * somebody must answer. `answered` resumes a paused one. Automatic dice roll themselves, and a failed
 * save stops before any of the failure's dice when its creature has something to turn it into a success
 * with; that is asked once, when the save's d20 lands.
 */
export async function advanceEffect(input: {
  effectInput: TargetBoundActiveRuleEffectExecutionInput
  candidate: { sourceActorId: string | null; targetActorId: string }
  answered: {
    evidence: PausedEffectEvidence
    continuation: ServerRuleExecutionContinuationDto
    resolution: EncounterResponseAnswer | undefined
  } | null
  /** What the creature may use now; `answering` reads an offer already made, emptied or not. */
  discoverFailedSave(answering: boolean): Promise<EncounterFailedSaveChoiceCandidate | null>
  autoRoll: EncounterAutoRollByActorId
  random: (maxExclusive: number) => number
}): Promise<
  | {
      kind: 'COMPLETE'
      result: TargetBoundActiveRuleEffectExecutionResult
      failedSaveChoice: EffectFailedSaveChoiceDto | undefined
    }
  | {
      kind: 'PAUSED'
      continuation: ServerRuleExecutionContinuationDto
      evidence: PausedEffectEvidence
    }
> {
  const { answered } = input
  const evidence = answered?.evidence
  let { failedSaveChoice } = evidence ?? {}
  let effectInput = decidedEffectInput(
    input.effectInput,
    failedSaveChoice,
    evidence?.d20Policy ?? null
  )
  let run: Parameters<typeof settleAutomaticSpatialEvidence>[0]['result']
  let d20: SpatialD20Roll | null = null
  if (!answered) run = await executeTargetBoundActiveRuleEffectWithPause(effectInput)
  else if (awaitsFailedSaveChoice(answered.evidence)) {
    const { resolution } = answered
    if (resolution?.kind !== 'DECLINE' && resolution?.kind !== 'OPTION')
      throw new EncounterConflictError('A failed-save choice is required.')
    d20 = answered.evidence.diceStage
    const decided = await resumeFailedEffectSave({
      effectInput,
      policy: answered.evidence.d20Policy,
      roll: d20,
      pin: answered.evidence.failedSaveChoice.pin,
      candidate: await input.discoverFailedSave(true),
      selection: resolution
    })
    ;({ effectInput, result: run, choice: failedSaveChoice } = decided)
  } else {
    const { resolution } = answered
    if (
      resolution?.kind !== 'ENTER_DICE' &&
      resolution?.kind !== 'ENTER_INTEGER' &&
      resolution?.kind !== 'SYSTEM_ROLL'
    )
      throw new EncounterConflictError('Effect evidence is required.')
    ;({ result: run, d20 } = await resumeTargetBoundActiveRuleEffectWithAnswer({
      effectInput,
      continuation: answered.continuation,
      policy: answered.evidence.d20Policy,
      diceStage: answered.evidence.diceStage,
      answer: resolution,
      random: input.random
    }))
  }
  // A save that resolves without any more dice leaves no policy behind it to hold the choice with.
  const savePolicy =
    'continuation' in run ? run.evidencePolicy : (answered?.evidence.d20Policy ?? null)
  const settled = await settleAutomaticSpatialEvidence({
    effectInput,
    candidate: input.candidate,
    result: run,
    d20,
    autoRoll: input.autoRoll,
    random: input.random,
    ...(evidence?.diceStage ? {} : { offerFailedSave: () => input.discoverFailedSave(false) })
  })
  if (settled.failedSave) {
    const { runtime, occurrenceId } = effectInput
    const choice = await openEncounterFailedSaveChoice({
      runtime,
      occurrenceId,
      candidate: settled.failedSave
    })
    return {
      kind: 'PAUSED',
      continuation: choice.continuation,
      evidence: {
        d20Policy: savePolicy,
        diceStage: settled.d20,
        failedSaveChoice: {
          pin: encounterFailedSaveChoicePin(
            settled.failedSave,
            savePolicy?.savingThrowAbilityDefinitionId ?? null
          ),
          decision: null
        }
      }
    }
  }
  return 'continuation' in settled.result
    ? {
        kind: 'PAUSED',
        continuation: settled.result.continuation,
        evidence: {
          d20Policy: settled.result.evidencePolicy,
          diceStage: settled.d20,
          failedSaveChoice
        }
      }
    : { kind: 'COMPLETE', result: settled.result, failedSaveChoice }
}

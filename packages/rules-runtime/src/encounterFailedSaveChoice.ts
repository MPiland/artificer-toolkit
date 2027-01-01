import {
  sealFailedSaveChoicePin,
  type EncounterFailedSaveChoicePinDto,
  type FailedSaveChoiceAuditDto,
  type FailedSaveChoiceDecisionDto
} from '@artificer-toolkit/schema/shared/ruleExecutionFailedSaveChoice'
import type {
  ServerCompletedRuleExecutionDto,
  ServerRuleExecutionContinuationDto,
  ServerRuleExecutionD20EvidenceDto,
  ServerRuleExecutionD20PolicyDto
} from '@artificer-toolkit/schema/shared/rulesExecution'
import { checksumRuleDocument } from '@artificer-toolkit/shared/rules'

import {
  hasFailedSaveUseLeft,
  type EncounterFailedSaveChoiceCandidate
} from './encounterFailedSaveDiscovery.js'
import type { FailedSaveSuccessUse } from './encounterFailedSaveSuccesses.js'
import type { RulesRuntimeService } from './rulesRuntimeService.js'
import {
  chosenEncounterSealedOption,
  openEncounterAuthoredChoice,
  settleEncounterSealedChoice,
  type EncounterSealedChoiceSelection
} from './encounterSealedChoice.js'

const LABEL = 'Failed-save choice'

/** What one failed save is offered: every source with a use left, sealed with the uses each has now. */
export function encounterFailedSaveChoicePin(
  candidate: EncounterFailedSaveChoiceCandidate
): EncounterFailedSaveChoicePinDto {
  const { character, lifecycle } = candidate
  const offered = candidate.uses.filter(hasFailedSaveUseLeft)
  return sealFailedSaveChoicePin({
    targetActorId: candidate.targetActorId,
    options: offered.map(({ label, source, cost, used, maximum }) => ({
      label,
      source,
      cost,
      remaining: maximum - used
    })),
    character: character && {
      streamVersion: character.streamVersion,
      pools: offered.flatMap(({ source }) =>
        source.kind === 'CHARACTER_POOL'
          ? [
              {
                poolId: source.poolId,
                used: character.usedByPoolId.get(source.poolId) ?? null
              }
            ]
          : []
      )
    },
    definitionId: lifecycle.definitionId,
    definitionVersion: lifecycle.definitionVersion,
    definitionChecksum: lifecycle.definitionChecksum,
    choiceGraphDefinitionId: lifecycle.choiceGraphDefinitionId,
    choiceGraphDefinitionVersion: lifecycle.choiceGraphDefinitionVersion,
    choiceGraphDefinitionChecksum: lifecycle.choiceGraphDefinitionChecksum,
    useOutput: lifecycle.useOutput
  })
}

/**
 * Whether an offer is answered by the creature and the definitions it was sealed against. Its sources'
 * uses are not compared: one that emptied since is decided as unavailable.
 */
export function answersFailedSaveChoicePin(
  pin: EncounterFailedSaveChoicePinDto,
  { targetActorId, lifecycle }: EncounterFailedSaveChoiceCandidate
) {
  return (
    targetActorId === pin.targetActorId &&
    lifecycle.definitionId === pin.definitionId &&
    lifecycle.definitionVersion === pin.definitionVersion &&
    lifecycle.definitionChecksum === pin.definitionChecksum &&
    lifecycle.choiceGraphDefinitionId === pin.choiceGraphDefinitionId &&
    lifecycle.choiceGraphDefinitionVersion === pin.choiceGraphDefinitionVersion &&
    lifecycle.choiceGraphDefinitionChecksum === pin.choiceGraphDefinitionChecksum &&
    lifecycle.useOutput === pin.useOutput
  )
}

/** The chosen source as it is now, when it still has a use left. */
export function availableFailedSaveUse(
  candidate: EncounterFailedSaveChoiceCandidate,
  chosen: NonNullable<FailedSaveChoiceDecisionDto['chosen']>
): FailedSaveSuccessUse | null {
  const source = checksumRuleDocument(chosen.source)
  return (
    candidate.uses.find(
      (use) => checksumRuleDocument(use.source) === source && hasFailedSaveUseLeft(use)
    ) ?? null
  )
}

function requireFailedSave(input: {
  execution: ServerCompletedRuleExecutionDto
  d20: ServerRuleExecutionD20EvidenceDto
}) {
  if (
    input.execution.status !== 'COMPLETE' ||
    input.execution.outputs.resultPath !== 'ON_SAVE_FAIL' ||
    input.execution.evidence.outputs.resultPath !== 'ON_SAVE_FAIL' ||
    input.d20.resultPath !== 'ON_SAVE_FAIL'
  )
    throw new Error('A failed-save choice requires sealed failed-save evidence.')
}

/** Starts the sealed two-option choice; nothing is published until a decision settles it. */
export async function openEncounterFailedSaveChoice(input: {
  runtime: RulesRuntimeService
  occurrenceId: string
  candidate: EncounterFailedSaveChoiceCandidate
}) {
  return openEncounterAuthoredChoice({
    runtime: input.runtime,
    occurrenceId: input.occurrenceId,
    published: input.candidate.choiceGraph,
    label: LABEL
  })
}

/**
 * Settles a sealed choice against its pin. A source that has no use left any more leaves the failure
 * standing (`UNAVAILABLE`), so an answer always settles the save. Nothing is spent here.
 */
async function settleEncounterFailedSaveChoice(input: {
  runtime: RulesRuntimeService
  candidate: EncounterFailedSaveChoiceCandidate
  pin: EncounterFailedSaveChoicePinDto
  continuation: ServerRuleExecutionContinuationDto
  selection: EncounterSealedChoiceSelection
}): Promise<FailedSaveChoiceDecisionDto> {
  const option = chosenEncounterSealedOption({
    options: input.pin.options,
    optionId: ({ useOptionId }) => useOptionId,
    selection: input.selection,
    label: LABEL
  })
  const chosen = option && { label: option.label, source: option.source, cost: option.cost }
  const use = chosen !== null && availableFailedSaveUse(input.candidate, chosen) !== null
  const choiceExecution = await settleEncounterSealedChoice({
    runtime: input.runtime,
    continuation: input.continuation,
    selectedIndex: use ? 1 : 0,
    pin: {
      definitionId: input.candidate.choiceGraph.id,
      checksum: input.candidate.choiceGraph.checksum
    },
    output: { key: input.candidate.lifecycle.useOutput, value: use },
    label: LABEL
  })
  return {
    selection: chosen === null ? 'DECLINE' : use ? 'USE' : 'UNAVAILABLE',
    chosen,
    choiceExecution
  }
}

/** What a sealed offer pins about the failed save, the creature and what it may use. */
type EncounterFailedSaveChoiceOfferPin = {
  originalExecutionChecksum: string
  targetStateChecksum: string
  d20: ServerRuleExecutionD20PolicyDto
  pin: EncounterFailedSaveChoicePinDto
}

/** The interstitial audit a decided offer hands the sealed OUTCOME it selects. */
export function encounterFailedSaveChoiceAudit(
  offer: EncounterFailedSaveChoiceOfferPin,
  decision: FailedSaveChoiceDecisionDto
): FailedSaveChoiceAuditDto {
  return {
    ...decision,
    originalExecutionChecksum: offer.originalExecutionChecksum,
    targetStateChecksum: offer.targetStateChecksum,
    pin: offer.pin,
    d20: offer.d20
  }
}

/**
 * Settles a creature's decision against its sealed offer. The offer, the failed save and the creature's
 * facts must all still be the ones it was made against; the uses are read as they are now. Spending the
 * use belongs to the caller's commit.
 */
export async function decideEncounterFailedSaveChoice(input: {
  runtime: RulesRuntimeService
  occurrenceId: string
  boundary: {
    execution: ServerCompletedRuleExecutionDto
    d20: ServerRuleExecutionD20EvidenceDto
    d20Policy: ServerRuleExecutionD20PolicyDto
  }
  offer: EncounterFailedSaveChoiceOfferPin
  candidate: EncounterFailedSaveChoiceCandidate
  targetStateChecksum: string
  selection: EncounterSealedChoiceSelection
}): Promise<FailedSaveChoiceDecisionDto> {
  const { boundary, offer } = input
  if (
    input.targetStateChecksum !== offer.targetStateChecksum ||
    checksumRuleDocument(boundary.execution) !== offer.originalExecutionChecksum ||
    checksumRuleDocument(boundary.d20Policy) !== checksumRuleDocument(offer.d20) ||
    !answersFailedSaveChoicePin(offer.pin, input.candidate)
  )
    throw new Error('The failed-save choice evidence is stale.')
  requireFailedSave({ execution: boundary.execution, d20: boundary.d20 })
  const choice = await openEncounterFailedSaveChoice({
    runtime: input.runtime,
    occurrenceId: input.occurrenceId,
    candidate: input.candidate
  })
  return settleEncounterFailedSaveChoice({
    runtime: input.runtime,
    candidate: input.candidate,
    pin: offer.pin,
    continuation: choice.continuation,
    selection: input.selection
  })
}

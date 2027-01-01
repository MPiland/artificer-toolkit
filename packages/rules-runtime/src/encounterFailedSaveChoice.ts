import {
  sealFailedSaveChoicePin,
  type EncounterFailedSaveChoicePinDto,
  type FailedFollowUpSaveDto,
  type FailedSaveChoiceAuditDto,
  type FailedSaveChoiceDecisionDto
} from '@artificer-toolkit/schema/shared/ruleExecutionFailedSaveChoice'
import type {
  ServerCompletedRuleExecutionDto,
  ServerRuleExecutionContinuationDto,
  ServerRuleExecutionD20EvidenceDto,
  ServerRuleExecutionD20PolicyDto
} from '@artificer-toolkit/schema/shared/rulesExecution'
import type { CharacterPlayState } from '@artificer-toolkit/schema/projections/characterPlayState'
import { createCharacterResourceOwnerKey } from '@artificer-toolkit/shared/character'
import { checksumRuleDocument } from '@artificer-toolkit/shared/rules'

import {
  hasFailedSaveUseLeft,
  type EncounterFailedSaveChoiceCandidate
} from './encounterFailedSaveDiscovery.js'
import type { FailedSaveSuccessUse } from './encounterFailedSaveSuccesses.js'
import type { PendingNativeActionGraphs } from './encounterActionExecution.js'
import type { NativeTwoPhase } from './encounterActionRequest.js'
import type {
  NativeActionBaseInput,
  NativeActionTestBoundary
} from './encounterActionTestBoundary.js'
import { abilityScoreCapabilityRegistry } from './platformPolicyModules.js'
import type { RulesRuntimeService } from './rulesRuntimeService.js'
import {
  chosenEncounterSealedOption,
  encounterSealedChoiceIndex,
  openEncounterAuthoredChoice,
  settleEncounterSealedChoice,
  type EncounterSealedChoiceSelection
} from './encounterSealedChoice.js'

const LABEL = 'Failed-save choice'

/**
 * What one failed save is offered: every source with a use left, sealed with the uses each has now and
 * the save's ability, null for a save that names none.
 */
export function encounterFailedSaveChoicePin(
  candidate: EncounterFailedSaveChoiceCandidate,
  saveAbilityDefinitionId: string | null
): EncounterFailedSaveChoicePinDto {
  const { character, lifecycle } = candidate
  const offered = candidate.uses.filter(hasFailedSaveUseLeft)
  return sealFailedSaveChoicePin({
    targetActorId: candidate.targetActorId,
    saveAbility:
      saveAbilityDefinitionId &&
      abilityScoreCapabilityRegistry
        .require(candidate.choiceGraph.gameSystemId)
        .abilityCode(saveAbilityDefinitionId),
    options: offered.map(({ label, source, cost, used, maximum }) => ({
      label,
      source,
      cost,
      remaining: maximum - used
    })),
    character: character && {
      streamVersion: character.streamVersion,
      stateChecksum: character.stateChecksum,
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

/** The failed save and the sources it is offered, as the prompt that asks for one names them. */
export const failedSaveChoiceSummary = ({
  saveAbility,
  options
}: Pick<EncounterFailedSaveChoicePinDto, 'saveAbility' | 'options'>) => ({
  saveAbility,
  options: options.map(({ useOptionId, label, remaining }) => ({
    optionId: useOptionId,
    label,
    remaining
  }))
})

/**
 * The name of the offered use `optionId` picks when its Sheet pool has emptied since the offer, by the
 * uses recorded there now; null while it has one left. A Creature's own charge cannot change while its
 * answer is awaited.
 */
export function emptiedFailedSaveUse(
  pin: EncounterFailedSaveChoicePinDto,
  optionId: string,
  resourceUsage: CharacterPlayState['resourceUsage']
): string | null {
  const option = pin.options.find(({ useOptionId }) => useOptionId === optionId)
  if (option?.source.kind !== 'CHARACTER_POOL') return null
  const { poolId } = option.source
  const offered = pin.character?.pools.find((pool) => pool.poolId === poolId)?.used ?? 0
  const used =
    resourceUsage.find(({ owner }) => createCharacterResourceOwnerKey(owner) === poolId)?.used ?? 0
  return option.remaining - (used - offered) < option.cost ? option.label : null
}

/** The index an answer to a failed save's offer records: 0 lets the failure stand. */
export const failedSaveChoiceIndex = (
  { options }: Pick<EncounterFailedSaveChoicePinDto, 'options'>,
  selection: EncounterSealedChoiceSelection
): number =>
  encounterSealedChoiceIndex(
    options,
    chosenEncounterSealedOption({
      options,
      optionId: ({ useOptionId }) => useOptionId,
      selection,
      label: LABEL
    })
  )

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
  followUp: FailedFollowUpSaveDto | null
}) {
  if (input.followUp) {
    if (input.followUp.d20.resultPath !== 'ON_SAVE_FAIL')
      throw new Error('A failed-save choice requires sealed failed-save evidence.')
    return
  }
  if (
    input.execution.status !== 'COMPLETE' ||
    input.execution.outputs.resultPath !== 'ON_SAVE_FAIL' ||
    input.execution.evidence.outputs.resultPath !== 'ON_SAVE_FAIL' ||
    input.d20.resultPath !== 'ON_SAVE_FAIL'
  )
    throw new Error('A failed-save choice requires sealed failed-save evidence.')
}

/** How an action finds what its target may turn a failed save into a success with. */
export type EncounterFailedSaveChoiceSource = {
  discover(): Promise<EncounterFailedSaveChoiceCandidate | null>
  targetStateChecksum: string
}

/** Holds an action for its target's choice about the save it just failed: its TEST, or a hit's follow-up save. */
export async function holdForFailedSaveChoice(input: {
  runtime: RulesRuntimeService
  occurrenceId: string
  candidate: EncounterFailedSaveChoiceCandidate
  targetStateChecksum: string
  test: NativeActionTestBoundary
  failedPolicy: ServerRuleExecutionD20PolicyDto
  twoPhase: NativeTwoPhase
  followUp: FailedFollowUpSaveDto | null
}): Promise<PendingNativeActionGraphs> {
  const { candidate, test } = input
  const choice = await openEncounterFailedSaveChoice(input)
  return {
    kind: 'PENDING',
    continuation: choice.continuation,
    d20Policy: null,
    twoPhase: input.twoPhase,
    roller: 'TARGET',
    pause: {
      kind: 'FAILED_SAVE_CHOICE',
      payload: {
        originalExecution: test.execution,
        originalD20: test.d20,
        d20: input.failedPolicy,
        originalExecutionChecksum: checksumRuleDocument(test.execution),
        targetStateChecksum: input.targetStateChecksum,
        pin: encounterFailedSaveChoicePin(
          candidate,
          input.failedPolicy.savingThrowAbilityDefinitionId ?? null
        ),
        followUp: input.followUp
      }
    },
    ...(input.followUp ? { phaseReceipts: test.phaseReceipts } : {})
  }
}

/** The binding whose saves of the failed save's ability succeed, whatever their dice and the target's conditions. */
export function succeedingSaveBinding<
  Binding extends Pick<NativeActionBaseInput['binding'], 'conditionOutcomeRules'>
>(
  binding: Binding,
  {
    savingThrowAbilityDefinitionId: ability
  }: Pick<ServerRuleExecutionD20PolicyDto, 'savingThrowAbilityDefinitionId'>
): Binding {
  if (ability === undefined) throw new Error('The failed save names no ability.')
  const rules = binding.conditionOutcomeRules
  return {
    ...binding,
    conditionOutcomeRules: {
      hitIsCritical: rules?.hitIsCritical ?? false,
      saveAutoFails: (rules?.saveAutoFails ?? []).filter(
        ({ abilityDefinitionId }) => abilityDefinitionId !== ability
      ),
      saveAutoSucceeds: [ability]
    }
  }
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
  /** Set when a hit's follow-up save failed; its policy is proved by the OUTCOME that continues from it. */
  followUp?: FailedFollowUpSaveDto | null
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
    d20: offer.d20,
    followUpD20: offer.followUp?.d20 ?? null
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
    (!offer.followUp &&
      checksumRuleDocument(boundary.d20Policy) !== checksumRuleDocument(offer.d20))
  )
    throw new Error('The failed-save choice evidence is stale.')
  requireFailedSave({
    execution: boundary.execution,
    d20: boundary.d20,
    followUp: offer.followUp ?? null
  })
  return decideFailedSaveChoicePin({ ...input, pin: offer.pin })
}

/** Settles a creature's decision against what it was offered, its uses read as they are now. */
export async function decideFailedSaveChoicePin(input: {
  runtime: RulesRuntimeService
  occurrenceId: string
  pin: EncounterFailedSaveChoicePinDto
  candidate: EncounterFailedSaveChoiceCandidate
  selection: EncounterSealedChoiceSelection
}): Promise<FailedSaveChoiceDecisionDto> {
  if (!answersFailedSaveChoicePin(input.pin, input.candidate))
    throw new Error('The failed-save choice evidence is stale.')
  const choice = await openEncounterFailedSaveChoice(input)
  return settleEncounterFailedSaveChoice({ ...input, continuation: choice.continuation })
}

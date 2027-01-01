import type { EncounterAreaFailedSaveChoiceDto } from '@artificer-toolkit/schema/shared/ruleExecutionPendingSnapshots'
import type { FailedSaveChoiceRecordDto } from '@artificer-toolkit/schema/shared/ruleExecutionFailedSaveChoice'
import type { EncounterSealedChoiceSelection } from './encounterSealedChoice.js'
import { checksumRuleDocument } from '@artificer-toolkit/shared/rules'

import type {
  EncounterAreaFailedSaveChoiceAudit,
  EncounterAreaTargetTest
} from './encounterAreaActionExecution.js'
import {
  answersFailedSaveChoicePin,
  availableFailedSaveUse,
  decideEncounterFailedSaveChoice,
  encounterFailedSaveChoiceAudit,
  encounterFailedSaveChoicePin
} from './encounterFailedSaveChoice.js'
import type {
  EncounterFailedSaveChoiceCandidate,
  SpentFailedSaveUse
} from './encounterFailedSaveDiscovery.js'
import type { FailedSaveSuccessUse } from './encounterFailedSaveSuccesses.js'
import type { RulesRuntimeService } from './rulesRuntimeService.js'

type TestedAreaTest = Extract<EncounterAreaTargetTest, { kind: 'TESTED' }>

/**
 * Seals what a creature's failed save may be turned into a success with against that save, the
 * creature's facts and its uses as they are now. Null when the creature has nothing to offer.
 */
export function offerEncounterAreaFailedSaveChoice(input: {
  test: TestedAreaTest
  targetStateChecksum: string
}): EncounterAreaFailedSaveChoiceDto | null {
  const { test } = input
  if (!test.failedSaveChoice) return null
  return {
    originalExecutionChecksum: checksumRuleDocument(test.boundary.execution),
    targetStateChecksum: input.targetStateChecksum,
    d20: test.boundary.d20Policy,
    pin: encounterFailedSaveChoicePin(
      test.failedSaveChoice,
      test.boundary.d20Policy.savingThrowAbilityDefinitionId ?? null
    )
  }
}

/**
 * Records the creature's decision against its sealed offer. The offer, the failed save and the
 * creature's facts must all still be the ones it was made against. Spending the use belongs to the
 * area's commit, not to this call.
 */
export async function decideEncounterAreaFailedSaveChoice(input: {
  runtime: RulesRuntimeService
  areaOccurrenceId: string
  test: TestedAreaTest
  offer: EncounterAreaFailedSaveChoiceDto
  candidate: EncounterFailedSaveChoiceCandidate
  targetStateChecksum: string
  selection: EncounterSealedChoiceSelection
}): Promise<EncounterAreaFailedSaveChoiceDto> {
  if (input.offer.decision) throw new Error('The failed-save choice evidence is stale.')
  return {
    ...input.offer,
    decision: await decideEncounterFailedSaveChoice({
      ...input,
      occurrenceId: input.test.occurrenceId,
      boundary: input.test.boundary
    })
  }
}

/** One save of an area and what its creature was offered; a creature may save more than once. */
type AreaSave = {
  actorId: string
  snapshot: { occurrenceId: string }
  failedSaveChoice?: EncounterAreaFailedSaveChoiceDto | undefined
}

/** The decided offers' audits by their save's occurrence, which the area's settlement applies to it. */
export function encounterAreaFailedSaveChoiceAudits(
  saves: readonly Pick<AreaSave, 'snapshot' | 'failedSaveChoice'>[]
) {
  const audits = new Map<string, EncounterAreaFailedSaveChoiceAudit>()
  for (const { snapshot, failedSaveChoice } of saves) {
    if (!failedSaveChoice?.decision) continue
    audits.set(
      snapshot.occurrenceId,
      encounterFailedSaveChoiceAudit(failedSaveChoice, failedSaveChoice.decision)
    )
  }
  return audits
}

/** The uses the same creature's earlier saves of an area take, which its commit spends. */
export function earlierAreaFailedSaveUses(
  saves: readonly AreaSave[],
  { actorId, snapshot }: Pick<AreaSave, 'actorId' | 'snapshot'>
): SpentFailedSaveUse[] {
  const index = saves.findIndex((save) => save.snapshot.occurrenceId === snapshot.occurrenceId)
  return saves.slice(0, Math.max(index, 0)).flatMap(({ failedSaveChoice, ...save }) => {
    const decision = failedSaveChoice?.decision
    return save.actorId === actorId && decision?.selection === 'USE' && decision.chosen
      ? [decision.chosen]
      : []
  })
}

/**
 * What a creature's action outcome (one area target's, or a single-target action's) records of its
 * decided failed save, and the use its commit spends: null when it used none, and when the last use went
 * elsewhere after the decision, which stands.
 */
export function encounterTargetFailedSaveChoice(input: {
  audit: EncounterAreaFailedSaveChoiceAudit
  candidate: EncounterFailedSaveChoiceCandidate
  boundary: Pick<TestedAreaTest['boundary'], 'execution' | 'd20'>
}): {
  record: Omit<FailedSaveChoiceRecordDto, 'spent'>
  use: FailedSaveSuccessUse | null
} {
  const { audit, candidate, boundary } = input
  if (
    !answersFailedSaveChoicePin(audit.pin, candidate) ||
    checksumRuleDocument(boundary.execution) !== audit.originalExecutionChecksum
  )
    throw new Error('The failed-save choice evidence is stale.')
  const use = audit.selection === 'USE'
  return {
    record: {
      selectedIndex: use ? 1 : 0,
      use,
      selection: audit.selection,
      chosen: audit.chosen,
      lifecycle: candidate.lifecycle,
      execution: audit.choiceExecution,
      originalExecution: boundary.execution,
      originalExecutionChecksum: audit.originalExecutionChecksum,
      originalD20: boundary.d20,
      followUpD20: audit.followUpD20
    },
    use: use && audit.chosen ? availableFailedSaveUse(candidate, audit.chosen) : null
  }
}

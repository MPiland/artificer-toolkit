import type { EncounterRunState } from '@artificer-toolkit/schema/projections/encounterRunState'
import { ruleGraphDefinitionDtoSchema } from '@artificer-toolkit/schema/api/rulesRuntime'
import {
  serverPublishedRuleDefinitionDtoSchema,
  type ServerPublishedRuleDefinitionDto
} from '@artificer-toolkit/schema/shared/ruleExecutionCore'
import { dnd5eEncounterLifecycleReusableDefinitionDocumentDtoSchema } from '@artificer-toolkit/schema/shared/encounterLifecycle'
import type {
  FailedSaveChoiceRecordDto,
  FailedSaveSpendDto
} from '@artificer-toolkit/schema/shared/ruleExecutionFailedSaveChoice'
import type { ReusableDefinitionCurrentDto } from '@artificer-toolkit/schema/shared/reusableDefinitions'
import { checksumRuleDocument } from '@artificer-toolkit/shared/rules'

import type { CurrentReusableDefinitionSource } from './ruleCapabilityStateService.js'
import { EncounterConflictError } from './encounterErrors.js'
import { failedSaveSuccessUses, type FailedSaveSuccessUse } from './encounterFailedSaveSuccesses.js'
import { legendaryActionEligibilityCapabilityRegistry } from './platformEncounterPolicy.js'

export interface EncounterFailedSaveChoiceCandidate {
  targetActorId: string
  /** Every source held against this save, with the uses it has now. */
  uses: readonly FailedSaveSuccessUse[]
  /** The Character's Sheet version, its play state and its pools' recorded usage; null for a Creature. */
  character: {
    streamVersion: number
    stateChecksum: string
    usedByPoolId: ReadonlyMap<string, number>
  } | null
  lifecycle: FailedSaveChoiceRecordDto['lifecycle']
  choiceGraph: ServerPublishedRuleDefinitionDto
}

function requireCurrentIntegrity(current: ReusableDefinitionCurrentDto): void {
  if (checksumRuleDocument(current.document) !== current.checksum) {
    throw new EncounterConflictError('The failed-save choice definition checksum is invalid.')
  }
}

function toPublishedGraph(current: ReusableDefinitionCurrentDto): ServerPublishedRuleDefinitionDto {
  const definition = ruleGraphDefinitionDtoSchema.safeParse(current.document)
  if (!definition.success) {
    throw new EncounterConflictError('The failed-save choice graph is invalid.')
  }
  return serverPublishedRuleDefinitionDtoSchema.parse({
    id: current.id,
    gameSystemId: current.gameSystemId,
    definitionFamilyKey: current.definitionFamilyKey,
    checksum: current.checksum,
    definition: definition.data
  })
}

/** The lifecycle a System publishes for turning a failed save into a success, and its choice graph. */
async function readFailedSaveLifecycle(
  gameSystemId: string,
  adapter: NonNullable<ReturnType<typeof legendaryActionEligibilityCapabilityRegistry.find>>,
  definitions: CurrentReusableDefinitionSource
): Promise<Pick<EncounterFailedSaveChoiceCandidate, 'lifecycle' | 'choiceGraph'>> {
  const definitionId = adapter.failedSaveSuccessLifecycleDefinitionId
  const lifecycleCurrent = await definitions.requireCurrent(definitionId)
  requireCurrentIntegrity(lifecycleCurrent)
  const lifecycle = dnd5eEncounterLifecycleReusableDefinitionDocumentDtoSchema.safeParse(
    lifecycleCurrent.document
  )
  if (
    lifecycleCurrent.id !== definitionId ||
    lifecycleCurrent.gameSystemId !== gameSystemId ||
    lifecycleCurrent.definitionFamilyKey !== adapter.lifecycleDefinitionFamilyKey ||
    !lifecycle.success ||
    lifecycle.data.kind !== 'LEGENDARY_RESISTANCE'
  ) {
    throw new EncounterConflictError('The failed-save choice lifecycle System identity is stale.')
  }
  const graphCurrent = await definitions.requireCurrent(lifecycle.data.choiceGraph.definitionId)
  requireCurrentIntegrity(graphCurrent)
  if (
    graphCurrent.id !== lifecycle.data.choiceGraph.definitionId ||
    graphCurrent.gameSystemId !== gameSystemId ||
    graphCurrent.definitionFamilyKey !== 'rules-runtime-graph' ||
    graphCurrent.version !== lifecycle.data.choiceGraph.definitionVersion ||
    graphCurrent.checksum !== lifecycle.data.choiceGraph.definitionChecksum
  ) {
    throw new EncounterConflictError('The failed-save choice graph pin is stale.')
  }
  const choiceGraph = toPublishedGraph(graphCurrent)
  return {
    lifecycle: {
      definitionId: lifecycleCurrent.id,
      definitionVersion: lifecycleCurrent.version,
      definitionChecksum: lifecycleCurrent.checksum,
      choiceGraphDefinitionId: choiceGraph.id,
      choiceGraphDefinitionVersion: graphCurrent.version,
      choiceGraphDefinitionChecksum: choiceGraph.checksum,
      useOutput: lifecycle.data.choiceGraph.useOutput,
      interruptedStage: lifecycle.data.interruptedStage,
      replacement: lifecycle.data.replacement
    },
    choiceGraph
  }
}

/** A use an earlier save of the same turn, move or area took, which its commit has still to spend. */
export type SpentFailedSaveUse = Pick<FailedSaveSpendDto, 'source' | 'cost'>

/** Whether a source still has enough uses for one more failed save. */
export const hasFailedSaveUseLeft = ({ used, cost, maximum }: FailedSaveSuccessUse) =>
  used + cost <= maximum

/**
 * What a creature that failed a save may turn it into a success with: every source that grants it the
 * `FAILED_SAVE_SUCCESS` modifier (D245) against that save and has uses of its own, a Creature's and a
 * Character's alike, under the one lifecycle its System publishes. This is discovery only: it neither
 * chooses, consumes, nor applies anything.
 *
 * Null when no source has a use left, so nothing is offered. `answering` an offer already made reads the
 * sources as they are now instead, emptied or not.
 */
export async function discoverEncounterFailedSaveChoiceCandidate(
  input: Parameters<typeof failedSaveSuccessUses>[0] & {
    encounter: Pick<EncounterRunState, 'gameSystemId'>
    definitions: CurrentReusableDefinitionSource
    answering?: boolean
    spent: readonly SpentFailedSaveUse[]
  }
): Promise<EncounterFailedSaveChoiceCandidate | null> {
  const { target, encounter } = input
  // A System without Legendary policy publishes no lifecycle for it.
  const adapter = legendaryActionEligibilityCapabilityRegistry.find(encounter.gameSystemId)
  if (!adapter) return null
  const uses = failedSaveSuccessUses(input).map((use) => ({
    ...use,
    used: input.spent
      .filter(({ source }) => checksumRuleDocument(source) === checksumRuleDocument(use.source))
      .reduce((used, { cost }) => used + cost, use.used)
  }))
  if (!input.answering && !uses.some(hasFailedSaveUseLeft)) return null
  const facts = target.characterFacts
  return {
    targetActorId: target.actor.id,
    uses,
    character: facts && {
      streamVersion: facts.active.play.streamVersion,
      stateChecksum: checksumRuleDocument(facts.character.state),
      usedByPoolId: new Map(
        (facts.ruleEvaluation.facts.resourceUsageFacts ?? []).map(({ poolId, rawUsed }) => [
          poolId,
          rawUsed
        ])
      )
    },
    ...(await readFailedSaveLifecycle(encounter.gameSystemId, adapter, input.definitions))
  }
}

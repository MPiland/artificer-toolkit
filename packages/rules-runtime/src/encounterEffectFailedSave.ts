import type {
  EffectFailedSaveChoiceDto,
  FailedSaveSpendDto
} from '@artificer-toolkit/schema/shared/ruleExecutionFailedSaveChoice'
import {
  movementDamageSaveChildren,
  type MovementContactChildren
} from '@artificer-toolkit/schema/shared/ruleExecutionMovementConcentration'
import type {
  ServerRuleExecutionD20EvidenceDto,
  ServerRuleExecutionD20PolicyDto
} from '@artificer-toolkit/schema/shared/rulesExecution'
import type { TurnCoordinatorRootDto } from '@artificer-toolkit/schema/shared/ruleExecutionTurnPending'
import {
  encounterRunActorStateSchema,
  type EncounterRunActorState,
  type EncounterRunState
} from '@artificer-toolkit/schema/projections/encounterRunState'
import type { ActiveRuleEffectDefinitionDto } from '@artificer-toolkit/schema/shared/activeRuleEffects'
import { checksumRuleDocument } from '@artificer-toolkit/shared/rules'

import { sourceWithSpellCastTraits } from './encounterActiveGrants.js'
import { buildEncounterActorRuleFacts } from './encounterActorRuleFacts.js'
import { featureChargeUsed, withFeatureChargeUsed } from './encounterActorState.js'
import { reconcileEncounterActorRuleOutput } from './encounterActorRuleOutput.js'
import {
  availableFailedSaveUse,
  decideFailedSaveChoicePin,
  succeedingSaveBinding
} from './encounterFailedSaveChoice.js'
import {
  discoverEncounterFailedSaveChoiceCandidate,
  type EncounterFailedSaveChoiceCandidate
} from './encounterFailedSaveDiscovery.js'
import type { FailedSaveSuccessUse } from './encounterFailedSaveSuccesses.js'
import type { EncounterMechanicsBatchInput } from './encounterMechanicsBatchPlan.js'
import type { CharacterMovementFacts, MovementTarget } from './encounterMovementTargets.js'
import type { EncounterSealedChoiceSelection } from './encounterSealedChoice.js'
import type { SpatialD20Roll } from './encounterSpatialCandidateExecution.js'
import { evaluateInstalledEncounterActors } from './platformEncounterPolicy.js'
import type { GrantSource } from './grantRestrictions.js'
import type { CurrentReusableDefinitionSource } from './ruleCapabilityStateService.js'
import {
  executeTargetBoundActiveRuleEffectWithPause,
  resumeTargetBoundActiveRuleEffectWithPause,
  type TargetBoundActiveRuleEffectExecutionInput,
  type TargetBoundActiveRuleEffectExecutionPaused,
  type TargetBoundActiveRuleEffectExecutionResult
} from './targetBoundActiveRuleEffectExecutor.js'

type EffectRun =
  | TargetBoundActiveRuleEffectExecutionResult
  | TargetBoundActiveRuleEffectExecutionPaused

/**
 * Looks up what a creature that failed a save no action asked for may turn it into a success with: an
 * effect's or zone's (`definition`), or a damage save's, which has none.
 * `target` is the creature as the turn or move left it; `spent` the uses its earlier saves there took.
 */
export type EffectFailedSaveDiscovery = (input: {
  target: MovementTarget
  definition: Pick<ActiveRuleEffectDefinitionDto, 'originLevel'> | null
  /** The action the save is against, when one asked for it. */
  saveSource?: GrantSource
  spent: readonly FailedSaveSpendDto[]
  /** Reads the sources of an offer already made, emptied or not. */
  answering?: boolean
}) => Promise<EncounterFailedSaveChoiceCandidate | null>

/**
 * The discovery of one turn or move. Uses are counted on the creature as it is now (`loadLive`), since
 * a Sheet may change while its holder decides, and the grants on the creature as the turn left it.
 */
export function effectFailedSaveDiscovery<Facts extends CharacterMovementFacts>(input: {
  encounter: Pick<EncounterRunState, 'gameSystemId'>
  definitions: CurrentReusableDefinitionSource
  loadLive(actorId: string): Promise<MovementTarget<Facts> | undefined>
  /** Names the Sheet pools of a Character. */
  poolLabels(live: MovementTarget<Facts>): (poolId: string) => string | undefined
}): EffectFailedSaveDiscovery {
  return async ({ target, definition, saveSource, ...discovery }) => {
    if (!target.failedSaveSuccesses.length) return null
    const live = await input.loadLive(target.actor.id)
    if (!live) throw new Error('The failed save’s creature is unavailable.')
    const { gameSystemId } = input.encounter
    const facts = buildEncounterActorRuleFacts({ actors: [live.actor] })
    return discoverEncounterFailedSaveChoiceCandidate({
      ...discovery,
      encounter: input.encounter,
      definitions: input.definitions,
      target: { ...live, failedSaveSuccesses: target.failedSaveSuccesses },
      actorRules: reconcileEncounterActorRuleOutput(
        evaluateInstalledEncounterActors({ gameSystemId, facts }),
        facts
      ),
      // An effect knows its source only as its origin: from a spell cast (a level) or not.
      saveSource:
        saveSource ??
        sourceWithSpellCastTraits(
          { creatureTypeIds: [] },
          definition && definition.originLevel !== null ? gameSystemId : null
        ),
      poolLabel: input.poolLabels(live)
    })
  }
}

/** The failed saves a turn's settled stages were asked about, in the order it ran them. */
export function turnRootFailedSaves({
  outgoingTurn,
  outgoingZoneTurn,
  completedLegendaryActions,
  completedDeathSavePlan,
  incomingTurn
}: Pick<
  TurnCoordinatorRootDto,
  | 'outgoingTurn'
  | 'outgoingZoneTurn'
  | 'completedLegendaryActions'
  | 'completedDeathSavePlan'
  | 'incomingTurn'
>): EffectFailedSaveChoiceDto[] {
  return [
    ...(outgoingTurn?.kind === 'STAGED' ? failedSavesOf(outgoingTurn.plan.executions) : []),
    ...failedSavesOf(outgoingZoneTurn?.executions.map(({ candidate }) => candidate) ?? []),
    ...failedSavesOf(
      completedLegendaryActions?.flatMap(({ resolution }) =>
        resolution.kind === 'EXECUTED' ? [resolution] : []
      ) ?? []
    ),
    ...failedSavesOf(completedDeathSavePlan ? [completedDeathSavePlan] : []),
    ...(incomingTurn?.kind === 'STAGED' ? failedSavesOf(incomingTurn.plan.executions) : [])
  ]
}

/** The failed saves that effects or contacts were asked about. */
export const failedSavesOf = (
  asked: readonly { failedSaveChoice?: EffectFailedSaveChoiceDto | undefined }[]
): EffectFailedSaveChoiceDto[] => asked.flatMap(({ failedSaveChoice }) => failedSaveChoice ?? [])

/** The uses `actorId`'s decided saves take, which the commit of the turn or move spends. */
export const failedSaveSpendsOf = (
  failedSaves: readonly EffectFailedSaveChoiceDto[],
  actorId: string
): FailedSaveSpendDto[] =>
  failedSaves.flatMap(({ pin, decision }) =>
    pin.targetActorId === actorId && decision?.spend ? [decision.spend] : []
  )

/**
 * The uses one command of a move has taken so far for `actorId`'s saves: those its contacts settled past
 * the `committedExecutions` asked about, and that of a damage save it answered.
 */
export const moveFailedSaveSpendsOf = (input: {
  contacts: readonly ({
    candidate: { failedSaveChoice?: EffectFailedSaveChoiceDto | undefined }
  } & MovementContactChildren)[]
  committedExecutions: number
  sourceCommandId: string
  actorId: string
}): FailedSaveSpendDto[] =>
  failedSaveSpendsOf(
    [
      ...failedSavesOf(
        input.contacts.slice(input.committedExecutions).map(({ candidate }) => candidate)
      ),
      ...input.contacts.flatMap((contact) =>
        movementDamageSaveChildren(contact).flatMap(({ execution }) =>
          execution.sourceCommandId === input.sourceCommandId
            ? (execution.result.applicationOutputs.failedSaveChoice ?? [])
            : []
        )
      )
    ],
    input.actorId
  )

/** Whether the effect's saving throw has been rolled and failed. */
export function effectSaveFailed(run: EffectRun): boolean {
  if (!('continuation' in run))
    return (
      run.d20?.savingThrowAbilityDefinitionId !== undefined && run.d20.resultPath === 'ON_SAVE_FAIL'
    )
  const { graph, trace } = run.continuation
  const { resultPath } = graph.outputs
  return (
    run.evidencePolicy?.savingThrowAbilityDefinitionId !== undefined &&
    resultPath?.kind === 'NODE_OUTPUT' &&
    trace.some(
      ({ nodeId, outputs }) =>
        nodeId === resultPath.nodeId && outputs[resultPath.port] === 'ON_SAVE_FAIL'
    )
  )
}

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
 * A Creature with its own charges spent for the failed saves it turned into successes. A charge with too
 * little left by then is not spent: the choice stands, as a Sheet pool's does.
 */
export const creatureAfterFailedSaveSpends = (
  creature: EncounterRunActorState,
  spends: readonly FailedSaveSpendDto[]
): EncounterRunActorState =>
  spends.reduce((spent, { source, cost, maximum }) => {
    if (source.kind !== 'CREATURE_FEATURE') return spent
    const used = featureChargeUsed(spent, source.ownerFeatureId) + cost
    return used > maximum
      ? spent
      : encounterRunActorStateSchema.parse({
          ...spent,
          resources: withFeatureChargeUsed(spent, source.ownerFeatureId, used)
        })
  }, creature)

/** The effect's input as its creature decided the save: one turned into a success succeeds whatever it rolled. */
export const decidedEffectInput = (
  effectInput: TargetBoundActiveRuleEffectExecutionInput,
  choice: EffectFailedSaveChoiceDto | undefined,
  save: Pick<
    ServerRuleExecutionD20PolicyDto | ServerRuleExecutionD20EvidenceDto,
    'savingThrowAbilityDefinitionId'
  > | null
): TargetBoundActiveRuleEffectExecutionInput =>
  choice?.decision?.selection === 'USE' && save
    ? succeedingSaveBinding(effectInput, save)
    : effectInput

/** Settles a creature's answer to what its failed save was offered, and the use it takes. Nothing is spent here. */
export async function decideOfferedSave(input: {
  runtime: TargetBoundActiveRuleEffectExecutionInput['runtime']
  occurrenceId: string
  pin: EffectFailedSaveChoiceDto['pin']
  candidate: EncounterFailedSaveChoiceCandidate
  selection: EncounterSealedChoiceSelection
}): Promise<NonNullable<EffectFailedSaveChoiceDto['decision']>> {
  const settled = await decideFailedSaveChoicePin(input)
  return {
    ...settled,
    spend: failedSaveSpendOf(
      settled.selection === 'USE' && settled.chosen
        ? availableFailedSaveUse(input.candidate, settled.chosen)
        : null
    )
  }
}

/** What a commit spends of the use a creature took. */
export const failedSaveSpendOf = (use: FailedSaveSuccessUse | null): FailedSaveSpendDto | null =>
  use && { source: use.source, cost: use.cost, maximum: use.maximum, owner: use.owner }

/**
 * Settles a creature's choice about its failed save and runs the save again from its start on the same
 * dice: as it failed, or as the success the creature took. Nothing is spent here.
 */
export async function resumeFailedEffectSave(input: {
  effectInput: TargetBoundActiveRuleEffectExecutionInput
  /** The save as it failed, and what its creature was offered. */
  policy: ServerRuleExecutionD20PolicyDto | null
  roll: SpatialD20Roll | null
  pin: EffectFailedSaveChoiceDto['pin']
  candidate: EncounterFailedSaveChoiceCandidate | null
  selection: EncounterSealedChoiceSelection
}): Promise<{
  effectInput: TargetBoundActiveRuleEffectExecutionInput
  result: EffectRun
  choice: EffectFailedSaveChoiceDto
}> {
  const { candidate, pin, policy, roll } = input
  const failed = await executeTargetBoundActiveRuleEffectWithPause(input.effectInput)
  if (
    !candidate ||
    !policy ||
    !roll ||
    !('continuation' in failed) ||
    checksumRuleDocument(failed.evidencePolicy) !== checksumRuleDocument(policy)
  )
    throw new Error('The failed-save choice evidence is stale.')
  const decision = await decideOfferedSave({
    runtime: input.effectInput.runtime,
    occurrenceId: input.effectInput.occurrenceId,
    pin,
    candidate,
    selection: input.selection
  })
  const choice: EffectFailedSaveChoiceDto = { pin, decision }
  const effectInput = decidedEffectInput(input.effectInput, choice, policy)
  const run = decision.spend
    ? await executeTargetBoundActiveRuleEffectWithPause(effectInput)
    : failed
  if (!('continuation' in run)) throw new Error('The failed save no longer asks for its roll.')
  return {
    effectInput,
    choice,
    result: await resumeTargetBoundActiveRuleEffectWithPause({
      ...effectInput,
      continuation: run.continuation,
      resolution: { requestId: run.continuation.request.requestId, ...roll }
    })
  }
}

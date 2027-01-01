import type { EncounterActorRuleOutput } from '@artificer-toolkit/schema/api/encounterActorRules'
import { ruleGraphDefinitionDtoSchema } from '@artificer-toolkit/schema/api/rulesRuntime'
import { featureDtoSchema, type FeatureDto } from '@artificer-toolkit/schema/features/feature'
import type { ReusableDefinitionCurrentDto } from '@artificer-toolkit/schema/shared/reusableDefinitions'
import { serverPublishedRuleDefinitionDtoSchema } from '@artificer-toolkit/schema/shared/ruleExecutionCore'
import type {
  ServerCompletedRuleExecutionDto,
  ServerRuleExecutionContinuationDto
} from '@artificer-toolkit/schema/shared/ruleExecutionProtocol'
import { serverUuidIdentityDtoSchema } from '@artificer-toolkit/schema/shared/serverUuidIdentity'
import type { EncounterRunActorState } from '@artificer-toolkit/schema/projections/encounterRunState'
import { checksumRuleDocument } from '@artificer-toolkit/shared/rules'

import type { EncounterCharacterPools } from './encounterCharacterTurnPools.js'
import type { CurrentReusableDefinitionSource } from './ruleCapabilityStateService.js'
import type { EncounterEvidenceMode } from './encounterEvidenceMode.js'
import type { RulesRuntimeService } from './rulesRuntimeService.js'
import { findEncounterFeatureResource } from './encounterActorRuleOutput.js'
import { EncounterConflictError, EncounterValidationError } from './encounterErrors.js'
import { rechargeRollCapabilityRegistry } from './platformEncounterPolicy.js'

type EncounterRechargeActor = Pick<EncounterRunActorState, 'id' | 'kind'> & {
  snapshot: unknown
}

/**
 * The spent uses one recharge roll is made for: a Feature's, held on its Encounter actor, or one of
 * a Character's pools, held on the Character.
 */
export type EncounterRechargeCandidate = {
  actorId: string
  policy: {
    gameSystemId: string
    graphDefinitionId: string
    graphDefinitionVersion: number
    graphDefinitionChecksum: string
    rechargedOutput: string
    /** The lowest d6 roll that restores the uses, from the Feature's charge. */
    minimumRoll: number
  }
  beforeUsed: number
  maximum: number
} & (
  | { featureId: string; featureVersionChecksum: string }
  /** `label` is the pool's name on the Character's Sheet when the roll was offered. */
  | { poolId: string; chargeId: string; label: string }
)

/** A System's recharge roll: its one d6 graph, which reads the charge's lowest restoring roll. */
export interface RechargeRollAdapter {
  gameSystemId: string
  graphDefinitionId: string
  rechargedOutput: string
  minimumRollFactKey: string
}

type EncounterRechargeExecution =
  | {
      kind: 'COMPLETE'
      candidate: EncounterRechargeCandidate
      execution: ServerCompletedRuleExecutionDto
      recharged: boolean
      afterUsed: number
      rawDie: number | null
    }
  | {
      kind: 'PENDING'
      candidate: EncounterRechargeCandidate
      continuation: ServerRuleExecutionContinuationDto
    }

function snapshotCreature(actor: EncounterRechargeActor): {
  systemId: string
  features: readonly FeatureDto[]
} | null {
  if (actor.kind !== 'CREATURE' || !actor.snapshot || typeof actor.snapshot !== 'object')
    return null
  const snapshot = actor.snapshot as Record<string, unknown>
  const systemId = serverUuidIdentityDtoSchema.safeParse(snapshot.systemId)
  if (!systemId.success) return null
  const payload = snapshot.payload
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return null
  const features = (payload as Record<string, unknown>).features
  if (!Array.isArray(features)) return null
  return {
    systemId: systemId.data,
    features: features.flatMap((feature) => {
      const parsed = featureDtoSchema.safeParse(feature)
      return parsed.success ? [parsed.data] : []
    })
  }
}

function requireCurrentIntegrity(current: ReusableDefinitionCurrentDto): void {
  if (checksumRuleDocument(current.document) !== current.checksum)
    throw new EncounterConflictError('Recharge graph definition checksum is invalid.')
}

/** Pins the System's current recharge graph and the lowest restoring roll the charge states. */
async function rechargePolicy(input: {
  definitions: CurrentReusableDefinitionSource
  gameSystemId: string
  minimumRoll: number
}): Promise<EncounterRechargeCandidate['policy']> {
  const adapter = rechargeRollCapabilityRegistry.require(input.gameSystemId)
  const graph = await input.definitions.requireCurrent(adapter.graphDefinitionId)
  requireCurrentIntegrity(graph)
  if (
    graph.id !== adapter.graphDefinitionId ||
    graph.gameSystemId !== input.gameSystemId ||
    !ruleGraphDefinitionDtoSchema.safeParse(graph.document).success
  ) {
    throw new EncounterConflictError('Recharge graph definition is unavailable.')
  }
  return {
    gameSystemId: graph.gameSystemId,
    graphDefinitionId: graph.id,
    graphDefinitionVersion: graph.version,
    graphDefinitionChecksum: graph.checksum,
    rechargedOutput: adapter.rechargedOutput,
    minimumRoll: input.minimumRoll
  }
}

/**
 * Selects the entering actor's spent uses that reset on a recharge roll: a Creature's Features, or
 * the pools of a Character, whichever of its sources they come from.
 */
export async function discoverEncounterRechargeCandidates(input: {
  /** Recharge is evaluated only for the actor entering START_OF_TURN. */
  actorId: string
  encounterActors: readonly EncounterRechargeActor[]
  actorRules: EncounterActorRuleOutput
  /** The entering actor's pools when it is a Character. */
  characterPools: EncounterCharacterPools | null
  definitions: CurrentReusableDefinitionSource
}): Promise<readonly EncounterRechargeCandidate[]> {
  const { definitions } = input
  const actor = input.encounterActors.find((candidate) => candidate.id === input.actorId)
  if (!actor) return []
  const candidates: EncounterRechargeCandidate[] = []
  if (actor.kind === 'CHARACTER') {
    if (!input.characterPools) return []
    const { gameSystemId, resources, label: sheetLabel } = input.characterPools
    for (const pool of [...resources].sort((left, right) =>
      left.poolId.localeCompare(right.poolId)
    )) {
      if (
        pool.resetKind !== 'RECHARGE_ROLL' ||
        pool.rechargeMinimumRoll === undefined ||
        pool.maximum === null ||
        pool.maximum < 1 ||
        pool.rawUsed < 1
      )
        continue
      // A pool the Sheet does not list cannot be spent there, so it has no roll to offer.
      const label = sheetLabel(pool.poolId)
      if (!label) continue
      candidates.push({
        actorId: actor.id,
        poolId: pool.poolId,
        chargeId: pool.chargeId,
        label,
        policy: await rechargePolicy({
          definitions,
          gameSystemId,
          minimumRoll: pool.rechargeMinimumRoll
        }),
        beforeUsed: pool.rawUsed,
        maximum: pool.maximum
      })
    }
    return candidates
  }
  const snapshot = snapshotCreature(actor)
  if (!snapshot) return []
  for (const feature of [...snapshot.features].sort((left, right) =>
    left.id.localeCompare(right.id)
  )) {
    const charge = feature.charges
    const resource = findEncounterFeatureResource(input.actorRules, actor.id, feature.id)
    if (
      !resource ||
      !charge ||
      !('resetKind' in charge) ||
      charge.resetKind !== 'RECHARGE_ROLL' ||
      charge.rechargeMinimumRoll === undefined ||
      resource.maximum === null ||
      resource.remaining === null ||
      resource.used < 1 ||
      resource.used > resource.maximum
    )
      continue
    candidates.push({
      actorId: actor.id,
      featureId: feature.id,
      featureVersionChecksum: checksumRuleDocument(feature),
      policy: await rechargePolicy({
        definitions,
        gameSystemId: snapshot.systemId,
        minimumRoll: charge.rechargeMinimumRoll
      }),
      beforeUsed: resource.used,
      maximum: resource.maximum
    })
  }
  return candidates
}

function publishedGraph(input: {
  current: ReusableDefinitionCurrentDto
  candidate: EncounterRechargeCandidate
}) {
  const graph = ruleGraphDefinitionDtoSchema.safeParse(input.current.document)
  if (!graph.success || input.current.id !== input.candidate.policy.graphDefinitionId) {
    throw new EncounterConflictError('Recharge graph is unavailable.')
  }
  return serverPublishedRuleDefinitionDtoSchema.parse({
    id: input.current.id,
    gameSystemId: input.current.gameSystemId,
    definitionFamilyKey: input.current.definitionFamilyKey,
    checksum: input.current.checksum,
    definition: graph.data
  })
}

function requireRechargeResult(input: {
  candidate: EncounterRechargeCandidate
  execution: ServerCompletedRuleExecutionDto
}) {
  const value = input.execution.outputs[input.candidate.policy.rechargedOutput]
  if (typeof value !== 'boolean')
    throw new EncounterValidationError('Recharge graph did not produce its pinned BOOLEAN output.')
  return value
}

function requireD6Request(continuation: ServerRuleExecutionContinuationDto) {
  if (
    continuation.request.kind !== 'INTEGER_RANGE' ||
    continuation.request.min !== 1 ||
    continuation.request.max !== 6
  ) {
    throw new EncounterValidationError('Recharge policy requested unsupported evidence.')
  }
}

/** Executes the System's pinned recharge graph for one candidate. The Encounter turn coordinator owns persistence and CAS. */
export async function executeEncounterRechargeCandidate(input: {
  candidate: EncounterRechargeCandidate
  occurrenceId: string
  definitions: CurrentReusableDefinitionSource
  runtime: RulesRuntimeService
  mode: EncounterEvidenceMode
  continuation?: ServerRuleExecutionContinuationDto
  rawDie?: number
  rollD6?: () => number
}): Promise<EncounterRechargeExecution | null> {
  if (input.mode === 'MANUAL') return null
  const adapter = rechargeRollCapabilityRegistry.require(input.candidate.policy.gameSystemId)
  if (
    adapter.graphDefinitionId !== input.candidate.policy.graphDefinitionId ||
    adapter.rechargedOutput !== input.candidate.policy.rechargedOutput
  ) {
    throw new EncounterConflictError('Recharge policy changed before execution.')
  }
  const current = await input.definitions.requireCurrent(input.candidate.policy.graphDefinitionId)
  requireCurrentIntegrity(current)
  if (
    current.id !== input.candidate.policy.graphDefinitionId ||
    current.gameSystemId !== input.candidate.policy.gameSystemId ||
    current.version !== input.candidate.policy.graphDefinitionVersion ||
    current.checksum !== input.candidate.policy.graphDefinitionChecksum
  ) {
    throw new EncounterConflictError('Recharge graph changed before execution.')
  }
  const published = publishedGraph({ current, candidate: input.candidate })
  const settle = async (continuation: ServerRuleExecutionContinuationDto, rawDie: number) => {
    requireD6Request(continuation)
    if (!Number.isInteger(rawDie) || rawDie < 1 || rawDie > 6)
      throw new EncounterValidationError('Recharge die must be an integer from 1 to 6.')
    if (
      continuation.occurrenceId !== input.occurrenceId ||
      continuation.graph.source.definitionId !== input.candidate.policy.graphDefinitionId ||
      continuation.graph.source.checksum !== input.candidate.policy.graphDefinitionChecksum
    ) {
      throw new EncounterConflictError('Recharge continuation is stale.')
    }
    const execution = await input.runtime.resume({
      continuation,
      response: { requestId: continuation.request.requestId, value: rawDie }
    })
    if (execution.status !== 'COMPLETE')
      throw new EncounterValidationError('Recharge policy requested more than one evidence stage.')
    const recharged = requireRechargeResult({ candidate: input.candidate, execution })
    return {
      kind: 'COMPLETE' as const,
      candidate: input.candidate,
      execution,
      recharged,
      afterUsed: recharged ? 0 : input.candidate.beforeUsed,
      rawDie
    }
  }
  if (input.continuation) {
    if (input.rawDie === undefined)
      throw new EncounterValidationError('Assisted recharge evidence is required.')
    return settle(input.continuation, input.rawDie)
  }
  if (input.rawDie !== undefined)
    throw new EncounterConflictError('Recharge has no pending evidence request.')
  const started = await input.runtime.executeResolved({
    command: {
      definitionId: published.id,
      occurrenceId: input.occurrenceId,
      facts: { [adapter.minimumRollFactKey]: input.candidate.policy.minimumRoll }
    },
    published
  })
  if (started.status === 'COMPLETE') {
    const recharged = requireRechargeResult({ candidate: input.candidate, execution: started })
    return {
      kind: 'COMPLETE',
      candidate: input.candidate,
      execution: started,
      recharged,
      afterUsed: recharged ? 0 : input.candidate.beforeUsed,
      rawDie: null
    }
  }
  requireD6Request(started.continuation)
  if (input.mode === 'PROMPT')
    return { kind: 'PENDING', candidate: input.candidate, continuation: started.continuation }
  if (!input.rollD6) throw new EncounterValidationError('Automatic recharge evidence is required.')
  return settle(started.continuation, input.rollD6())
}

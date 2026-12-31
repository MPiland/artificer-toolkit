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

import type { CurrentReusableDefinitionSource } from './ruleCapabilityStateService.js'
import type { EncounterEvidenceMode } from './encounterEvidenceMode.js'
import type { RulesRuntimeService } from './rulesRuntimeService.js'
import { findEncounterFeatureResource } from './encounterActorRuleOutput.js'
import { EncounterConflictError, EncounterValidationError } from './encounterErrors.js'
import { rechargeRollCapabilityRegistry } from './platformEncounterPolicy.js'

type EncounterRechargeActor = Pick<EncounterRunActorState, 'id' | 'kind'> & {
  snapshot: unknown
}

export type EncounterRechargeCandidate = {
  actorId: string
  featureId: string
  featureVersionChecksum: string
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
}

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

async function resolveCandidate(input: {
  definitions: CurrentReusableDefinitionSource
  actor: EncounterRechargeActor
  snapshotSystemId: string
  feature: FeatureDto
  resource: NonNullable<ReturnType<typeof findEncounterFeatureResource>>
}): Promise<EncounterRechargeCandidate | null> {
  const charge = input.feature.charges
  if (
    !charge ||
    !('resetKind' in charge) ||
    charge.resetKind !== 'RECHARGE_ROLL' ||
    charge.rechargeMinimumRoll === undefined
  )
    return null
  if (
    input.resource.maximum === null ||
    input.resource.remaining === null ||
    input.resource.used < 1 ||
    input.resource.used > input.resource.maximum
  ) {
    return null
  }
  const adapter = rechargeRollCapabilityRegistry.require(input.snapshotSystemId)
  const graph = await input.definitions.requireCurrent(adapter.graphDefinitionId)
  requireCurrentIntegrity(graph)
  if (
    graph.id !== adapter.graphDefinitionId ||
    graph.gameSystemId !== input.snapshotSystemId ||
    !ruleGraphDefinitionDtoSchema.safeParse(graph.document).success
  ) {
    throw new EncounterConflictError('Recharge graph definition is unavailable.')
  }
  return {
    actorId: input.actor.id,
    featureId: input.feature.id,
    featureVersionChecksum: checksumRuleDocument(input.feature),
    policy: {
      gameSystemId: graph.gameSystemId,
      graphDefinitionId: graph.id,
      graphDefinitionVersion: graph.version,
      graphDefinitionChecksum: graph.checksum,
      rechargedOutput: adapter.rechargedOutput,
      minimumRoll: charge.rechargeMinimumRoll
    },
    beforeUsed: input.resource.used,
    maximum: input.resource.maximum
  }
}

/** Selects the spent Features whose charge resets on a recharge roll. */
export async function discoverEncounterRechargeCandidates(input: {
  /** Recharge is evaluated only for the actor entering START_OF_TURN. */
  actorId: string
  encounterActors: readonly EncounterRechargeActor[]
  actorRules: EncounterActorRuleOutput
  definitions: CurrentReusableDefinitionSource
}): Promise<readonly EncounterRechargeCandidate[]> {
  const candidates: EncounterRechargeCandidate[] = []
  for (const actor of [...input.encounterActors].sort((left, right) =>
    left.id.localeCompare(right.id)
  )) {
    if (actor.id !== input.actorId) continue
    if (actor.kind !== 'CREATURE') continue
    const snapshot = snapshotCreature(actor)
    if (!snapshot) continue
    for (const feature of [...snapshot.features].sort((left, right) =>
      left.id.localeCompare(right.id)
    )) {
      const resource = findEncounterFeatureResource(input.actorRules, actor.id, feature.id)
      if (!resource) continue
      const candidate = await resolveCandidate({
        definitions: input.definitions,
        actor,
        snapshotSystemId: snapshot.systemId,
        feature,
        resource
      })
      if (candidate) candidates.push(candidate)
    }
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

/** Executes the System's pinned recharge graph for one Feature. The Encounter turn coordinator owns persistence and CAS. */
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

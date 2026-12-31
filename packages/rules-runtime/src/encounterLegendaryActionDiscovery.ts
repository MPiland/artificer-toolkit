import type { EncounterActorRuleOutput } from '@artificer-toolkit/schema/api/encounterActorRules'
import type { EncounterProjectionActorInput } from '@artificer-toolkit/schema/projections/encounterProjectionInput'
import { ruleGraphDefinitionDtoSchema } from '@artificer-toolkit/schema/api/rulesRuntime'
import type { FeatureDto } from '@artificer-toolkit/schema/features/feature'
import { dnd5eEncounterLifecycleReusableDefinitionDocumentDtoSchema } from '@artificer-toolkit/schema/shared/encounterLifecycle'
import type { ReusableDefinitionCurrentDto } from '@artificer-toolkit/schema/shared/reusableDefinitions'
import { checksumRuleDocument } from '@artificer-toolkit/shared/rules'
import type { CompiledSpell } from '@artificer-toolkit/shared/subjects/compilers'

import {
  assertEncounterFeatureActionCapabilityCurrent,
  type EncounterFeatureActionCapabilityDescriptor
} from './encounterFeatureActionCapabilityDiscovery.js'
import { findEncounterFeatureResource } from './encounterActorRuleOutput.js'
import { snapshotFeatureDefinitions } from './encounterActorState.js'
import { EncounterConflictError, EncounterValidationError } from './encounterErrors.js'
import type {
  EncounterMovementReactionEncounter,
  EncounterMovementReactionRuleStateCharacterSource
} from './encounterMovementReactionSources.js'
import {
  evaluateLegendaryActionEligibility,
  requireLegendaryActionCapabilityDefinitionIds
} from './legendaryActionEligibilityService.js'
import { legendaryActionEligibilityCapabilityRegistry } from './platformEncounterPolicy.js'
import type { LegendaryActionEligibilitySource } from './legendaryActionEligibilityService.js'
import { resolveEncounterRuleCapabilityStates } from './encounterRuleCapabilityState.js'
import type { ActiveRuleEffectRecord } from '@artificer-toolkit/schema/projections/activeRuleEffectPersistence'
import type { CurrentReusableDefinitionSource } from './ruleCapabilityStateService.js'
import type { RulesRuntimeService } from './rulesRuntimeService.js'

type EncounterLegendaryActionActor = EncounterProjectionActorInput

export interface EncounterLegendaryActionCandidate extends LegendaryActionEligibilitySource {
  action: EncounterFeatureActionCapabilityDescriptor
  featureCost: number
  poolBefore: number
  poolRemaining: number
  lifecycle: LegendaryActionEligibilitySource['lifecycle'] & {
    resourceRecovery: 'FULL'
    windowStage: 'END_OF_OTHER_ACTOR_TURN'
    refreshStage: 'START_OF_TURN'
    maximumActionsPerWindow: 1
  }
  eligibilityEvidence: Awaited<
    ReturnType<typeof evaluateLegendaryActionEligibility>
  >[number]['evidence']
}

function requireCurrentIntegrity(current: ReusableDefinitionCurrentDto): void {
  if (checksumRuleDocument(current.document) !== current.checksum)
    throw new EncounterConflictError('Legendary Action lifecycle definition checksum is invalid.')
}

function requireCreatureSnapshot(actor: EncounterLegendaryActionActor): {
  systemId: string
  features: readonly FeatureDto[]
} {
  if (actor.kind !== 'CREATURE' || !actor.systemId)
    throw new EncounterValidationError('Legendary Actions require an immutable Creature owner.')
  const features = snapshotFeatureDefinitions(actor)
  if (features.length === 0)
    throw new EncounterValidationError(
      'Legendary Action Creature snapshot has no normalized Features.'
    )
  return { systemId: actor.systemId, features }
}

async function resolveLifecycle(input: {
  definitions: CurrentReusableDefinitionSource
  feature: FeatureDto
  gameSystemId: string
}): Promise<EncounterLegendaryActionCandidate['lifecycle'] | null> {
  // A System without Legendary Action policy has no lifecycle definitions to match.
  const lifecycleFamilyKey = legendaryActionEligibilityCapabilityRegistry.find(
    input.gameSystemId
  )?.lifecycleDefinitionFamilyKey
  const matching: EncounterLegendaryActionCandidate['lifecycle'][] = []
  for (const definitionId of input.feature.ruleDefinitionIds ?? []) {
    const current = await input.definitions.requireCurrent(definitionId)
    requireCurrentIntegrity(current)
    if (current.id !== definitionId || current.gameSystemId !== input.gameSystemId)
      throw new EncounterConflictError(
        'Legendary Action lifecycle definition System identity is stale.'
      )
    if (current.definitionFamilyKey !== lifecycleFamilyKey) continue
    const lifecycle = dnd5eEncounterLifecycleReusableDefinitionDocumentDtoSchema.safeParse(
      current.document
    )
    if (!lifecycle.success || lifecycle.data.kind !== 'LEGENDARY_ACTION') continue
    const graph = await input.definitions.requireCurrent(
      lifecycle.data.eligibilityGraph.definitionId
    )
    requireCurrentIntegrity(graph)
    if (
      graph.id !== lifecycle.data.eligibilityGraph.definitionId ||
      graph.gameSystemId !== input.gameSystemId ||
      graph.definitionFamilyKey !== 'rules-runtime-graph' ||
      graph.version !== lifecycle.data.eligibilityGraph.definitionVersion ||
      graph.checksum !== lifecycle.data.eligibilityGraph.definitionChecksum ||
      !ruleGraphDefinitionDtoSchema.safeParse(graph.document).success
    )
      throw new EncounterConflictError('Legendary Action eligibility graph pin is stale.')
    matching.push({
      definitionId: current.id,
      definitionVersion: current.version,
      definitionChecksum: current.checksum,
      eligibilityGraphDefinitionId: graph.id,
      eligibilityGraphDefinitionVersion: graph.version,
      eligibilityGraphDefinitionChecksum: graph.checksum,
      eligibleOutput: lifecycle.data.eligibilityGraph.eligibleOutput,
      resourceRecovery: lifecycle.data.resourceRecovery,
      windowStage: lifecycle.data.windowStage,
      refreshStage: lifecycle.data.refreshStage,
      maximumActionsPerWindow: lifecycle.data.maximumActionsPerWindow
    })
  }
  if (matching.length === 0) return null
  if (matching.length !== 1)
    throw new EncounterValidationError('Feature has ambiguous Legendary Action lifecycle bindings.')
  return matching[0]!
}

function capabilityCost(
  capability: EncounterFeatureActionCapabilityDescriptor,
  ownerFeature: FeatureDto
): number | null {
  const resourceUse = capability.featureResourceUse
  const featureCharge =
    ownerFeature.charges?.limitKind === 'FIXED_AMOUNT' &&
    ownerFeature.charges.scalingKind === 'NONE'
      ? ownerFeature.charges
      : null
  if (
    capability.ownerFeatureId !== ownerFeature.id ||
    resourceUse === null ||
    featureCharge === null ||
    featureCharge.id !== resourceUse.chargeId ||
    !Number.isSafeInteger(featureCharge.amount) ||
    featureCharge.amount < 1 ||
    !Number.isSafeInteger(resourceUse.cost) ||
    resourceUse.cost < 1 ||
    resourceUse.cost > featureCharge.amount
  )
    return null
  return resourceUse.cost
}

export async function discoverEncounterLegendaryActionCandidates(input: {
  encounter: EncounterMovementReactionEncounter & {
    actors: readonly EncounterLegendaryActionActor[]
  }
  outgoingActorId: string
  occurrenceId: string
  actorRules: EncounterActorRuleOutput
  encounterFeatureCapabilities: readonly EncounterFeatureActionCapabilityDescriptor[]
  /** The Run's pinned Spells (D163), to recheck a Spell cast capability. */
  spells: ReadonlyMap<string, CompiledSpell>
  lockedCharacters: ReadonlyMap<string, EncounterMovementReactionRuleStateCharacterSource>
  activeEffectsByActorId: ReadonlyMap<string, readonly ActiveRuleEffectRecord[]>
  definitions: CurrentReusableDefinitionSource
  runtime: RulesRuntimeService
  windowUsed?: boolean
}): Promise<readonly EncounterLegendaryActionCandidate[]> {
  const capabilitiesByActorId = new Map<string, EncounterFeatureActionCapabilityDescriptor[]>()
  for (const capability of input.encounterFeatureCapabilities) {
    const entries = capabilitiesByActorId.get(capability.encounterActorId) ?? []
    entries.push(capability)
    capabilitiesByActorId.set(capability.encounterActorId, entries)
  }
  const candidateInputs: Omit<EncounterLegendaryActionCandidate, 'eligibilityEvidence'>[] = []
  for (const actor of [...input.encounter.actors].sort((left, right) =>
    left.id.localeCompare(right.id)
  )) {
    const capabilities = capabilitiesByActorId.get(actor.id) ?? []
    if (capabilities.length === 0) continue
    const snapshot = requireCreatureSnapshot(actor)
    const featuresById = new Map(snapshot.features.map((feature) => [feature.id, feature]))
    for (const capability of [...capabilities].sort((left, right) =>
      left.ownerFeatureId === right.ownerFeatureId
        ? left.actionId.localeCompare(right.actionId)
        : left.ownerFeatureId.localeCompare(right.ownerFeatureId)
    )) {
      assertEncounterFeatureActionCapabilityCurrent({ actor, capability, spells: input.spells })
      if (
        capability.gameSystemId !== input.encounter.gameSystemId ||
        capability.encounterActorId !== actor.id
      )
        throw new EncounterConflictError(
          'Legendary Action capability does not match its Encounter owner.'
        )
      const ownerFeature = featuresById.get(capability.ownerFeatureId)
      if (!ownerFeature)
        throw new EncounterConflictError('Legendary Action owner Feature is stale.')
      const lifecycle = await resolveLifecycle({
        definitions: input.definitions,
        feature: ownerFeature,
        gameSystemId: snapshot.systemId
      })
      if (!lifecycle) continue
      const cost = capabilityCost(capability, ownerFeature)
      if (cost === null) continue
      const resource = findEncounterFeatureResource(input.actorRules, actor.id, ownerFeature.id)
      if (
        !resource ||
        resource.maximum === null ||
        resource.remaining === null ||
        resource.used < 0 ||
        resource.remaining < cost
      )
        continue
      candidateInputs.push({
        ownerActorId: actor.id,
        ownerFeatureId: ownerFeature.id,
        actionId: capability.actionId,
        gameSystemId: snapshot.systemId,
        action: capability,
        featureCost: cost,
        poolBefore: resource.remaining,
        poolRemaining: resource.remaining - cost,
        lifecycle
      })
    }
  }
  if (candidateInputs.length === 0) return []
  const ownerActorIds = new Set(candidateInputs.map((candidate) => candidate.ownerActorId))
  const capabilityStates = await resolveEncounterRuleCapabilityStates({
    encounter: {
      ...input.encounter,
      actors: input.encounter.actors.filter((actor) => ownerActorIds.has(actor.id))
    },
    lockedCharacters: input.lockedCharacters,
    activeEffectsByActorId: input.activeEffectsByActorId,
    definitions: input.definitions,
    capabilityDefinitionIds: requireLegendaryActionCapabilityDefinitionIds(
      input.encounter.gameSystemId
    )
  })
  const evaluated = await evaluateLegendaryActionEligibility({
    runtime: input.runtime,
    definitions: input.definitions,
    occurrenceId: input.occurrenceId,
    candidates: candidateInputs.map((candidate) => {
      const capabilityState = capabilityStates.get(candidate.ownerActorId)
      if (!capabilityState)
        throw new EncounterConflictError('Legendary Action owner capability state is unavailable.')
      return {
        source: candidate,
        facts: {
          capabilityState: capabilityState.capabilityState,
          outgoingActorId: input.outgoingActorId,
          poolRemaining: candidate.poolBefore,
          windowUsed: input.windowUsed ?? false
        }
      }
    })
  })
  return evaluated
    .filter((entry) => entry.policy.eligible)
    .map((entry) => ({ ...entry.source, eligibilityEvidence: entry.evidence }))
    .sort(
      (left, right) =>
        left.ownerActorId.localeCompare(right.ownerActorId) ||
        left.ownerFeatureId.localeCompare(right.ownerFeatureId) ||
        left.actionId.localeCompare(right.actionId)
    )
}

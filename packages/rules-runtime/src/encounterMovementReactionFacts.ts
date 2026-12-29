import type { CompiledSpell } from '@artificer-toolkit/shared/subjects/compilers'
import { encounterActorRelationship } from './encounterActionTargetPolicy.js'
import type { EncounterRunState } from '@artificer-toolkit/schema/projections/encounterRunState'
import type { ReusableDefinitionCurrentDto } from '@artificer-toolkit/schema/shared/reusableDefinitions'
import type { SystemAuthoredDto } from '@artificer-toolkit/schema/vocabulary/system'

import type { ProjectableCharacterFacts } from './encounterActionProjection.js'
import { encounterActorCannotAttack } from './encounterActorBody.js'
import { discoverEncounterFeatureActionCapabilities } from './encounterFeatureActionCapabilityDiscoveryRegistry.js'
import type { EncounterBasicActionEntry } from './encounterBasicActionCapabilityDiscovery.js'
import { requireEncounterBasicActionDefinition } from './encounterBasicActions.js'
import { encounterLegendaryActionFeatureIds } from './encounterActionSources.js'
import type {
  EncounterMovementBasicReactions,
  EncounterMovementReactionCharacterSource
} from './encounterMovementReactionSources.js'
import type { MovementTarget } from './encounterMovementTargets.js'
import { movementReactionEligibilityCapabilityRegistry } from './platformEncounterPolicy.js'
import type { CurrentReusableDefinitionSource } from './ruleCapabilityStateService.js'

/**
 * The basic reactions the Run's System names for movement (D231). As in the turn's basic-action
 * catalogue, only a published entry is offered: one the System has not published offers nothing.
 */
export async function readEncounterMovementBasicReactions(input: {
  gameSystemId: string
  readCurrentDefinition: (definitionId: string) => Promise<ReusableDefinitionCurrentDto | null>
}): Promise<readonly EncounterBasicActionEntry[]> {
  // A System without movement reaction policy names no basic reactions.
  const ids =
    movementReactionEligibilityCapabilityRegistry.find(input.gameSystemId)
      ?.basicReactionDefinitionIds ?? []
  const published = await Promise.all(ids.map((id) => input.readCurrentDefinition(id)))
  return published
    .filter((current) => current !== null)
    .map((current) =>
      requireEncounterBasicActionDefinition({ gameSystemId: input.gameSystemId }, current)
    )
}

/** Builds reaction discovery facts from an already-authorized Run and target cohort. */
export function buildEncounterMovementReactionFacts<
  TCharacterFacts extends ProjectableCharacterFacts
>(input: {
  state: EncounterRunState
  /** Actors of Characters who left the Campaign (D81): they have no target and take no reaction. */
  departedActorIds: ReadonlySet<string>
  userId: string
  campaignOwnerUserId: string
  targets: ReadonlyMap<string, MovementTarget<TCharacterFacts>>
  system: SystemAuthoredDto
  /** The Run's pinned Spells (D163). */
  spells: ReadonlyMap<string, CompiledSpell>
  definitions: CurrentReusableDefinitionSource
  /** The System's movement basic reactions, read by `readEncounterMovementBasicReactions`. */
  basicReactions: readonly EncounterBasicActionEntry[]
}) {
  const { state, targets, system } = input
  if (state.automationMode === 'MANUAL')
    throw new Error('Movement reactions require an Assisted Encounter.')
  const actorIds = state.actorIds.filter((id) => !input.departedActorIds.has(id))
  const actors = actorIds.map((id) => {
    const target = targets.get(id)
    if (
      !target ||
      target.actor.id !== id ||
      target.actor.encounterId !== state.id ||
      target.actor.systemId !== state.gameSystemId
    )
      throw new Error('Projected movement actor does not match the Run.')
    return target.actor
  })
  const lockedCharacters = new Map<string, EncounterMovementReactionCharacterSource>()
  for (const actor of actors) {
    if (actor.kind !== 'CHARACTER') continue
    const source = targets.get(actor.id)?.characterReactionSource
    if (!source || !actor.sourceId || lockedCharacters.has(actor.sourceId))
      throw new Error('Encounter Character reaction source is unavailable or duplicated.')
    lockedCharacters.set(actor.sourceId, source)
  }
  const abilityDefinitions =
    'abilities' in system && Array.isArray(system.abilities)
      ? system.abilities.map(({ id, code }) => ({ id, code }))
      : []
  return {
    userId: input.userId,
    campaignOwnerUserId: input.campaignOwnerUserId,
    targets,
    state,
    encounter: { ...state, actors },
    automationMode: state.automationMode,
    lockedCharacters,
    activeEffectsByActorId: new Map(
      [...targets].map(([actorId, target]) => [actorId, target.activeEffects])
    ),
    encounterFeatureCapabilities: actors.flatMap((actor) =>
      // A creature that cannot attack makes no opportunity attack.
      actor.kind === 'CREATURE' && !encounterActorCannotAttack(actor)
        ? discoverEncounterFeatureActionCapabilities({
            actor,
            conditionDefinitionIds: system.conditionTypes.map((condition) => condition.id),
            abilityDefinitions,
            spells: input.spells
          })
        : []
    ),
    basicReactions: {
      entries: input.basicReactions,
      legendaryFeatureIds: new Set(
        actors.flatMap((actor) =>
          actor.kind === 'CREATURE' ? [...encounterLegendaryActionFeatureIds(actor)] : []
        )
      )
    } satisfies EncounterMovementBasicReactions,
    definitions: input.definitions,
    lockRelationship: async (pair: { reactorActorId: string; movingActorId: string }) => {
      const reactor = actors.find((actor) => actor.id === pair.reactorActorId)
      const moving = actors.find((actor) => actor.id === pair.movingActorId)
      if (!reactor || !moving) return null
      // Disposition is the one source of hostility (ADR 0034, D13).
      return encounterActorRelationship(reactor.disposition, moving.disposition)
    }
  }
}

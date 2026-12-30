import type { PinnedSenseDefinition } from '@artificer-toolkit/schema/projections/characterMechanics'
import type { SceneGrid } from '@artificer-toolkit/shared/vtt'

import { resolveEncounterCombatPerception } from './encounterCombatPerception.js'
import {
  deriveConditionCombatPerceptionContributions,
  type LockedCombatPerceptionEffect
} from './encounterCombatPerceptionContributions.js'
import { characterRuleActionSystemAdapterRegistry } from './platformEncounterPolicy.js'
import { combatPerceptionCapabilityRegistry } from './platformPolicyModules.js'
import {
  resolveRuleCapabilityState,
  type CurrentReusableDefinitionSource
} from './ruleCapabilityStateService.js'

/** A gridless footing that only converts typed ranges; nothing is measured on it. */
export const NEUTRAL_PERCEPTION_GRID: SceneGrid = {
  kind: 'GRIDLESS',
  pixelsPerUnit: 1,
  unit: 'FEET'
}

/** Clear air in the System's brightest light: no Scene darkens or obscures a Scene-free pair. */
export function neutralPerceptionEnvironment(gameSystemId: string) {
  return {
    distance: 0,
    lineOfEffect: true,
    sharedSurface: true,
    illumination:
      combatPerceptionCapabilityRegistry.require(gameSystemId).illuminationLevels[0]!.code,
    obscurement: 'NONE' as const,
    invisibleChannels: [],
    suppressedChannels: []
  }
}

/**
 * The part of an actor's perception that a map shows: which of its Senses still work, and whether
 * its ordinary sight does. Combat perception itself applies the suppressions its conditions and
 * active effects author, so a homebrew condition that blocks sight needs nothing more here.
 */
export async function resolveActorSight<
  TPinned extends { pin: PinnedSenseDefinition; label: string }
>(input: {
  gameSystemId: string
  actorId: string
  pinnedSenses: readonly TPinned[]
  activeEffects: readonly LockedCombatPerceptionEffect[]
  heldConditionIds: readonly string[]
  definitions: CurrentReusableDefinitionSource
}): Promise<{ pinnedSenses: TPinned[]; sightSuppressed: boolean }> {
  const { actorId, gameSystemId, pinnedSenses } = input
  const baselineCapabilities =
    characterRuleActionSystemAdapterRegistry
      .find(gameSystemId)
      ?.combatPerceptionBaselineCapabilities?.({ observerActorId: actorId }) ?? []
  const { conditionDefinitions } = await resolveRuleCapabilityState({
    definitions: input.definitions,
    gameSystemId,
    activeConditionDefinitionIds: input.heldConditionIds,
    capabilityDefinitionIds: []
  })
  const { finalCapabilities } = resolveEncounterCombatPerception({
    gameSystemId,
    requirement: 'SEE',
    observerActorId: actorId,
    sceneGrid: NEUTRAL_PERCEPTION_GRID,
    environment: neutralPerceptionEnvironment(gameSystemId),
    baselineCapabilities,
    pinnedSenseDefinitions: pinnedSenses.map(({ pin }) => pin),
    observerEffects: input.activeEffects,
    subjectEffects: [],
    localAreaEffects: [],
    observerConditionContributions: deriveConditionCombatPerceptionContributions({
      conditionDefinitions,
      relation: 'OBSERVER',
      sceneGrid: NEUTRAL_PERCEPTION_GRID
    })
  })
  return {
    pinnedSenses: pinnedSenses.flatMap((sense) => {
      const { pin } = sense
      const capabilities = pin.document.capabilities.filter((_, ordinal) =>
        finalCapabilities.some(
          ({ capabilityOrdinal, definitionId }) =>
            definitionId === pin.senseDefinitionId && capabilityOrdinal === ordinal
        )
      )
      return capabilities.length
        ? [{ ...sense, pin: { ...pin, document: { ...pin.document, capabilities } } }]
        : []
    }),
    sightSuppressed:
      baselineCapabilities.length > 0 &&
      !baselineCapabilities.some(({ instanceId }) =>
        finalCapabilities.some((capability) => capability.instanceId === instanceId)
      )
  }
}

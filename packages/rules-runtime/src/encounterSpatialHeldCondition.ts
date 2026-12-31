import { v5 as uuidv5 } from 'uuid'

import { activeRuleEffectDefinitionDtoSchema } from '@artificer-toolkit/schema/shared/activeRuleEffects'
import type { ActiveRuleEffectRecord } from '@artificer-toolkit/schema/projections/activeRuleEffectPersistence'
import type { EncounterSpatialRuleEffectRecord } from '@artificer-toolkit/schema/projections/spatialRuleEffectPersistence'

import { conditionBaselinePresent, countsFromNextOwnTurnEnd } from './encounterActionEffectPlans.js'
import { endSubscriptions } from './events/effectHooks.js'
import { discoverEncounterEventHooks } from './events/encounterEventHooks.js'

const SPATIAL_HELD_CONDITION_NAMESPACE = '8e3c1f52-6a0d-4b7e-a9c4-2d5f7b1e0c93'

/**
 * A condition timed in its holder's turns runs on when the zone's Concentration ends, unless its
 * own result names that Concentration.
 */
export const heldConditionEndsWithZone = (held: { holderTurns?: number; maintained?: true }) =>
  held.holderTurns === undefined || held.maintained === true

/**
 * The effect through which a zone holds the condition a creature gained by failing its save
 * (D146). It owns the condition for the zone: unless the condition lasts its own count of the
 * holder's turns (`endsWithZone`), it carries the zone's maintenance, so it ends with the zone's
 * Concentration. It ends when the creature leaves the area if the zone says so, and offers the
 * zone's escape. The zone's frozen graph is only its provenance, unless the holder repeats a
 * save against the condition: then the effect is that repeated save's, counted as any other
 * (Indigo's three failures, Violet's save at its source's next turn). A condition timed in its
 * holder's turns and gained during the holder's own turn (`currentActorId`: it walks in, or an
 * action lands on it) counts one more, as any lasting effect made on its anchor's turn does
 * (RULES-7); a turn boundary passes null, since a start-of-turn condition has that whole turn ahead
 * and an end-of-turn one is planned after the turn's count has run. Null when the zone holds no
 * condition, the save did not apply it (the creature resisted or is immune), or the zone already
 * holds it on the creature.
 */
export function planSpatialHeldCondition(input: {
  zone: Pick<EncounterSpatialRuleEffectRecord, 'id' | 'definition' | 'placement'>
  holder: { activeEffects: readonly ActiveRuleEffectRecord[]; conditionIds: readonly string[] }
  applications: readonly { kind: string; conditionId?: string }[]
  encounterId: string
  occurrenceId: string
  sourceCommandId: string
  targetActorId: string
  currentActorId: string | null
}) {
  const { zone, holder } = input
  const held = zone.placement.heldCondition
  if (
    !held ||
    zone.definition.origin.kind !== 'ENCOUNTER' ||
    !input.applications.some(
      (application) =>
        application.kind === 'CONDITION_APPLY' && application.conditionId === held.conditionId
    ) ||
    holder.activeEffects.some(({ definition }) =>
      definition.stateContributions.some(
        (contribution) =>
          contribution.kind === 'CONDITION_OWNERSHIP' &&
          contribution.heldBySpatialEffectId === zone.id
      )
    )
  )
    return null
  // A condition its holder repeats a save against is counted by that save's own graph, not the zone's.
  const repeat = held.repeatSave
  const remaining =
    repeat?.initialRemaining ??
    (held.holderTurns &&
      held.holderTurns +
        (countsFromNextOwnTurnEnd({
          includesCurrentTurn: held.includesCurrentTurn,
          anchorActorId: input.targetActorId,
          currentActorId: input.currentActorId
        })
          ? 1
          : 0))
  return {
    id: uuidv5(
      `${input.occurrenceId}:${input.sourceCommandId}:${zone.id}:${input.targetActorId}`,
      SPATIAL_HELD_CONDITION_NAMESPACE
    ),
    definition: activeRuleEffectDefinitionDtoSchema.parse({
      schemaVersion: 2,
      linkedEffectId: null,
      originLevel: null,
      origin: {
        kind: 'ENCOUNTER',
        sourceAggregateId: input.encounterId,
        sourceOccurrenceId: input.occurrenceId,
        rootCommandId: input.sourceCommandId,
        sourceActorId: zone.definition.origin.sourceActorId
      },
      authoredEffectId: zone.definition.authoredEffectId,
      compiledEntryId: repeat?.compiledEntryId ?? zone.definition.compiledEntryId,
      frozenGraphNodeId: repeat?.frozenGraphNodeId ?? zone.definition.frozenGraphNodeId,
      frozenGraph: repeat?.frozenGraph ?? zone.definition.frozenGraph,
      adapterFacts: repeat?.adapterFacts ?? {},
      perceptionContributions: [],
      recurrence: {
        recurrenceStage: repeat?.recurrenceStage ?? (held.holderTurns ? 'END_OF_TURN' : 'NONE'),
        anchor: repeat?.anchor ?? 'HOLDER',
        endTriggers: held.endsOnLeavingArea
          ? [{ event: 'LIFECYCLE', timing: 'END', code: 'ON_LEAVING_AREA' }]
          : [],
        endOnConditionIds: [],
        holderEnd: null,
        ...(repeat?.saveThresholds ? { saveThresholds: repeat.saveThresholds } : {}),
        lifetimeScope: 'ENCOUNTER',
        expiration: remaining
          ? {
              kind: 'TICKS',
              initialRemaining: remaining,
              decrementStage: repeat?.recurrenceStage ?? 'END_OF_TURN'
            }
          : { kind: 'INDEFINITE' }
      },
      stateContributions: [
        {
          kind: 'CONDITION_OWNERSHIP',
          conditionId: held.conditionId,
          baselinePresent: conditionBaselinePresent(holder, held.conditionId),
          ...(held.recordsSource ? { sourceActorId: zone.definition.origin.sourceActorId } : {}),
          heldBySpatialEffectId: zone.id
        },
        ...(held.escape
          ? [
              {
                kind: 'CONDITION_ESCAPE',
                label: zone.placement.label,
                activation: held.escape.activation,
                checks: held.escape.checks,
                dc: held.escape.dc
              }
            ]
          : [])
      ]
    }),
    lifecycle: { schemaVersion: 1 as const, remainingTicks: remaining ?? null },
    endsWithZone: heldConditionEndsWithZone(held)
  }
}

/** The zone an effect holds its condition for until the holder leaves the zone's area, or null. */
function heldUntilLeavingZoneId({ definition }: Pick<ActiveRuleEffectRecord, 'definition'>) {
  if (!endSubscriptions({ definition }).some((subscription) => subscription.event === 'AREA_LEFT'))
    return null
  for (const contribution of definition.stateContributions)
    if (contribution.kind === 'CONDITION_OWNERSHIP' && contribution.heldBySpatialEffectId)
      return contribution.heldBySpatialEffectId
  return null
}

/** Whether the effect ends as its holder leaves this zone's area: the departure is raised on it as `AREA_LEFT`. */
export function endsOnLeavingZone(
  effect: Pick<ActiveRuleEffectRecord, 'id' | 'definition' | 'lifecycle'>,
  zoneEffectId: string
) {
  return (
    discoverEncounterEventHooks({
      effects: [effect],
      events: [{ kind: 'AREA_LEFT', zoneEffectId }]
    }).ended.length > 0
  )
}

/** Each creature's zones holding a condition on it until it leaves their area (D146). */
export function leavingAreaHolds(
  targets: Iterable<{
    actor: { id: string }
    activeEffects: readonly Pick<ActiveRuleEffectRecord, 'definition'>[]
  }>
) {
  return [...targets].flatMap(({ actor, activeEffects }) =>
    activeEffects.flatMap((effect) => {
      const zoneEffectId = heldUntilLeavingZoneId(effect)
      return zoneEffectId ? [{ actorId: actor.id, zoneEffectId }] : []
    })
  )
}

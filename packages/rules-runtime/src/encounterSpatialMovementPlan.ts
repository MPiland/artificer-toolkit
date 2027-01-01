import { deriveEncounterCharacterMechanicsEventCommandId } from './encounterCharacterMechanicsBatch.js'
import { checksumRuleDocument } from '@artificer-toolkit/shared/rules'
import type { FrozenMovementReactionRemainder } from './encounterSpatialMovementRuleService.js'
import {
  planEncounterMechanicsBatch,
  type EncounterMechanicsBatchInput,
  type EncounterMechanicsBatchPlan
} from './encounterMechanicsBatchPlan.js'
import {
  projectEncounterActionTarget,
  type ProjectableCharacterFacts
} from './encounterActionProjection.js'
import {
  characterFailedSaveSpends,
  creatureAfterFailedSaveSpends,
  failedSavesOf,
  failedSaveSpendsOf
} from './encounterEffectFailedSave.js'
import type { MovementTarget } from './encounterMovementTargets.js'
import type { ActiveRuleEffectRecord } from '@artificer-toolkit/schema/projections/activeRuleEffectPersistence'
import type { EncounterActorDispositionDto } from '@artificer-toolkit/schema/api/encounterData'
import { spatialContactsSettle } from '@artificer-toolkit/schema/shared/ruleExecutionMechanics'
import { prepareNativeIncomingDamageGrantTriggers } from './encounterActionEffects.js'
import { incomingDamageGrantRecords } from './encounterEndedEffectRelease.js'
import { turnEffectOwner } from './encounterTurnEffectState.js'
import {
  spatialDamageEnds,
  spatialDamageEndsPerExecution,
  targetStateAfterEndedEffects
} from './encounterSpatialDamageEnds.js'

type MovementSpatialExecution =
  FrozenMovementReactionRemainder['completedSpatialExecutions'][number]
/** What settling needs of a spatial execution, whether a movement contact's or a turn boundary's. */
type SpatialExecution = Pick<
  MovementSpatialExecution,
  'ordinal' | 'targetTransition' | 'applications'
> & {
  candidate: Pick<MovementSpatialExecution['candidate'], 'failedSaveChoice'> & {
    candidate: { targetActorId: string; sourceActorId: string | null }
  }
}

/**
 * The order a spatial prefix settles its creatures in, which fixes each Character's command-id
 * ordinal: Characters by Character id, then other creatures by actor id.
 */
export function orderSpatialSettlementActors<
  TActor extends { id: string; kind: string; sourceId: string | null }
>(actors: readonly TActor[]): TActor[] {
  return [
    ...actors
      .filter((actor) => actor.kind === 'CHARACTER')
      .sort((left, right) => left.sourceId!.localeCompare(right.sourceId!)),
    ...actors
      .filter((actor) => actor.kind !== 'CHARACTER')
      .sort((left, right) => left.id.localeCompare(right.id))
  ]
}

type Settlement = {
  batch: EncounterMechanicsBatchInput
  plan: EncounterMechanicsBatchPlan
  /** The target's effects its zones' damage ended, whose releases the batch applies last. */
  endedEffects: ActiveRuleEffectRecord[]
  /** The timed grants the target's passive features owe the zones' damage, made after the batch. */
  grants: ActiveRuleEffectRecord[]
  /**
   * The target's damaged discovery from the ends stage (spatialDamageEnds): what its raises found
   * owing a repeat save, less the effects they ended. Null without damageEnds.
   */
  repeatSaveEffects: ActiveRuleEffectRecord[] | null
}

/** Plans a verified completed spatial prefix without publishing target or effect state. */
export function planNativeSpatialMovementPrefix<
  TCharacterFacts extends ProjectableCharacterFacts
>(input: {
  targets: ReadonlyMap<string, MovementTarget<TCharacterFacts>>
  executions: readonly SpatialExecution[]
  encounterId: string
  expectedEncounterVersion: number
  campaignId: string
  gameSystemId: string
  occurrenceId: string
  sourceCommandId: string
  occurredAt: string
  userId: string
  projectTargets?: boolean
  /** The command-id phase and first ordinal; a movement keys them by its first execution. */
  commandId?: {
    phase: 'SPATIAL_EFFECT' | 'TURN_ZONE_EFFECT' | 'MELEE_RETALIATION'
    ordinal: number
  }
  /**
   * Which targets settle: every creature the contacts caught (a turn boundary), or those the contacts
   * changed or otherwise settle on (`spatialContactsSettle`), so an interception such as Death Ward
   * that left a creature as it was still spends and the creature's damage raises.
   */
  settle: 'EVERY_TARGET' | 'CHANGED_OR_DAMAGED'
  /**
   * Set when the zones' damage ends the target's effects that end on damage (a turn zone, a melee
   * retaliation): the batch then releases what those effects held after the zones' applications.
   */
  damageEnds?: {
    turnActorId: string | null
    dispositions: ReadonlyMap<string, EncounterActorDispositionDto>
    /** Whether the zones' damage also gives the target the timed grants its passive features owe. */
    incomingDamageGrants?: boolean
    /**
     * The DAMAGED(AFTER) raise unit (D220): each execution its own raise (a turn zone), or one raise
     * per target for the command (a melee retaliation).
     */
    raise: 'PER_EXECUTION' | 'PER_COMMAND'
  }
}): {
  projectedTargets: ReadonlyMap<string, MovementTarget<TCharacterFacts>>
  settlements: Settlement[]
} {
  const executionsByTarget = new Map<string, SpatialExecution[]>()
  for (const execution of input.executions) {
    const targetActorId = execution.candidate.candidate.targetActorId
    const target = input.targets.get(targetActorId)
    if (!target) throw new Error('Spatial execution target is unavailable.')
    if (
      target.actor.id !== targetActorId ||
      target.actor.encounterId !== input.encounterId ||
      target.actor.systemId !== input.gameSystemId
    )
      throw new Error('Spatial execution target is stale.')
    const grouped = executionsByTarget.get(targetActorId) ?? []
    const previous = grouped.at(-1)
    if (previous && !sameState(previous.targetTransition.after, execution.targetTransition.before))
      throw new Error('Spatial target transitions do not chain.')
    grouped.push(execution)
    executionsByTarget.set(targetActorId, grouped)
  }

  // A turn spends its failed saves' uses when it commits whole, so its plan leaves them out.
  const failedSaveSpends = (targetActorId: string) =>
    input.settle === 'CHANGED_OR_DAMAGED'
      ? failedSaveSpendsOf(
          failedSavesOf(executionsByTarget.get(targetActorId)!.map(({ candidate }) => candidate)),
          targetActorId
        )
      : []
  const changed = [...executionsByTarget].flatMap(([targetActorId, executions]) => {
    const target = input.targets.get(targetActorId)
    const first = executions[0]
    const last = executions.at(-1)
    if (!target || !first || !last) throw new Error('Spatial execution target is unavailable.')
    assertInitialTransition(targetActorId, target, first)
    return input.settle === 'CHANGED_OR_DAMAGED' &&
      !spatialContactsSettle(executions) &&
      sameState(first.targetTransition.before, last.targetTransition.after)
      ? []
      : [[targetActorId, target] as const]
  })
  const projectedTargets = new Map(input.targets)
  const settlements: Settlement[] = []
  for (const [ordinal, actor] of orderSpatialSettlementActors(
    changed.map(([, target]) => target.actor)
  ).entries()) {
    const targetActorId = actor.id
    const target = input.targets.get(targetActorId)
    const executions = executionsByTarget.get(targetActorId)
    if (!target || !executions) throw new Error('Spatial execution target is unavailable.')
    const ends = input.damageEnds
      ? (input.damageEnds.raise === 'PER_EXECUTION'
          ? spatialDamageEndsPerExecution
          : spatialDamageEnds)({
          holderActorId: targetActorId,
          held: target.activeEffects,
          executions,
          turnActorId: input.damageEnds.turnActorId,
          dispositions: input.damageEnds.dispositions,
          ...(input.damageEnds.incomingDamageGrants
            ? {
                grantTriggers: prepareNativeIncomingDamageGrantTriggers({
                  encounter: {
                    id: input.encounterId,
                    currentActorId: input.damageEnds.turnActorId
                  },
                  holder: target.actor,
                  held: target.activeEffects,
                  occurrenceId: input.occurrenceId,
                  commandId: input.sourceCommandId,
                  ordinal: input.commandId?.phase ?? 'SPATIAL_EFFECT',
                  activeEffectsByActorId: new Map(
                    [...input.targets].map(([actorId, entry]) => [actorId, entry.activeEffects])
                  )
                })
              }
            : {})
        })
      : null
    const applications = [
      ...executions.flatMap((execution) =>
        execution.applications.map((application) => ({ ...application, targetActorId }))
      ),
      ...(ends?.releases ?? [])
    ]
    const batch: EncounterMechanicsBatchInput = {
      encounterId: input.encounterId,
      targetActorId,
      expectedEncounterVersion: input.expectedEncounterVersion,
      occurrenceId: input.occurrenceId,
      sourceCommandId: input.sourceCommandId,
      commandId:
        target.actor.kind === 'CHARACTER'
          ? deriveEncounterCharacterMechanicsEventCommandId({
              occurrenceId: input.occurrenceId,
              sourceCommandId: input.sourceCommandId,
              phase: input.commandId?.phase ?? 'SPATIAL_EFFECT',
              // Preserve first-segment IDs and reserve disjoint ordinals for later segments.
              ordinal: (input.commandId?.ordinal ?? input.executions[0]?.ordinal ?? 0) + ordinal,
              targetCharacterId: target.actor.sourceId
            })
          : input.sourceCommandId,
      occurredAt: input.occurredAt,
      applications,
      expectedCharacterStreamVersion: target.characterFacts?.active.play.streamVersion ?? null,
      effectiveMaximumHitPoints: target.effectiveMaximumHitPoints,
      damageInterceptions: target.damageInterceptions,
      sheetMaximumHitPoints: target.sheetMaximumHitPoints,
      effectiveScalarValues: target.effectiveScalarValues,
      forceVersionAdvance: target.actor.kind === 'CHARACTER',
      ...characterFailedSaveSpends(failedSaveSpends(targetActorId))
    }
    const settled = planEncounterMechanicsBatch({
      batch,
      actor: target.actor,
      userId: input.userId,
      ...(target.characterFacts ? { characterFacts: target.characterFacts } : {})
    })
    const plan = {
      ...settled,
      updatedActor: creatureAfterFailedSaveSpends(
        settled.updatedActor,
        failedSaveSpends(targetActorId)
      )
    }
    const last = executions.at(-1)
    if (
      !last ||
      !sameState(
        targetStateAfterEndedEffects(last.targetTransition.after, ends?.releases ?? []),
        plan.targetTransition.after
      )
    )
      throw new Error('Spatial target plan does not match evaluated outcomes.')
    const endedEffects = ends?.endedEffects ?? []
    const kept = target.activeEffects.filter(
      ({ id }) => !endedEffects.some((ended) => ended.id === id)
    )
    const grants = incomingDamageGrantRecords({
      grants: ends?.grants ?? [],
      owner: turnEffectOwner(target.actor, input.encounterId),
      current: kept,
      occurredAt: input.occurredAt
    })
    if (input.projectTargets !== false)
      projectedTargets.set(
        targetActorId,
        projectEncounterActionTarget({
          target: { ...target, activeEffects: [...kept, ...grants] },
          actor: plan.updatedActor,
          plan,
          campaignId: input.campaignId,
          gameSystemId: input.gameSystemId,
          occurredAt: input.occurredAt
        })
      )
    settlements.push({
      batch,
      plan,
      endedEffects,
      grants,
      repeatSaveEffects: ends?.repeatSaveEffects ?? null
    })
  }
  return { projectedTargets, settlements }
}

function assertInitialTransition<TCharacterFacts extends ProjectableCharacterFacts>(
  targetActorId: string,
  target: MovementTarget<TCharacterFacts>,
  execution: SpatialExecution
) {
  const expectedChecksum = checksumRuleDocument({
    targetActorId,
    currentHitPoints: target.state.current,
    temporaryHitPoints: target.state.temporary,
    maximumHitPoints: target.effectiveMaximumHitPoints,
    conditionIds: target.state.conditions,
    scalarValues: target.effectiveScalarValues
  })
  if (
    execution.targetTransition.checksum !== expectedChecksum ||
    !sameState(execution.targetTransition.before, {
      currentHitPoints: target.state.current,
      temporaryHitPoints: target.state.temporary,
      maximumHitPoints: target.effectiveMaximumHitPoints,
      conditionIds: target.state.conditions,
      scalarValues: target.effectiveScalarValues
    })
  )
    throw new Error('Spatial target state is stale.')
}

function sameState(
  left: {
    currentHitPoints: number
    temporaryHitPoints: number
    maximumHitPoints: number
    conditionIds: readonly string[]
    scalarValues: Readonly<Record<string, number>>
  },
  right: {
    currentHitPoints: number
    temporaryHitPoints: number
    maximumHitPoints: number
    conditionIds: readonly string[]
    scalarValues: Readonly<Record<string, number>>
  }
) {
  return (
    checksumRuleDocument({
      currentHitPoints: left.currentHitPoints,
      temporaryHitPoints: left.temporaryHitPoints,
      maximumHitPoints: left.maximumHitPoints,
      conditionIds: left.conditionIds,
      scalarValues: left.scalarValues
    }) ===
    checksumRuleDocument({
      currentHitPoints: right.currentHitPoints,
      temporaryHitPoints: right.temporaryHitPoints,
      maximumHitPoints: right.maximumHitPoints,
      conditionIds: right.conditionIds,
      scalarValues: right.scalarValues
    })
  )
}

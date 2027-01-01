import type {
  ServerKernelRuleExecutionPendingSnapshotDto,
  ServerRuleExecutionPendingSnapshotDto
} from '@artificer-toolkit/schema/shared/ruleExecutionPendingSnapshots'
import type {
  EffectFailedSaveChoiceDto,
  EncounterFailedSaveChoicePinDto
} from '@artificer-toolkit/schema/shared/ruleExecutionFailedSaveChoice'
import type { TurnCoordinatorRootDto } from '@artificer-toolkit/schema/shared/ruleExecutionTurnPending'
import { movementPendingDamageSave } from '@artificer-toolkit/schema/shared/ruleExecutionSpatialPendingContexts'

import { failedSavesOf, turnRootFailedSaves } from './encounterEffectFailedSave.js'
import { contestCheckMovementContinuation } from './encounterMovementPendingContext.js'
import type { MovementTarget } from './encounterMovementTargets.js'

type PendingContext = ServerRuleExecutionPendingSnapshotDto['applicationContext']
type DamageSaveContext = NonNullable<ReturnType<typeof movementPendingDamageSave>>['context']

/** A Character as a waiting decision was sealed against it. */
export interface SealedCharacter {
  actorId: string
  streamVersion: number
  /** Null where only the version was kept. */
  currentness: MovementTarget['characterCurrentness']
}

type SpatialContact = {
  candidate: { targetActorId: string }
  target:
    | {
        kind: 'CHARACTER'
        streamVersion: number
        projectionChecksum: string
        mechanicalContextChecksum: string
      }
    | { kind: 'ENCOUNTER_ACTOR' }
}

const ofContact = ({ candidate, target }: SpatialContact): SealedCharacter[] =>
  target.kind === 'CHARACTER' ? [sealed(candidate.targetActorId, target)] : []

const ofTurnEffect = (entry: {
  targetActorId: string
  owner:
    | {
        kind: 'CHARACTER'
        streamVersion: number
        projectionChecksum: string
        mechanicalContextChecksum: string
      }
    | { kind: 'ENCOUNTER_ACTOR' }
}): SealedCharacter[] =>
  entry.owner.kind === 'CHARACTER' ? [sealed(entry.targetActorId, entry.owner)] : []

function sealed(
  actorId: string,
  pin: { streamVersion: number; projectionChecksum: string; mechanicalContextChecksum: string }
): SealedCharacter {
  const { streamVersion, projectionChecksum, mechanicalContextChecksum } = pin
  return { actorId, streamVersion, currentness: { projectionChecksum, mechanicalContextChecksum } }
}

function ofDamageSave({ application, targetCharacter }: DamageSaveContext): SealedCharacter[] {
  return targetCharacter
    ? [
        sealed(application.targetActorId, {
          ...targetCharacter,
          projectionChecksum: targetCharacter.baseProjectionChecksum
        })
      ]
    : []
}

/** What the turn's settled phases were planned against, in the order the turn runs them. */
function ofTurnRoot(
  root: Pick<
    TurnCoordinatorRootDto,
    | 'outgoingTurn'
    | 'outgoingZoneTurn'
    | 'completedLegendaryActions'
    | 'completedDeathSavePlan'
    | 'incomingTurn'
  >
): SealedCharacter[] {
  const ofPhase = (phase: TurnCoordinatorRootDto['outgoingTurn']) =>
    phase?.kind === 'STAGED' ? phase.plan.executions.flatMap(ofTurnEffect) : []
  return [
    ...ofPhase(root.outgoingTurn),
    ...(root.outgoingZoneTurn?.executions.flatMap(({ candidate }) => ofContact(candidate)) ?? []),
    ...(root.completedLegendaryActions?.flatMap(({ resolution }) =>
      resolution.kind === 'EXECUTED'
        ? resolution.characterTransitions.map((transition) => ({
            actorId: resolution.targetActorId,
            streamVersion: transition.beforeStreamVersion,
            currentness: null
          }))
        : []
    ) ?? []),
    ...(root.completedDeathSavePlan ? ofDeathSave(root.completedDeathSavePlan.candidate) : []),
    ...ofPhase(root.incomingTurn)
  ]
}

const ofDeathSave = (candidate: { actorId: string; streamVersion: number }): SealedCharacter[] => [
  { actorId: candidate.actorId, streamVersion: candidate.streamVersion, currentness: null }
]

type PausedWalk = NonNullable<ReturnType<typeof pausedWalk>>

/** The walk a decision interrupts at a reaction, a passage or a contest; null when it interrupts none. */
function pausedWalk(context: PendingContext) {
  switch (context.kind) {
    case 'ENCOUNTER_MOVEMENT_REACTION':
      return context
    case 'ENCOUNTER_MOVEMENT_PASSAGE_CHOICE':
      return context.movement
    case 'ENCOUNTER_CONTEST_CHECK':
      return contestCheckMovementContinuation(context)
    default:
      return null
  }
}

/** How many contacts a paused walk has committed: each pause at a boundary settles those before it. */
function committedContacts({ appliedSpatialPrefix: prefix }: PausedWalk): number {
  return prefix?.status === 'BATCH_COMPLETE' && prefix.batchKind === 'ENCOUNTER_SPATIAL_MOVEMENT'
    ? prefix.executions.length
    : 0
}

/** How many contacts the move a decision interrupts has committed. */
export function committedMovementExecutions(context: PendingContext): number {
  const walk = pausedWalk(context)
  return walk ? committedContacts(walk) : 0
}

const uncommittedContacts = (walk: PausedWalk) =>
  walk.completedSpatialExecutions.slice(committedContacts(walk)).map(({ candidate }) => candidate)

/** The contacts of a paused walk still to settle: those already applied are behind it. */
function ofMovement(move: PausedWalk) {
  return {
    completed: uncommittedContacts(move).flatMap(ofContact),
    remaining: move.remainingSpatialCandidates.flatMap(ofContact)
  }
}

function sealedInOrder(context: PendingContext): SealedCharacter[] {
  switch (context.kind) {
    case 'ENCOUNTER_TURN_ACTIVE_EFFECTS':
      return [
        ...ofTurnRoot(context.root),
        ...[
          ...context.completedExecutions,
          context.currentCandidate,
          ...context.remainingCandidates
        ].flatMap(ofTurnEffect)
      ]
    case 'ENCOUNTER_TURN_ZONE_EFFECTS':
      return [
        ...ofTurnRoot(context.root),
        ...[
          ...context.completedExecutions.map(({ candidate }) => candidate),
          context.currentCandidate,
          ...context.remainingCandidates
        ].flatMap(ofContact)
      ]
    case 'ENCOUNTER_TURN_DEATH_SAVE':
      return [...ofTurnRoot(context.root), ...ofDeathSave(context.candidate)]
    case 'ENCOUNTER_INITIATIVE':
    case 'ENCOUNTER_INITIATIVE_DECLARATION':
    case 'ENCOUNTER_TURN_RECHARGE':
    case 'ENCOUNTER_TURN_LEGENDARY_ACTION_CHOICE':
      return ofTurnRoot(context.root)
    case 'ENCOUNTER_TURN_LEGENDARY_ACTION_EVIDENCE': {
      const pin = context.failedSave?.offer.pin
      return [
        ...ofTurnRoot(context.root),
        ...(pin?.character
          ? [
              {
                actorId: pin.targetActorId,
                streamVersion: pin.character.streamVersion,
                currentness: null
              }
            ]
          : [])
      ]
    }
    case 'ENCOUNTER_SPATIAL_MOVEMENT':
      return [
        ...context.completedExecutions.map(({ candidate }) => candidate),
        context.currentCandidate,
        ...context.remainingCandidates
      ].flatMap(ofContact)
    case 'ENCOUNTER_MOVEMENT_REACTION': {
      const { phase } = context
      // The room resumes a walk whose reaction was taken against the Run as the reaction left it.
      if (phase.kind === 'CHOICE' && phase.reactionChildren?.length) return []
      const damageSave = movementPendingDamageSave(phase)
      const { completed, remaining } = ofMovement(context)
      return [
        ...completed,
        ...(phase.kind === 'SPATIAL_EVIDENCE' ? ofContact(phase.currentCandidate) : []),
        ...(damageSave ? ofDamageSave(damageSave.context) : []),
        ...remaining
      ]
    }
    case 'ENCOUNTER_MOVEMENT_PASSAGE_CHOICE': {
      const { completed, remaining } = ofMovement(context.movement)
      return [...completed, ...remaining]
    }
    case 'ENCOUNTER_CONTEST_CHECK': {
      const move = contestCheckMovementContinuation(context)
      if (!move) return []
      const { completed, remaining } = ofMovement(move)
      return [...completed, ...remaining]
    }
    case 'ENCOUNTER_DAMAGE_SAVE_CHECK':
      return ofDamageSave(context)
    case 'ENCOUNTER_D20_WINDOW':
      return context.source.kind === 'DAMAGE_SAVE_CHECK' ? ofDamageSave(context.source.context) : []
    default:
      return []
  }
}

/**
 * The Characters a waiting turn, move or damage save was sealed against, each as it was before the
 * decision staged anything on it: a later phase keeps the Character an earlier one left.
 */
export function encounterSealedCharacters(
  snapshot: Pick<ServerRuleExecutionPendingSnapshotDto, 'applicationContext'>
): SealedCharacter[] {
  const first = new Map<string, SealedCharacter>()
  for (const character of sealedInOrder(snapshot.applicationContext))
    if (!first.has(character.actorId)) first.set(character.actorId, character)
  return [...first.values()]
}

/** What the waiting turn or move asked its creatures about their failed saves, in the order it asked. */
function askedFailedSaves(context: PendingContext): EffectFailedSaveChoiceDto[] {
  switch (context.kind) {
    case 'ENCOUNTER_TURN_ACTIVE_EFFECTS':
      return [
        ...turnRootFailedSaves(context.root),
        ...failedSavesOf([...context.completedExecutions, context.currentCandidate])
      ]
    case 'ENCOUNTER_TURN_ZONE_EFFECTS':
      return [
        ...turnRootFailedSaves(context.root),
        ...failedSavesOf([
          ...context.completedExecutions.map(({ candidate }) => candidate),
          context.currentCandidate
        ])
      ]
    case 'ENCOUNTER_TURN_DEATH_SAVE':
      return [
        ...turnRootFailedSaves(context.root),
        ...(context.held ? [{ pin: context.held.pin, decision: null }] : [])
      ]
    case 'ENCOUNTER_INITIATIVE':
    case 'ENCOUNTER_INITIATIVE_DECLARATION':
    case 'ENCOUNTER_TURN_RECHARGE':
    case 'ENCOUNTER_TURN_LEGENDARY_ACTION_CHOICE':
      return turnRootFailedSaves(context.root)
    case 'ENCOUNTER_TURN_LEGENDARY_ACTION_EVIDENCE':
      return [
        ...turnRootFailedSaves(context.root),
        ...(context.failedSave
          ? [{ pin: context.failedSave.offer.pin, decision: context.failedSave.decision }]
          : [])
      ]
    case 'ENCOUNTER_SPATIAL_MOVEMENT':
      return failedSavesOf([
        ...context.completedExecutions.map(({ candidate }) => candidate),
        context.currentCandidate
      ])
    default: {
      const walk = pausedWalk(context)
      if (!walk) return []
      return failedSavesOf([
        ...uncommittedContacts(walk),
        ...(context.kind === 'ENCOUNTER_MOVEMENT_REACTION' &&
        context.phase.kind === 'SPATIAL_EVIDENCE'
          ? [context.phase.currentCandidate]
          : [])
      ])
    }
  }
}

/** Every offer about a failed save that a waiting decision still has open. */
export function waitingFailedSavePins({
  applicationContext: context,
  heldDamageSave
}: Parameters<typeof encounterOfferedCharacters>[0]): EncounterFailedSaveChoicePinDto[] {
  const area = context.kind === 'ENCOUNTER_AREA_ACTION' ? context.targets : []
  const actions = [context, ...area.map(({ snapshot }) => snapshot.applicationContext)]
  return [
    ...askedFailedSaves(context),
    ...area.flatMap(({ failedSaveChoice }) => failedSaveChoice ?? [])
  ]
    .flatMap(({ pin, decision }) => (decision ? [] : [pin]))
    .concat(
      heldDamageSave?.pin ?? [],
      actions.flatMap((action) =>
        action.kind === 'ENCOUNTER_ACTION' && action.pause?.kind === 'FAILED_SAVE_CHOICE'
          ? [action.pause.payload.pin]
          : []
      )
    )
}

export type OfferedCharacter = NonNullable<EncounterFailedSaveChoicePinDto['character']>

/**
 * The Sheet version and the pools each Character was first offered for its failed saves, and its play
 * state at its last offer. A use spent from one of those pools while a decision waits is no change to
 * what the decision was sealed against.
 */
export function encounterOfferedCharacters(
  snapshot: Pick<ServerRuleExecutionPendingSnapshotDto, 'applicationContext'> &
    Pick<ServerKernelRuleExecutionPendingSnapshotDto, 'heldDamageSave'>
): ReadonlyMap<string, OfferedCharacter> {
  const offered = new Map<string, OfferedCharacter>()
  for (const { pin } of [
    ...askedFailedSaves(snapshot.applicationContext),
    ...(snapshot.heldDamageSave ? [snapshot.heldDamageSave] : [])
  ]) {
    if (!pin.character) continue
    const first = offered.get(pin.targetActorId)
    offered.set(
      pin.targetActorId,
      first
        ? {
            streamVersion: first.streamVersion,
            stateChecksum: pin.character.stateChecksum,
            pools: [
              ...first.pools,
              ...pin.character.pools.filter(
                ({ poolId }) => !first.pools.some((pool) => pool.poolId === poolId)
              )
            ]
          }
        : pin.character
    )
  }
  return offered
}

/** Whether a Character is no longer the one a decision was sealed against. */
export function sealedCharacterChanged(
  character: SealedCharacter,
  live: Pick<MovementTarget, 'characterFacts' | 'characterCurrentness'>
): boolean {
  const version = live.characterFacts?.active.play.streamVersion
  if (version === undefined || !live.characterCurrentness) return false
  // A higher sealed version is one the decision itself staged, so it says nothing of an edit.
  return version === character.streamVersion
    ? character.currentness !== null &&
        (character.currentness.projectionChecksum !==
          live.characterCurrentness.projectionChecksum ||
          character.currentness.mechanicalContextChecksum !==
            live.characterCurrentness.mechanicalContextChecksum)
    : version > character.streamVersion
}

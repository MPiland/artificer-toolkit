import { v5 as uuidV5 } from 'uuid'
import {
  encounterCommandResultDtoSchema,
  voidRuleOccurrenceInputDtoSchema,
  type EncounterCommandResultDto,
  type ResolveRuleOccurrenceInputDto,
  type VoidRuleOccurrenceInputDto
} from '@artificer-toolkit/schema/api/encounters'
import { resolveEncounterActionInputDtoSchema } from '@artificer-toolkit/schema/api/encounterRuleCommands'
import {
  encounterRunStateSchema,
  type EncounterRunActorState,
  type EncounterRunState
} from '@artificer-toolkit/schema/projections/encounterRunState'
import {
  encounterStoredDecisionSkipSchema,
  encounterStoredRuleOccurrenceSchema,
  encounterStoredRunCommandSchema
} from '@artificer-toolkit/schema/projections/encounterRunPersistence'
import type { DamageSaveSource } from '@artificer-toolkit/schema/shared/ruleExecutionConcentration'
import { type ServerRuleExecutionPendingSnapshotDto } from '@artificer-toolkit/schema/shared/ruleExecutionPendingSnapshots'
import { readEncounterMovementPendingContext } from '@artificer-toolkit/rules-runtime/encounterMovementPendingContext'
import { turnPendingActorId } from '@artificer-toolkit/rules-runtime/encounterTurnPending'
import { checksumCanonicalJson } from '@artificer-toolkit/shared/canonicalJson'
import { rejectDomain } from './domainRejections.js'
import { readEncounterActorTokenBindings } from './actorTokenBindings.js'
import { changedFields, readRunActors, readRunState } from './documents.js'
import { encounterReplayReceipt, replayEncounterCommandResult } from './replayReceipts.js'
import { readEncounterGmProjection } from './nativeProjection.js'
import { classifyNativeEncounterOccurrence } from './occurrenceOwner.js'
import { readPendingRunDecision } from './pendingReads.js'
import { insertRunCommand } from './timelineEntries.js'
import { MOVEMENT_DECISION_SKIPPED_MESSAGE } from '@artificer-toolkit/schema/api/campaignCommunication'
import { readPendingSnapshot, writePendingSnapshot } from './pendingSnapshots.js'
import type { EncounterDocument, EncounterReadContext, EncounterWriteContext } from './store.js'
import type {
  EncounterCharacterWriteTransaction,
  EncounterPersistenceTransaction,
  EncounterWritePorts
} from './ports.js'
import { revertLastEncounterAction } from './actionRevert.js'
import {
  readCommittedReactionDescendants,
  readTrailingReactionDescendants,
  releaseReactionChildParent
} from './reactionChildren.js'

type VoidChatTransaction = EncounterPersistenceTransaction & {
  readonly ports: EncounterPersistenceTransaction['ports'] &
    Pick<EncounterWritePorts, 'postRulesChatMessage'>
}

type Resolution = ResolveRuleOccurrenceInputDto['resolution']
type PendingContext = ServerRuleExecutionPendingSnapshotDto['applicationContext']
type MovementReactionContext = Extract<PendingContext, { kind: 'ENCOUNTER_MOVEMENT_REACTION' }>
/** Only the facts that decide a void, so the decision stays one pure table. */
type RuleOccurrenceVoidFacts =
  | {
      kind: Exclude<
        PendingContext['kind'],
        'ENCOUNTER_MOVEMENT_REACTION' | 'ENCOUNTER_DAMAGE_SAVE_CHECK'
      >
    }
  | { kind: 'ENCOUNTER_DAMAGE_SAVE_CHECK'; source?: DamageSaveSource }
  | {
      kind: 'ENCOUNTER_MOVEMENT_REACTION'
      phase: Pick<MovementReactionContext['phase'], 'kind'> & {
        reactionChildren?: readonly unknown[]
      }
    }

/** What a GM void does to one pending decision (ADR 0034 decision 2). */
type RuleOccurrenceVoid =
  | { kind: 'CANCEL' }
  | { kind: 'DECLINE'; resolution: Resolution }
  | { kind: 'REFUSE'; message: string }

const DAMAGE_SAVE_SUBJECTS: Record<DamageSaveSource, string> = {
  CONCENTRATION: 'A Concentration save',
  EFFECT_REPEAT_SAVE: 'A repeat save',
  MASSIVE_DAMAGE: 'A massive-damage save'
}

const answerRequired = (subject: string): RuleOccurrenceVoid => ({
  kind: 'REFUSE',
  message: `${subject} can't be voided; answer it to continue.`
})

/**
 * Paused action evidence cancels the whole action (nothing it staged is applied). Declinable
 * responses resolve as a decline. Steps that play cannot continue without are refused.
 */
export function classifyRuleOccurrenceVoid(context: RuleOccurrenceVoidFacts): RuleOccurrenceVoid {
  switch (context.kind) {
    case 'ENCOUNTER_ACTION':
    case 'ENCOUNTER_AREA_ACTION':
      return { kind: 'CANCEL' }
    case 'ENCOUNTER_OPTIONAL_COMBAT_CLEAVING':
    case 'ENCOUNTER_REACTION_OFFER':
    case 'ENCOUNTER_TURN_LEGENDARY_ACTION_CHOICE':
      return { kind: 'DECLINE', resolution: { kind: 'DECLINE' } }
    case 'ENCOUNTER_MOVEMENT_PASSAGE_CHOICE':
      return { kind: 'DECLINE', resolution: { kind: 'PASSAGE_DECLINE' } }
    case 'ENCOUNTER_MOVEMENT_REACTION':
      if (context.phase.kind !== 'CHOICE') return answerRequired('Dice during a move')
      // A committed reaction child leaves the move to the room's own resume (D219).
      return context.phase.reactionChildren?.length
        ? answerRequired('A move awaiting its reaction’s resume')
        : { kind: 'DECLINE', resolution: { kind: 'DECLINE' } }
    case 'ENCOUNTER_DAMAGE_SAVE_CHECK':
      return answerRequired(DAMAGE_SAVE_SUBJECTS[context.source ?? 'CONCENTRATION'])
    case 'ENCOUNTER_CONCEALMENT_CHECK':
      return answerRequired('A concealment check')
    case 'ENCOUNTER_ESCAPE_CHECK':
      return answerRequired('An escape check')
    case 'ENCOUNTER_CHECK_ACTION':
      return answerRequired('A check action')
    case 'ENCOUNTER_D20_WINDOW':
      return answerRequired('A held die decision')
    case 'ENCOUNTER_INITIATIVE':
    case 'ENCOUNTER_INITIATIVE_DECLARATION':
      return answerRequired('Initiative')
    case 'ENCOUNTER_TURN_RECHARGE':
      return answerRequired('A Recharge roll')
    case 'ENCOUNTER_TURN_DEATH_SAVE':
      return answerRequired('A death save')
    case 'ENCOUNTER_TURN_ACTIVE_EFFECTS':
      return answerRequired('A turn-effect save')
    case 'ENCOUNTER_TURN_ZONE_EFFECTS':
      return answerRequired('A zone save')
    case 'ENCOUNTER_TURN_LEGENDARY_ACTION_EVIDENCE':
      return answerRequired('A Legendary Action roll')
    case 'ENCOUNTER_SPATIAL_MOVEMENT':
    case 'ENCOUNTER_CONTEST_CHECK':
      return answerRequired('Dice during a move')
    case 'NONE':
      return answerRequired('This decision')
  }
}

function departedCharacterActorIds(actors: readonly EncounterRunActorState[]) {
  return new Set(
    actors.flatMap((actor) => (actor.kind === 'CHARACTER' && actor.frozenState ? [actor.id] : []))
  )
}

/**
 * Whether only a Character who left the Campaign could carry this paused action or move on: the room
 * plans nothing for their frozen actor (D81), so no answer and no decline can settle it. A turn
 * decision is closed at the departure itself (`discardPendingTurnDecision`). Damage saves queued
 * behind a departed Character's are not voided while any of them is another creature's.
 */
async function decisionNeedsDepartedCharacter(
  ctx: EncounterReadContext,
  state: EncounterRunState,
  snapshot: ServerRuleExecutionPendingSnapshotDto
): Promise<boolean> {
  const departed = departedCharacterActorIds(await readRunActors(ctx, state))
  if (departed.size === 0) return false
  const context = snapshot.applicationContext
  const held = context.kind === 'ENCOUNTER_D20_WINDOW' ? context.source.context : context
  const gone = (...actorIds: (string | undefined)[]) =>
    actorIds.some((id) => id !== undefined && departed.has(id))
  const moverGone = async () => {
    const { root } = readEncounterMovementPendingContext(snapshot)
    const bindings = await readEncounterActorTokenBindings(ctx, state)
    return gone(bindings.find(({ tokenId }) => tokenId === root.tokenId)?.actorId)
  }
  switch (held.kind) {
    case 'ENCOUNTER_DAMAGE_SAVE_CHECK':
      return [held.application, ...held.remaining].every((save) => gone(save.targetActorId))
    case 'ENCOUNTER_CONCEALMENT_CHECK':
      return gone(held.actorId)
    case 'ENCOUNTER_ESCAPE_CHECK':
      return gone(held.actorId, held.heldActorId)
    case 'ENCOUNTER_CHECK_ACTION':
      return gone(held.actorId, held.targetActorId)
    case 'ENCOUNTER_CONTEST_CHECK':
      return (
        gone(held.sourceActorId, held.targetActorId) ||
        (held.origin.kind === 'OPTIONAL_COMBAT' &&
          held.origin.movementContinuation !== undefined &&
          held.origin.movementContinuation !== null &&
          (await moverGone()))
      )
    case 'ENCOUNTER_SPATIAL_MOVEMENT':
    case 'ENCOUNTER_MOVEMENT_REACTION':
    case 'ENCOUNTER_MOVEMENT_PASSAGE_CHOICE':
      return moverGone()
    default:
      return false
  }
}

/**
 * What a GM void does to this pending decision now. One that needs a departed Character cancels:
 * nothing it staged is applied, and there is no answer left to wait for.
 */
export async function readRuleOccurrenceVoid(
  ctx: EncounterReadContext,
  run: EncounterDocument<'encounterRuns'>,
  snapshot: ServerRuleExecutionPendingSnapshotDto
): Promise<RuleOccurrenceVoid> {
  return (await decisionNeedsDepartedCharacter(ctx, readRunState(run), snapshot))
    ? { kind: 'CANCEL' }
    : classifyRuleOccurrenceVoid(snapshot.applicationContext)
}

// Deterministic so a retried void finishes the same decline instead of refusing it as settled.
const voidNamespace = 'b6f0d5e2-7d1c-4b5e-9a43-2f1d0c8e6a71'
export function voidDeclineCommandId(voidCommandId: string) {
  return uuidV5(`${voidCommandId}:decline`, voidNamespace)
}

/** The GM answer a declining void settles through, the same path a GM decline takes. */
function voidDeclineCommand(
  input: VoidRuleOccurrenceInputDto,
  occurrence: Pick<EncounterDocument<'encounterRuleOccurrences'>, 'id' | 'version'>,
  resolution: Resolution
): ResolveRuleOccurrenceInputDto {
  return {
    type: 'RESOLVE_RULE_OCCURRENCE',
    encounterId: input.encounterId.toLowerCase(),
    commandId: voidDeclineCommandId(input.commandId.toLowerCase()),
    expectedVersion: input.expectedVersion,
    correlationId: null,
    occurrenceId: occurrence.id,
    expectedOccurrenceVersion: occurrence.version,
    resolution
  }
}

type VoidScope = {
  input: VoidRuleOccurrenceInputDto
  userId: string
  run: EncounterDocument<'encounterRuns'>
  campaign: EncounterDocument<'campaigns'>
  membership: EncounterDocument<'campaignMemberships'>
  occurrence: EncounterDocument<'encounterRuleOccurrences'>
  fingerprint: string
}

type VoidAdmission =
  | { kind: 'REPLAY'; result: EncounterCommandResultDto }
  | ({ kind: 'READY' } & VoidScope)

/** GM-only; the stored VOID receipt replays before any currentness check. */
async function admitVoid(
  ctx: EncounterPersistenceTransaction,
  args: unknown
): Promise<VoidAdmission> {
  const { userId } = await ctx.ports.requireIdentity()
  const parsed = voidRuleOccurrenceInputDtoSchema.parse(args)
  const input = {
    ...parsed,
    encounterId: parsed.encounterId.toLowerCase(),
    commandId: parsed.commandId.toLowerCase(),
    occurrenceId: parsed.occurrenceId.toLowerCase()
  }
  const run = await ctx.db
    .query('encounterRuns')
    .withIndex('by_publicId', (q) => q.eq('id', input.encounterId))
    .unique()
  if (!run) throw new Error('Encounter is unavailable.')
  const { campaign, membership } = await ctx.ports.requireCampaignAuthority(run.campaignId, userId)
  if (membership.role !== 'OWNER') rejectDomain('GM_ONLY')
  if (campaign.status !== 'ACTIVE') rejectDomain('CAMPAIGN_NOT_ACTIVE')
  const fingerprint = checksumCanonicalJson(input)
  const prior = await ctx.db
    .query('encounterRunCommands')
    .withIndex('by_campaignId_commandId', (q) =>
      q.eq('campaignId', campaign.id).eq('commandId', input.commandId)
    )
    .unique()
  if (prior) {
    if (
      prior.commandType !== 'VOID_RULE_OCCURRENCE' ||
      prior.encounterId !== run.id ||
      prior.commandFingerprint !== fingerprint
    )
      rejectDomain('COMMAND_ID_REUSED')
    return {
      kind: 'REPLAY',
      result: await replayEncounterCommandResult(ctx, readRunState(run), prior)
    }
  }
  const occurrence = await ctx.db
    .query('encounterRuleOccurrences')
    .withIndex('by_publicId', (q) => q.eq('id', input.occurrenceId))
    .unique()
  if (!occurrence || occurrence.campaignId !== campaign.id || occurrence.encounterId !== run.id)
    throw new Error('Rule occurrence is unavailable.')
  return { kind: 'READY', input, userId, run, campaign, membership, occurrence, fingerprint }
}

/** Publishes the "Voided by the GM" timeline entry; the Run version advances with it. */
async function recordVoid(
  ctx: EncounterPersistenceTransaction,
  scope: VoidScope,
  status: 'COMPLETE' | 'VOIDED'
) {
  const { run, occurrence } = scope
  const state = nextRunState(run)
  const result = encounterCommandResultDtoSchema.parse({
    projection: await readEncounterGmProjection(ctx, state),
    roll: null,
    occurrence: {
      occurrenceId: occurrence.id,
      occurrenceVersion: occurrence.version,
      status,
      pending: null
    }
  })
  await writeVoidCommand(ctx, scope, state, result)
  return result
}

function nextRunState(run: EncounterDocument<'encounterRuns'>): EncounterRunState {
  return encounterRunStateSchema.parse({
    ...readRunState(run),
    version: run.version + 1,
    updatedAt: new Date().toISOString()
  })
}

async function writeVoidCommand(
  ctx: EncounterWriteContext,
  scope: Pick<VoidScope, 'input' | 'userId' | 'run' | 'fingerprint'>,
  state: EncounterRunState,
  result: Pick<EncounterCommandResultDto, 'roll' | 'occurrence'>
) {
  const { input, run } = scope
  await ctx.db.patch(run._id, {
    version: state.version,
    updatedAt: state.updatedAt,
    stateJson: JSON.stringify(state),
    stateChecksum: checksumCanonicalJson(state)
  })
  await insertRunCommand(
    ctx,
    encounterStoredRunCommandSchema.parse({
      id: crypto.randomUUID(),
      campaignId: run.campaignId,
      encounterId: run.id,
      commandId: input.commandId,
      commandType: input.type,
      ruleOccurrenceId: input.occurrenceId,
      commandFingerprint: scope.fingerprint,
      actorUserId: scope.userId,
      version: state.version,
      commandJson: JSON.stringify(input),
      ...encounterReplayReceipt(result),
      createdAt: state.updatedAt
    })
  )
}

/** Closes a pending decision as VOIDED; nothing it staged is applied. */
async function closeVoidedOccurrence(
  ctx: EncounterWriteContext,
  occurrence: EncounterDocument<'encounterRuleOccurrences'>
) {
  const updatedAt = new Date().toISOString()
  const { _id, _creationTime, ...stored } = occurrence
  const voided = encounterStoredRuleOccurrenceSchema.parse({
    ...stored,
    state: 'VOIDED',
    version: occurrence.version + 1,
    pendingSnapshotChecksum: await writePendingSnapshot(ctx, occurrence, null),
    completedAt: updatedAt,
    updatedAt
  })
  await ctx.db.patch(_id, changedFields(occurrence, voided))
  return { ...occurrence, ...voided }
}

/** The turn decision an open Run waits on; null while it waits on none or on another kind. */
async function readPendingTurnDecision(ctx: EncounterReadContext, encounterId: string) {
  const [occurrence] = await ctx.db
    .query('encounterRuleOccurrences')
    .withIndex('by_encounterId_state', (q) =>
      q.eq('encounterId', encounterId).eq('state', 'PENDING')
    )
    .take(1)
  const snapshot = occurrence ? await readPendingSnapshot(ctx, occurrence) : null
  if (!occurrence || !snapshot) return null
  const owner = classifyNativeEncounterOccurrence({
    occurrence,
    context: snapshot.applicationContext,
    rootCommandType: null,
    completedContest: false
  })
  return owner === 'TURN' ? { occurrence, snapshot } : null
}

/**
 * Whether the Run's pending turn decision needs a Character who left the Campaign: it rolls in the
 * round being ordered, takes the turn being started, or answers the decision. A turn prepared after
 * the departure never does, so discarding on this repeats for no new decision.
 */
export async function turnDecisionNeedsDepartedCharacter(
  ctx: EncounterReadContext,
  encounterId: string,
  actors: readonly EncounterRunActorState[]
): Promise<boolean> {
  const departed = departedCharacterActorIds(actors)
  if (departed.size === 0) return false
  const decision = await readPendingTurnDecision(ctx, encounterId)
  if (!decision) return false
  const context = decision.snapshot.applicationContext
  switch (context.kind) {
    case 'ENCOUNTER_INITIATIVE':
    case 'ENCOUNTER_INITIATIVE_DECLARATION':
      return context.root.initiativeBeforePin.actorIds.some((id) => departed.has(id))
    case 'ENCOUNTER_TURN_RECHARGE':
    case 'ENCOUNTER_TURN_DEATH_SAVE':
    case 'ENCOUNTER_TURN_ACTIVE_EFFECTS':
    case 'ENCOUNTER_TURN_ZONE_EFFECTS':
    case 'ENCOUNTER_TURN_LEGENDARY_ACTION_CHOICE':
    case 'ENCOUNTER_TURN_LEGENDARY_ACTION_EVIDENCE':
      return [
        ...(context.root.stagedInitiative?.beforePin.actorIds ?? []),
        context.root.proposedTerminalTransition.currentActorId,
        turnPendingActorId(decision.snapshot)
      ].some((id) => id !== null && departed.has(id))
    default:
      return false
  }
}

/**
 * Closes the Run's pending turn decision because a Character it was prepared with left the Campaign
 * (D74), recorded as the GM's void. A paused turn persists nothing before it completes, so the GM
 * starts or ends the turn again without that Character. Returns whether there was one.
 */
export async function discardPendingTurnDecision(
  ctx: EncounterWriteContext,
  encounterId: string,
  gmUserId: string
): Promise<boolean> {
  const decision = await readPendingTurnDecision(ctx, encounterId)
  if (!decision) return false
  const run = await ctx.db
    .query('encounterRuns')
    .withIndex('by_publicId', (q) => q.eq('id', encounterId))
    .unique()
  if (!run) throw new Error('Encounter is unavailable.')
  const { occurrence } = decision
  const input: VoidRuleOccurrenceInputDto = {
    type: 'VOID_RULE_OCCURRENCE',
    encounterId,
    commandId: uuidV5(`${occurrence.id}:departed`, voidNamespace),
    expectedVersion: run.version,
    occurrenceId: occurrence.id,
    expectedOccurrenceVersion: occurrence.version
  }
  const voided = await closeVoidedOccurrence(ctx, occurrence)
  await writeVoidCommand(
    ctx,
    { input, userId: gmUserId, run, fingerprint: checksumCanonicalJson(input) },
    nextRunState(run),
    {
      roll: null,
      occurrence: {
        occurrenceId: voided.id,
        occurrenceVersion: voided.version,
        status: 'VOIDED',
        pending: null
      }
    }
  )
  return true
}

async function hasDeclineReceipt(
  ctx: EncounterPersistenceTransaction,
  campaignId: string,
  voidCommandId: string
) {
  const commandId = voidDeclineCommandId(voidCommandId)
  const [runCommand, ruleReceipt] = await Promise.all([
    ctx.db
      .query('encounterRunCommands')
      .withIndex('by_campaignId_commandId', (q) =>
        q.eq('campaignId', campaignId).eq('commandId', commandId)
      )
      .unique(),
    ctx.db
      .query('encounterRuleReceipts')
      .withIndex('by_campaignId_commandId', (q) =>
        q.eq('campaignId', campaignId).eq('commandId', commandId)
      )
      .unique()
  ])
  return runCommand !== null || ruleReceipt !== null
}

type RuleOccurrenceVoidPlan =
  | { kind: 'COMPLETE'; result: EncounterCommandResultDto }
  | { kind: 'DECLINE'; command: ResolveRuleOccurrenceInputDto }
  | { kind: 'RECORD' }
  | { kind: 'CANCEL'; admission: VoidScope }

/** Decides a void without writing: its replay, a pending decline, a record, or a cancel. */
async function planRuleOccurrenceVoid(
  ctx: EncounterPersistenceTransaction,
  args: unknown,
  stale = false
): Promise<RuleOccurrenceVoidPlan> {
  const admission = await admitVoid(ctx, args)
  if (admission.kind === 'REPLAY') return { kind: 'COMPLETE', result: admission.result }
  const { input, run, occurrence } = admission
  if (occurrence.state !== 'PENDING') {
    if (await hasDeclineReceipt(ctx, admission.campaign.id, input.commandId))
      return { kind: 'RECORD' }
    rejectDomain('DECISION_NOT_PENDING')
  }
  if (
    run.version !== input.expectedVersion ||
    occurrence.version !== input.expectedOccurrenceVersion
  )
    rejectDomain('VERSION_STALE')
  const snapshot = await readPendingSnapshot(ctx, occurrence)
  if (!snapshot) throw new Error('Stored Encounter occurrence state is invalid.')
  const outcome: RuleOccurrenceVoid = stale
    ? { kind: 'CANCEL' }
    : await readRuleOccurrenceVoid(ctx, run, snapshot)
  if (outcome.kind === 'REFUSE') rejectDomain('DECISION_REQUIRES_ANSWER', outcome.message)
  if (outcome.kind === 'DECLINE')
    return { kind: 'DECLINE', command: voidDeclineCommand(input, occurrence, outcome.resolution) }
  return { kind: 'CANCEL', admission }
}

/** The decline a room movement commit settles for a GM void (D26); anything else is refused. */
export async function readRuleOccurrenceVoidDecline(
  ctx: EncounterPersistenceTransaction,
  args: unknown
): Promise<ResolveRuleOccurrenceInputDto> {
  const plan = await planRuleOccurrenceVoid(ctx, args)
  if (plan.kind !== 'DECLINE') throw new Error('The void does not decline a pending decision.')
  return plan.command
}

/**
 * Settles a cancel atomically, or returns the decline the orchestrator runs through the same path
 * a GM answer takes. A void whose decline already committed only records its timeline entry. A
 * `stale` decision, sealed against a Character that has changed since, fits no answer and no decline,
 * so it cancels whatever its kind: what it staged was never written.
 */
export async function prepareRuleOccurrenceVoid(
  ctx: EncounterCharacterWriteTransaction,
  args: unknown,
  stale = false
): Promise<Exclude<RuleOccurrenceVoidPlan, { kind: 'CANCEL' }>> {
  const plan = await planRuleOccurrenceVoid(ctx, args, stale)
  if (plan.kind !== 'CANCEL') return plan
  const { admission } = plan
  const { occurrence, run, input } = admission
  // A paused action stages nothing on the Run itself. The reactions chosen against it committed as
  // their own actions (D219), with the reactions chosen against those, so they are the one thing its
  // cancel takes back. An area's or a chosen list's open saves record none: the reactions chosen
  // while its cast was held are read from the Run's commands.
  const context = (await readPendingSnapshot(ctx, occurrence))?.applicationContext
  const reactionChildren =
    context?.kind === 'ENCOUNTER_ACTION'
      ? (context.reactionChildren ?? [])
      : context?.kind === 'ENCOUNTER_AREA_ACTION'
        ? (
            await readCommittedReactionDescendants(ctx, {
              encounterId: run.id,
              rootCommandId: occurrence.rootCommandId,
              afterVersion: resolveEncounterActionInputDtoSchema.parse(
                JSON.parse(context.commandJson)
              ).expectedVersion,
              beforeVersion: run.version + 1
            })
          ).filter(({ parentCommandId }) => parentCommandId === occurrence.rootCommandId)
        : []
  if (reactionChildren.length > 0) {
    const trailing = await readTrailingReactionDescendants(ctx, {
      encounterId: run.id,
      rootCommandId: occurrence.rootCommandId
    })
    if (!reactionChildren.every(({ commandId }) => trailing.has(commandId)))
      rejectDomain(
        'REVERT_UNAVAILABLE',
        'The Encounter changed after a reaction to this action; answer it, then adjust manually.'
      )
  }
  const voided = await closeVoidedOccurrence(ctx, occurrence)
  // With the action closed its reactions are the Run's last actions, and they go back as one undo
  // in this transaction, so a void that can't restore them is refused whole.
  if (reactionChildren.length > 0)
    await revertLastEncounterAction(
      ctx,
      {
        type: 'REVERT_LAST_ACTION',
        encounterId: run.id,
        commandId: uuidV5(`${input.commandId}:reactions`, voidNamespace),
        expectedVersion: run.version
      },
      admission.userId,
      occurrence.id
    )
  const current = await ctx.db
    .query('encounterRuns')
    .withIndex('by_publicId', (q) => q.eq('id', run.id))
    .unique()
  if (!current) throw new Error('Encounter is unavailable.')
  // A paused reaction child spent nothing yet, so its cancel only reopens the offer it answered: the
  // action it was chosen against leaves its suspension on the Run version this void produces (D219).
  // One chosen from a committed attack's offer held nothing, and its offer stays settled.
  const child =
    context?.kind === 'ENCOUNTER_ACTION' && !context.contest
      ? resolveEncounterActionInputDtoSchema.parse(JSON.parse(context.commandJson))
      : undefined
  if (child?.systemTrigger?.trigger === 'REACTION')
    await releaseReactionChildParent(ctx, {
      campaignId: run.campaignId,
      encounterId: run.id,
      parentCommandId: child.systemTrigger.parentCommandId.toLowerCase(),
      childCommandId: occurrence.rootCommandId,
      reactorActorId: child.actorId.toLowerCase(),
      actorUserId: admission.userId,
      version: current.version + 1
    })
  return {
    kind: 'COMPLETE',
    result: await recordVoid(ctx, { ...admission, run: current, occurrence: voided }, 'VOIDED')
  }
}

/**
 * Records a void after its decline committed. A turn or move that pauses again stays fenced to the
 * current Run version, so it returns the next decision instead of a separate timeline entry.
 */
export async function recordRuleOccurrenceVoid(
  ctx: EncounterPersistenceTransaction,
  args: unknown
): Promise<EncounterCommandResultDto> {
  const admission = await admitVoid(ctx, args)
  if (admission.kind === 'REPLAY') return admission.result
  const { input, run, campaign, membership, occurrence } = admission
  if (occurrence.state === 'PENDING' && occurrence.version === input.expectedOccurrenceVersion)
    throw new Error('The voided decision did not settle.')
  const pending = await readPendingRunDecision(ctx, run, campaign, membership)
  if (pending)
    return encounterCommandResultDtoSchema.parse({
      projection: await readEncounterGmProjection(ctx, readRunState(run)),
      roll: null,
      occurrence: {
        occurrenceId: pending.occurrenceId,
        occurrenceVersion: pending.occurrenceVersion,
        status: 'PENDING',
        pending
      }
    })
  return recordVoid(ctx, admission, occurrence.state === 'VOIDED' ? 'VOIDED' : 'COMPLETE')
}

/**
 * Tells the table in chat that the GM skipped a movement decision (D26) and records the skip, so the
 * decision's player sees it in their drawer too (D39). The skipped occurrence and version key both
 * writes, so a replay or retry adds nothing; like other rules entries it spends no chat rate limit.
 */
export async function postMovementDecisionSkipped(
  ctx: VoidChatTransaction,
  input: { campaignId: string; gmUserId: string; voidCommand: VoidRuleOccurrenceInputDto }
) {
  const authority = await ctx.ports.requireCampaignAuthority(input.campaignId, input.gmUserId)
  const skip = encounterStoredDecisionSkipSchema.parse({
    encounterId: input.voidCommand.encounterId.toLowerCase(),
    occurrenceId: input.voidCommand.occurrenceId.toLowerCase(),
    occurrenceVersion: input.voidCommand.expectedOccurrenceVersion,
    voidCommandId: input.voidCommand.commandId.toLowerCase()
  })
  const prior = await ctx.db
    .query('encounterDecisionSkips')
    .withIndex('by_encounterId_occurrenceId_occurrenceVersion', (q) =>
      q
        .eq('encounterId', skip.encounterId)
        .eq('occurrenceId', skip.occurrenceId)
        .eq('occurrenceVersion', skip.occurrenceVersion)
    )
    .unique()
  if (prior) return
  await ctx.db.insert('encounterDecisionSkips', skip)
  await ctx.ports.postRulesChatMessage(authority, {
    authorUserId: input.gmUserId,
    clientNonce: skip.voidCommandId,
    body: MOVEMENT_DECISION_SKIPPED_MESSAGE
  })
}

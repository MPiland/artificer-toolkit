import {
  liveSessionWebSocketServerMessageDtoSchema,
  type LiveSessionWebSocketClientMessageDto,
  type LiveSessionWebSocketServerMessageDto
} from '@artificer-toolkit/schema/api/liveSessions'
import {
  sceneCommandResultDtoSchema,
  type CampaignSceneStateDto
} from '@artificer-toolkit/schema/api/vttScenes'
import { withCharacterControllers } from '@artificer-toolkit/shared/campaign/characterControl'
import { checksumCanonicalJson, equalCanonicalJson } from '@artificer-toolkit/shared/canonicalJson'
import { applySceneDelta } from '@artificer-toolkit/shared/vtt'
import type {
  EncounterCommandResultDto,
  ResolveRuleOccurrenceInputDto,
  VoidRuleOccurrenceInputDto
} from '@artificer-toolkit/schema/api/encounters'
import { createNativeLiveSessionState } from './nativeLiveSessionState.js'
import { LiveSessionRouteError } from './liveSessionRoutes.js'
import {
  RoomAdmissionExpiredError,
  sceneNotPresentedRejection
} from './nativeRoomEncounterCommand.js'
import type { StagedSceneCommand, StagedSceneContext } from './roomSceneGeometryPlan.js'
import type { RoomCommandHost } from './roomCommandHost.js'
import { executeRoomSceneGeometry } from './roomSceneGeometryCommand.js'
import {
  accountBucket,
  attachment,
  send,
  type Admission,
  type RoomCommandIssuer,
  type SocketAttachment,
  type TransientCache
} from './roomSocket.js'
import { readRoomSceneHeader } from './roomSceneRead.js'
import { composeRoomSceneVision } from './roomSceneVision.js'
import {
  publishRoomSceneExploration,
  readRoomSceneFogReceipt,
  RoomSceneCommandRefusal,
  type RoomSceneEditWork
} from './roomSceneEdits.js'
import { RoomRateLimitedError } from './roomRateLimits.js'
import { readRoomEncounterPlayAuthorization } from './roomEncounterCommands.js'
import { admitsRoomIssuer, admitsRoomMember } from './roomAuthorization.js'

/** The room steps and stores a Scene commit uses; each is lent by `RoomCommandHost`. */
export type RoomSceneCommitHost = Pick<
  RoomCommandHost,
  | 'store'
  | 'inputs'
  | 'journal'
  | 'buckets'
  | 'authorization'
  | 'fogUploads'
  | 'cache'
  | 'setCache'
  | 'aggregateNeedsReload'
  | 'flushOutbox'
  | 'loadRoomAggregate'
  | 'authorizationBoundary'
  | 'prepareWithRetry'
  | 'liveAdmission'
  | 'sceneTokens'
  | 'liveRulesRuntime'
  | 'sceneCommittedFor'
  | 'broadcastSceneCommitted'
  | 'broadcastStateSync'
  | 'scheduleAlarm'
  | 'rejectCommand'
  | 'projectedScene'
>

/**
 * A movement decision's answer or GM void commits through the room with its presented Scene
 * (D27); a decision off the presented Scene is refused (D42).
 */
export async function commitMovementDecision(
  host: RoomSceneCommitHost,
  issuer: RoomCommandIssuer,
  command: ResolveRuleOccurrenceInputDto | VoidRuleOccurrenceInputDto,
  fingerprint: string
): Promise<EncounterCommandResultDto> {
  const presented = host.cache()
  if (presented && presented.encounterId !== command.encounterId.toLowerCase())
    throw sceneNotPresentedRejection()
  const { encounter } = await commitRoomGeometry(host, issuer, command, fingerprint)
  if (!encounter) throw new Error('A movement decision commit returned no Encounter result.')
  return encounter
}

/**
 * Stages one step of a GM fog patch (D79). Staging is not Scene state, so it neither journals nor
 * charges; the SCENE bucket must admit each step, and `PUBLISH_SCENE_FOG_PATCH` charges and
 * commits. A begin whose command already published reports that publication.
 */
export async function stageSceneFog(
  host: RoomSceneCommitHost,
  socket: WebSocket,
  admission: Admission,
  message: Extract<
    LiveSessionWebSocketClientMessageDto,
    { type: 'SCENE_FOG_BEGIN' | 'SCENE_FOG_APPEND' }
  >
): Promise<void> {
  if (host.liveAdmission(socket)?.generation !== admission.generation) return
  const value = attachment(socket)
  const current = host.journal.readCurrent()
  const commandId = message.type === 'SCENE_FOG_BEGIN' ? message.input.commandId : message.commandId
  if (
    !value ||
    !current ||
    current.authorityEpoch !== value.authorityEpoch ||
    current.status !== 'ACTIVE'
  ) {
    host.rejectCommand(socket, commandId, 'AUTHORITY_CHANGED', 'Live Session authority changed.')
    return
  }
  if (admission.role !== 'OWNER') {
    host.rejectCommand(socket, commandId, 'FORBIDDEN', 'Only the GM can change this Scene.')
    return
  }
  if (!host.buckets.admits(accountBucket('SCENE', value, admission))) {
    host.rejectCommand(socket, commandId, 'RATE_LIMITED', new RoomRateLimitedError().message)
    return
  }
  const uploader = { epoch: value.authorityEpoch, userId: admission.userId }
  try {
    if (message.type === 'SCENE_FOG_APPEND') {
      send(socket, {
        type: 'SCENE_FOG_PROGRESS',
        progress: host.fogUploads.append(uploader, commandId, message.input)
      })
      return
    }
    const { input } = message
    const scene = host.cache()?.scene ?? null
    const projected = host.projectedScene(admission, value.authorityEpoch)
    if (!scene || scene.id !== input.sceneId || input.expectedSceneVersion > scene.version) {
      host.rejectCommand(
        socket,
        commandId,
        'STALE_STATE',
        'Scene changed; the current state has been restored.',
        current.sequence,
        projected ? { scope: 'SCENE', state: projected } : undefined
      )
      return
    }
    if (scene.fogMode === 'OFF')
      throw new RoomSceneCommandRefusal('INVALID_COMMAND', 'Fog of war is off for this Scene.')
    const published = await host.store.transact(async (transaction) =>
      readRoomSceneFogReceipt(transaction, input.sceneId, commandId)
    )
    if (published && published.inputChecksum !== checksumCanonicalJson(input))
      throw new RoomSceneCommandRefusal(
        'INVALID_COMMAND',
        'Command ID was already used with different input.'
      )
    send(socket, {
      type: 'SCENE_FOG_PROGRESS',
      progress: published
        ? {
            saveId: published.result.patch.saveId,
            sceneId: published.sceneId,
            commandId: published.commandId,
            status: 'PUBLISHED',
            receivedChunks: published.input.chunkManifest.length,
            totalChunks: published.input.chunkManifest.length
          }
        : host.fogUploads.begin(uploader, input)
    })
    await host.scheduleAlarm()
  } catch (error) {
    if (!(error instanceof RoomSceneCommandRefusal)) throw error
    host.rejectCommand(socket, commandId, error.code, error.message)
  }
}

/**
 * An undo, inline edit or fog publication: its Scene rows, recomposed vision, replay evidence and
 * acknowledgement commit in one SQLite transaction (D79).
 */
export async function commitRoomSceneEdit(
  host: RoomSceneCommitHost,
  socket: WebSocket,
  admission: Admission,
  value: SocketAttachment,
  command: { sceneId: string; commandId: string },
  fingerprint: string,
  edit: RoomSceneEditWork,
  /** Runs inside the durable commit, with the journal receipt. */
  onDurable?: () => void
): Promise<void> {
  if (host.aggregateNeedsReload()) await host.flushOutbox('RELOAD')
  await host.loadRoomAggregate(command.sceneId)
  const cache = host.cache()
  const current = host.journal.readCurrent()
  if (
    !cache?.scene ||
    !cache.uncomposedScene ||
    !cache.presentation ||
    !current ||
    current.authorityEpoch !== value.authorityEpoch
  )
    throw new LiveSessionRouteError(409)
  const before = cache.scene
  const authorization = await host.authorizationBoundary(value)
  if (!admitsRoomMember(authorization, admission)) throw new RoomAdmissionExpiredError()
  host.store.assertAuthorityHead({
    epoch: current.authorityEpoch,
    sequence: current.sequence,
    checksum: current.stateChecksum
  })
  let receipt: LiveSessionWebSocketServerMessageDto | null = null
  let nextStateJson: string | null = null
  const sequence = current.sequence + 1
  const { result: committed } = await host.prepareWithRetry(authorization, (prepared) =>
    host.store.transact(
      async (transaction) => {
        const edited = await edit({
          transaction,
          authorization: prepared,
          scene: cache.uncomposedScene!,
          presentation: cache.presentation!
        })
        const composed = await composeRoomSceneVision({
          store: host.store,
          transaction,
          inputs: host.inputs,
          authorization: prepared,
          campaignId: value.campaignId,
          epoch: value.authorityEpoch,
          scene: edited.scene
        })
        const explored =
          edited.explores && edited.result.delta
            ? publishRoomSceneExploration({
                transaction,
                scene: withCharacterControllers(composed.scene, prepared.campaign.assignments),
                light: composed.light,
                delta: edited.result.delta,
                actorUserId: admission.userId
              })
            : []
        // The exploration belongs to the version the edit just committed.
        const withExploredFog = (scene: CampaignSceneStateDto) =>
          applySceneDelta(
            { ...scene, version: scene.version - 1 },
            { kind: 'BATCH', deltas: explored },
            scene.version
          )
        const composition = { ...composed, scene: withExploredFog(composed.scene) }
        nextStateJson = createNativeLiveSessionState(composition.scene).stateJson
        receipt = liveSessionWebSocketServerMessageDtoSchema.parse(
          host.sceneCommittedFor({
            admission,
            epoch: value.authorityEpoch,
            committed: { commandId: command.commandId, sequence },
            before,
            after: composition.scene,
            light: composition.light,
            result: edited.result,
            occurrence: null
          })
        )
        return {
          ...edited,
          composition,
          fogChanged: edited.fogChanged || explored.length > 0,
          header: explored.length
            ? readRoomSceneHeader(transaction, edited.scene.id)
            : edited.header,
          receipt,
          scene: withExploredFog(edited.scene)
        }
      },
      (entry) => {
        const latest = host.authorization.current(value.authorityEpoch)
        if (
          !latest ||
          host.liveAdmission(socket)?.generation !== admission.generation ||
          !admitsRoomMember(latest, admission) ||
          checksumCanonicalJson(latest.revisions) !== checksumCanonicalJson(prepared.revisions) ||
          host.cache()?.scene?.id !== before.id ||
          host.cache()?.scene?.version !== before.version ||
          host.cache()?.presentation?.expectedPresentationVersion !==
            cache.presentation!.expectedPresentationVersion
        )
          throw new RoomAdmissionExpiredError()
        if (!receipt || !nextStateJson || entry.sequence !== sequence)
          throw new Error('Room Scene edit sequence does not match its authority.')
        host.buckets.charge(accountBucket('SCENE', value, admission))
        onDurable?.()
        const result = host.journal.commitInTransaction({
          actorId: admission.userId,
          authorityEpoch: value.authorityEpoch,
          commandId: command.commandId,
          fingerprint,
          expectedSequence: current.sequence,
          expectedStateChecksum: current.stateChecksum,
          nextStateChecksum: entry.chainChecksum,
          nextStateJson,
          receiptJson: JSON.stringify(receipt)
        })
        if (result.kind !== 'COMMITTED')
          throw new Error('Room Scene edit unexpectedly replayed inside its transaction.')
      }
    )
  )
  host.setCache({
    ...cache,
    ...committed.composition,
    uncomposedScene: committed.scene,
    sceneHeader: committed.header
  })
  host.broadcastSceneCommitted(
    { commandId: command.commandId, sequence },
    before,
    committed.composition.scene,
    committed.composition.light,
    committed.result,
    { socket, message: committed.receipt }
  )
  if (committed.fogChanged || sceneSightChanged(cache, committed.composition))
    host.broadcastStateSync()
  await host.scheduleAlarm()
}

/** Geometry, fog, rules, replay evidence and acknowledgement commit in one SQLite transaction. */
export async function commitRoomGeometry(
  host: RoomSceneCommitHost,
  issuer: RoomCommandIssuer,
  command: StagedSceneCommand,
  fingerprint: string
) {
  const { admission, value } = issuer
  if (host.aggregateNeedsReload()) await host.flushOutbox('RELOAD')
  await host.loadRoomAggregate(host.cache()?.scene?.id ?? null)
  const context = stagedSceneContext(host)
  if (!context) throw new LiveSessionRouteError(409)
  const before = context.scene
  const cache = host.cache()!
  if (!cache.uncomposedScene) throw new Error('Native Scene persistence inputs are unavailable.')
  const current = host.journal.readCurrent()
  if (
    !current ||
    current.authorityEpoch !== value.authorityEpoch ||
    host.cache()?.scene?.id !== before.id ||
    host.cache()?.scene?.version !== before.version
  )
    throw new LiveSessionRouteError(409)
  const authorization = await host.authorizationBoundary(value)
  if (!admitsRoomIssuer(host, authorization, issuer)) throw new RoomAdmissionExpiredError()
  host.store.assertAuthorityHead({
    epoch: current.authorityEpoch,
    sequence: current.sequence,
    checksum: current.stateChecksum
  })
  const sequence = current.sequence + 1
  // A movement decision stores both messages its sender is sent: the Scene receipt, then the Encounter result.
  let receipt:
    | LiveSessionWebSocketServerMessageDto
    | [LiveSessionWebSocketServerMessageDto, LiveSessionWebSocketServerMessageDto]
    | null = null
  let nextStateJson: string | null = null
  const { result: committed } = await host.prepareWithRetry(authorization, (prepared, random) =>
    host.store.transact(
      async (transaction) => {
        const result = await executeRoomSceneGeometry({
          store: host.store,
          transaction,
          inputs: host.inputs,
          authorization: prepared,
          campaignId: value.campaignId,
          epoch: value.authorityEpoch,
          userId: admission.userId,
          command,
          context,
          sceneTokens: host.sceneTokens(value.authorityEpoch),
          runtime: host.liveRulesRuntime(),
          random
        })
        // The fog patches are written by their owners; the acknowledged DTO carries none.
        const scene = sceneCommandResultDtoSchema.parse({
          commandId: result.scene.commandId,
          delta: result.scene.delta,
          occurrence: result.scene.occurrence,
          replayed: result.scene.replayed,
          sceneId: result.scene.sceneId,
          version: result.scene.version
        })
        const raw = result.scene.delta
          ? applySceneDelta(cache.uncomposedScene!, result.scene.delta, result.nextScene.version)
          : cache.uncomposedScene!
        const uncomposedScene = {
          ...raw,
          version: result.nextScene.version,
          fogLayers: result.nextScene.fogLayers
        }
        const composition = await composeRoomSceneVision({
          store: host.store,
          transaction,
          inputs: host.inputs,
          authorization: prepared,
          campaignId: value.campaignId,
          epoch: value.authorityEpoch,
          scene: uncomposedScene
        })
        nextStateJson = createNativeLiveSessionState(composition.scene).stateJson
        const sent = liveSessionWebSocketServerMessageDtoSchema.parse(
          host.sceneCommittedFor({
            admission,
            epoch: value.authorityEpoch,
            committed: { commandId: command.commandId, sequence },
            before,
            after: composition.scene,
            light: composition.light,
            result: scene,
            occurrence: scene.occurrence
          })
        )
        // Only a movement decision commits an Encounter result; a Scene command's retry replays one message.
        if (
          (command.type === 'RESOLVE_RULE_OCCURRENCE' ||
            command.type === 'VOID_RULE_OCCURRENCE') !==
          (result.encounter !== null)
        )
          throw new Error('Only a movement decision commits an Encounter result.')
        receipt = result.encounter
          ? [
              sent,
              liveSessionWebSocketServerMessageDtoSchema.parse({
                commandId: command.commandId,
                delta: { scope: 'ENCOUNTER', result: result.encounter },
                sequence,
                type: 'COMMAND_COMMITTED'
              })
            ]
          : sent
        return {
          ...result,
          scene,
          sent,
          composition,
          uncomposedScene,
          header: readRoomSceneHeader(transaction, before.id),
          play: await readRoomEncounterPlayAuthorization(
            { db: host.store.store },
            value.campaignId,
            prepared.play,
            before.id
          )
        }
      },
      (entry) => {
        const latest = host.authorization.current(value.authorityEpoch)
        if (
          !latest ||
          checksumCanonicalJson(latest.revisions) !== checksumCanonicalJson(prepared.revisions) ||
          !admitsRoomIssuer(host, latest, issuer) ||
          host.cache()?.scene?.id !== before.id ||
          host.cache()?.scene?.version !== before.version ||
          host.cache()?.presentation?.expectedPresentationVersion !==
            context.presentation.expectedPresentationVersion
        )
          throw new RoomAdmissionExpiredError()
        if (!receipt || !nextStateJson || entry.sequence !== sequence)
          throw new Error('Room command sequence does not match its authority.')
        if (issuer.socket !== null)
          host.buckets.charge(accountBucket('SCENE', issuer.value, issuer.admission))
        const result = host.journal.commitInTransaction({
          // The room's own command is journaled under its authority, as its sweeps are.
          actorId: issuer.socket === null ? value.authorityEpoch : admission.userId,
          authorityEpoch: value.authorityEpoch,
          commandId: command.commandId,
          fingerprint,
          expectedSequence: current.sequence,
          expectedStateChecksum: current.stateChecksum,
          nextStateChecksum: entry.chainChecksum,
          nextStateJson,
          receiptJson: JSON.stringify(receipt)
        })
        if (result.kind !== 'COMMITTED')
          throw new Error('Room command unexpectedly replayed inside its write-set transaction.')
      }
    )
  )
  if (committed.play) host.authorization.applyPlay(value.authorityEpoch, committed.play)
  host.setCache({
    ...cache,
    ...committed.composition,
    uncomposedScene: committed.uncomposedScene,
    sceneHeader: committed.header
  })
  host.broadcastSceneCommitted(
    { commandId: command.commandId, sequence },
    before,
    committed.composition.scene,
    committed.composition.light,
    committed.scene,
    issuer.socket && { socket: issuer.socket, message: committed.sent }
  )
  if (committed.fogChanged || sceneSightChanged(cache, committed.composition))
    host.broadcastStateSync()
  await host.scheduleAlarm()
  return committed
}

/**
 * Whether a recomposed Scene differs from the cached one in what its tokens are, see or are lit by,
 * which no Scene delta carries, so the members need a state sync.
 */
export function sceneSightChanged(
  cached: Pick<TransientCache, 'light' | 'scene'>,
  composed: Pick<TransientCache, 'light' | 'scene'>
): boolean {
  return (
    !equalCanonicalJson(cached.scene?.tokens, composed.scene?.tokens) ||
    !equalCanonicalJson(cached.light?.zoneLights, composed.light?.zoneLights)
  )
}

/** The room's presented Scene that geometry commands plan against; null while none is presented. */
function stagedSceneContext(host: RoomSceneCommitHost): StagedSceneContext | null {
  const cached = host.cache()
  if (!cached?.scene || !cached.light || !cached.presentation) return null
  return {
    scene: cached.scene,
    light: cached.light,
    baseOrdinals: cached.baseOrdinals,
    characterRevisions: cached.characterRevisions,
    presentation: cached.presentation
  }
}

import {
  readEncounterActionChoices,
  readEncounterActionItemChoices,
  readEncounterHeldRelationships,
  readEncounterOptionalActionChoices
} from '@artificer-toolkit/encounter-persistence/actionChoiceReads'
import { readEncounterActionTargetModifiers } from '@artificer-toolkit/encounter-persistence/actionTargetModifierReads'
import { readRunActors, readRunState } from '@artificer-toolkit/encounter-persistence/documents'
import { EncounterDomainRejection } from '@artificer-toolkit/encounter-persistence/domainRejections'
import { readLatestEvidenceRolls } from '@artificer-toolkit/encounter-persistence/evidenceRolls'
import type {
  CampaignAuthority,
  EncounterTurnReadTransaction
} from '@artificer-toolkit/encounter-persistence/ports'
import {
  presentSceneEncounterBinding,
  readBoundEncounterScene
} from '@artificer-toolkit/encounter-persistence/sceneBindingReads'
import type { EncounterDocument } from '@artificer-toolkit/encounter-persistence/store'
import { readMemberSeenActorIds } from '@artificer-toolkit/encounter-persistence/targetVisibility'
import type {
  EncounterReadDto,
  EncounterReadResultDto
} from '@artificer-toolkit/schema/api/encounterRead'
import type { LiveSessionCreatureArtDto } from '@artificer-toolkit/schema/api/liveSessionCreatureArt'
import type { LiveSessionRoomAuthorization } from '@artificer-toolkit/schema/api/liveSessionRoomAuthorization'
import type {
  LiveSessionCommandRejectionCodeDto,
  LiveSessionWebSocketServerMessageDto
} from '@artificer-toolkit/schema/api/liveSessions'
import type { DomainRejectionReasonDto } from '@artificer-toolkit/schema/api/domainRejections'
import { admitsRoomMember } from './roomAuthorization.js'
import type { FeedMember, FeedScope } from './roomCharacterSheetFeed.js'
import type { RoomSceneTokens } from './roomEncounterReadPorts.js'
import type { RoomEncounterStore } from './roomEncounterStore.js'
import { roomEncounterTurnReadTransaction } from './roomEncounterTurnReadPorts.js'
import { RoomInputsUnheldError, type RoomInputs } from './roomInputs.js'
import { readRoomScene } from './roomSceneRead.js'

type Refusal = {
  code: LiveSessionCommandRejectionCodeDto
  message: string
  reason: DomainRejectionReasonDto | null
}

const UNAVAILABLE: Refusal = {
  code: 'UNAVAILABLE',
  message: 'The room cannot answer this read.',
  reason: null
}

/** The Run's token bindings on the presented Scene that the member's map draws. */
async function readDrawnTokenBindings(
  tx: EncounterTurnReadTransaction,
  run: EncounterDocument<'encounterRuns'>,
  { membership }: CampaignAuthority
) {
  const vision = await tx.ports.readViewerSceneTokens({
    userId: membership.userId,
    role: membership.role
  })
  if (!vision) throw new RoomInputsUnheldError()
  const rows = await tx.db
    .query('encounterActorTokenBindings')
    .withIndex('by_encounterId_actorId', (q) => q.eq('encounterId', run.id))
    .collect()
  return {
    sceneId: vision.sceneId,
    bindings: rows.filter(
      (row) => row.sceneId === vision.sceneId && vision.visibleTokenIds.has(row.tokenId)
    )
  }
}

/**
 * The creature pictures behind the asked tokens (ADR 0035): only a token the member's map draws,
 * of a creature their Encounter list shows. Runs on the command chain; the returned fetch does not.
 */
async function selectTokenArt(
  tx: EncounterTurnReadTransaction,
  run: EncounterDocument<'encounterRuns'>,
  authority: CampaignAuthority,
  tokenIds: readonly string[],
  creatureArt: (subjectId: string) => Promise<LiveSessionCreatureArtDto>
) {
  const actors = await readRunActors(tx, readRunState(run))
  const seen = new Set(
    await readMemberSeenActorIds(tx, {
      encounterId: run.id,
      actors,
      membership: authority.membership
    })
  )
  const { bindings } = await readDrawnTokenBindings(tx, run, authority)
  const asked = new Set(tokenIds)
  const tokensBySubject = new Map<string, string[]>()
  for (const { actorId, tokenId } of bindings) {
    const actor = actors.find((candidate) => candidate.id === actorId)
    if (!asked.has(tokenId) || !seen.has(actorId)) continue
    if (actor?.kind !== 'CREATURE' || actor.sourceId === null) continue
    tokensBySubject.set(actor.sourceId, [...(tokensBySubject.get(actor.sourceId) ?? []), tokenId])
  }
  return async (): Promise<EncounterReadResultDto> => {
    const pictures = await Promise.all(
      [...tokensBySubject].map(async ([subjectId, drawn]) => {
        const { url } = await creatureArt(subjectId)
        return url === null ? [] : [{ tokenIds: drawn, url }]
      })
    )
    return { kind: 'TOKEN_ART', result: pictures.flat() }
  }
}

/** The read at the Run's current version, over the same readers as Convex's queries. */
async function readEncounter(
  tx: EncounterTurnReadTransaction,
  input: {
    run: EncounterDocument<'encounterRuns'>
    authority: CampaignAuthority
    read: EncounterReadDto
    store: RoomEncounterStore
    presentedSceneId: string | null
    creatureArt: (subjectId: string) => Promise<LiveSessionCreatureArtDto>
  }
): Promise<EncounterReadResultDto | (() => Promise<EncounterReadResultDto>)> {
  const { run, authority, read } = input
  switch (read.kind) {
    case 'ACTION_CHOICES':
      return {
        kind: read.kind,
        result: await readEncounterActionChoices(tx, {
          run,
          ...authority,
          request: { ...read.input, expectedVersion: run.version }
        })
      }
    case 'OPTIONAL_ACTION_CHOICES':
      return {
        kind: read.kind,
        result: await readEncounterOptionalActionChoices(tx, {
          run,
          ...authority,
          request: { ...read.input, expectedVersion: run.version }
        })
      }
    case 'ACTION_ITEM_CHOICES':
      return {
        kind: read.kind,
        result: await readEncounterActionItemChoices(tx, {
          run,
          ...authority,
          request: { ...read.input, expectedVersion: run.version }
        })
      }
    case 'ACTION_TARGET_MODIFIERS':
      return {
        kind: read.kind,
        result: await readEncounterActionTargetModifiers(tx, {
          run,
          ...authority,
          request: { ...read.input, expectedVersion: run.version }
        })
      }
    case 'LATEST_EVIDENCE_ROLLS':
      return { kind: read.kind, result: await readLatestEvidenceRolls(tx, { run, ...authority }) }
    case 'HELD_RELATIONSHIPS':
      return {
        kind: read.kind,
        result: await readEncounterHeldRelationships(tx, { run, ...authority, request: read.input })
      }
    case 'SCENE_BINDING': {
      const { binding } = await readBoundEncounterScene(
        tx,
        { run, campaign: authority.campaign, sceneId: read.input.sceneId },
        {
          readScene: async () => readRoomScene(input.store, read.input.sceneId),
          readPresentedSceneId: async () => input.presentedSceneId
        }
      )
      return { kind: read.kind, result: presentSceneEncounterBinding(run, binding) }
    }
    case 'ACTOR_TOKEN_BINDINGS': {
      const { sceneId, bindings } = await readDrawnTokenBindings(tx, run, authority)
      if (sceneId !== read.input.sceneId) throw new RoomInputsUnheldError()
      return {
        kind: read.kind,
        result: bindings.map(({ actorId, encounterId, sceneId, tokenId }) => ({
          actorId,
          encounterId,
          sceneId,
          tokenId
        }))
      }
    }
    case 'TOKEN_ART':
      return selectTokenArt(tx, run, authority, read.input.tokenIds, input.creatureArt)
  }
}

/**
 * Answers a member's version-keyed turn reads from the room's held Encounter state, with the
 * readers Convex's queries use. A read never loads from Convex: an input the room does not hold
 * current refuses it as UNAVAILABLE, and the client reads from Convex instead. The caller runs
 * each read on the room's command chain, so it sees one committed version. TOKEN_ART alone then
 * fetches the chosen creatures' pictures, which `answer` returns for the caller to run off the chain.
 */
export class RoomEncounterReads {
  constructor(
    private readonly dependencies: {
      store: RoomEncounterStore
      inputs: RoomInputs
      /** The current play authorization, or null while the lease or the play inputs are stale. */
      authorization: (scope: FeedScope) => LiveSessionRoomAuthorization | null
      admission: (socket: WebSocket) => FeedMember | null
      scope: (socket: WebSocket) => FeedScope | null
      presentedSceneId: () => string | null
      sceneTokens: (scope: FeedScope) => RoomSceneTokens
      creatureArt: (subjectId: string) => Promise<LiveSessionCreatureArtDto>
      send: (socket: WebSocket, message: LiveSessionWebSocketServerMessageDto) => void
    }
  ) {}

  async answer(
    socket: WebSocket,
    message: { requestId: string; read: EncounterReadDto }
  ): Promise<(() => Promise<void>) | void> {
    const { requestId } = message
    const refusal = (value: Refusal) =>
      this.dependencies.send(socket, { ...value, requestId, type: 'ENCOUNTER_READ_REJECTED' })
    const fail = (error: unknown) => {
      if (error instanceof EncounterDomainRejection)
        return refusal({
          code: 'DOMAIN_REJECTED',
          message: error.data.message,
          reason: error.data.reason
        })
      if (!(error instanceof RoomInputsUnheldError))
        console.error('Live Session Encounter read failed.', error)
      refusal(UNAVAILABLE)
    }
    try {
      const { admission, authorization: current, scope: scopeOf } = this.dependencies
      const member = admission(socket)
      const scope = scopeOf(socket)
      const authorization = scope && current(scope)
      if (!member || !scope || !authorization)
        return refusal({
          code: 'AUTHORITY_CHANGED',
          message: 'Live Session authority changed.',
          reason: null
        })
      if (!admitsRoomMember(authorization, member))
        return refusal({ code: 'FORBIDDEN', message: 'Campaign access ended.', reason: null })
      const { read } = message
      const run = this.dependencies.store
        .documents('encounterRuns')
        .find((row) => row.id === read.input.encounterId && row.campaignId === scope.campaignId)
      if (!run) return refusal(UNAVAILABLE)
      const { store, inputs } = this.dependencies
      const tx = await roomEncounterTurnReadTransaction({
        store,
        inputs: inputs.heldOnly(),
        authorization,
        campaignId: scope.campaignId,
        epoch: scope.authorityEpoch,
        userId: member.userId,
        observed: inputs.revisions(scope.campaignId, authorization.revisions),
        sceneTokens: this.dependencies.sceneTokens(scope)
      })
      const authority = await tx.ports.requireCampaignAuthority(scope.campaignId, member.userId)
      const reply = (result: EncounterReadResultDto) =>
        this.dependencies.send(socket, {
          requestId,
          result,
          type: 'ENCOUNTER_READ_RESULT',
          version: run.version
        })
      const result = await readEncounter(tx, {
        run,
        authority,
        read,
        store,
        presentedSceneId: this.dependencies.presentedSceneId(),
        creatureArt: this.dependencies.creatureArt
      })
      if (typeof result !== 'function') return reply(result)
      return () => result().then(reply, fail)
    } catch (error) {
      fail(error)
    }
  }
}

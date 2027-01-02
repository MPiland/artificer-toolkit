import { SELF } from 'cloudflare:test'
import {
  characterActor,
  currentSrdDefinition,
  srdCreatureActor
} from '@artificer-toolkit/rules-runtime/testing/dnd5eSrdEncounter'
import {
  liveRoomDefinitionSchema,
  liveRoomInputsInputSchema
} from '@artificer-toolkit/schema/api/liveRoomInputs'
import {
  LIVE_SESSION_CONTROL_PATH,
  LIVE_SESSION_CONTROL_SECRET_HEADER
} from '@artificer-toolkit/schema/api/liveSessions'
import type { CampaignSceneStateDto } from '@artificer-toolkit/schema/api/vttScenes'
import { isScenePointExplored } from '@artificer-toolkit/shared/vtt'
import { SRD_REUSABLE_DEFINITIONS } from '@artificer-toolkit/source-data/srd/catalogue.js'
import { SRD_SYSTEM_ID, srdSystemRecord } from '@artificer-toolkit/source-data/srd/vocabulary.js'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { CharacterPlayOverrides } from '../src/testing/characterPageFixture.js'
import { testUuid } from '../src/testing/liveCaptureFixture.js'
import { plainWolf } from '../src/testing/movementPlannerFixture.js'
import { characterRoomInputs } from './characterSheetInputsFixture.js'
import {
  closeTrackedSockets,
  connectPlayer,
  fixture,
  movementScene,
  ROOM_REPLY_WAIT,
  routeEncounterRequests,
  secret,
  synchronizeScene
} from './liveRoomFixture.js'
import { movementRoom } from './movementRoomFixture.js'
import {
  ROOM_AUTHORIZATION_PATH,
  roomAuthorizationResponse,
  type RoomAuthorizationAssignment
} from './roomAuthorizationFixture.js'
import { readRoomHistory } from './roomHistoryReads.js'
import { ROOM_INPUTS_PATH, roomInputsResponse } from './roomInputsFixture.js'
import { playerMap, playerScene, sandInTheEyes } from './sceneSightFixture.js'

/** Outside an Encounter a linked token sees by its Character's own senses and conditions (D239). */

const CHARACTER_ID = testUuid(0xd3a0)
const HERO_AT = { x: 150, y: 150 }
/** 30 ft from the Hero: within Darkvision, and dark. */
const LURKER_AT = { x: 750, y: 150 }
const withCondition = ({ id, label }: { id: string; label: string }): CharacterPlayOverrides => ({
  conditions: [{ conditionTypeId: id, label }]
})
const blinded = withCondition(sandInTheEyes)
const srdBlinded = withCondition(
  srdSystemRecord.conditionTypes.find(({ code }) => code === 'BLINDED')!
)

afterEach(() => {
  closeTrackedSockets()
  vi.restoreAllMocks()
})

/** The player's Hero, linked to a Character, and a Lurker in a Scene no Encounter is bound to. */
async function cave(config: {
  darkvision?: boolean
  play?: CharacterPlayOverrides
  ambientIllumination?: CampaignSceneStateDto['ambientIllumination']
  fogMode?: CampaignSceneStateDto['fogMode']
  /** The Character's place in the Campaign, where it is not simply assigned to the player. */
  character?: 'UNASSIGNED' | 'OWNER_LEFT'
}) {
  const campaignId = crypto.randomUUID()
  const { scene: base0 } = movementScene(campaignId)
  const token = { ...base0.tokens[0]!, height: 100, width: 100 }
  const hero = {
    ...token,
    id: crypto.randomUUID(),
    label: 'Hero',
    position: HERO_AT,
    characterId: CHARACTER_ID,
    controlledByUserIds: [] as string[]
  }
  const scene: CampaignSceneStateDto = {
    ...base0,
    ambientIllumination: config.ambientIllumination ?? 'ORDINARY_DARKNESS',
    fogMode: config.fogMode ?? 'OFF',
    grid: {
      kind: 'SQUARE',
      origin: { x: 0, y: 0 },
      cellSize: 100,
      distancePerCell: 5,
      diagonalPolicy: 'EQUAL',
      unit: 'FEET'
    },
    map: { assetId: crypto.randomUUID(), width: 1000, height: 1000, tileManifestAssetId: null },
    tokens: [{ ...token, id: crypto.randomUUID(), label: 'Lurker', position: LURKER_AT }, hero]
  }
  const base = await fixture(scene)
  base.room.systemId = SRD_SYSTEM_ID
  // The player moves the Hero's token whether or not the Character behind it is theirs.
  hero.controlledByUserIds.push(base.playerId)
  const ownerUserId = config.character === 'OWNER_LEFT' ? crypto.randomUUID() : base.playerId
  let assignments: RoomAuthorizationAssignment[] =
    config.character === 'UNASSIGNED' ? [] : [{ characterId: CHARACTER_ID, userId: ownerUserId }]
  const readCharacter = (play?: CharacterPlayOverrides) =>
    characterRoomInputs({
      campaignId,
      characterId: CHARACTER_ID,
      ownerUserId,
      darkvision: config.darkvision,
      play
    })
  let page = await readCharacter(config.play)
  let sheetSaves = 0
  let campaignRevision = crypto.randomUUID()
  /** The response with its reads stamped at the Campaign's current revision. */
  const atCampaignRevision = <Body>(body: Body): Body =>
    JSON.parse(JSON.stringify(body), (key, value) =>
      key === 'revisions' && Array.isArray(value)
        ? value.map((entry) =>
            entry.scope === 'CAMPAIGN' ? { ...entry, revision: campaignRevision } : entry
          )
        : value
    )
  const definitions = [...SRD_REUSABLE_DEFINITIONS.map(currentSrdDefinition), sandInTheEyes].map(
    (definition) =>
      liveRoomDefinitionSchema.parse({ id: definition.id, sourceKind: 'PLATFORM', definition })
  )
  await routeEncounterRequests(base, async (pathname, request) => {
    if (pathname === ROOM_AUTHORIZATION_PATH)
      return Response.json(
        roomAuthorizationResponse({
          members: base.authorization.members,
          assignments,
          campaignRevision,
          characterRevisions: assignments.map(({ characterId }) => ({
            characterId,
            revision: page.characterRevision
          }))
        })
      )
    if (pathname !== ROOM_INPUTS_PATH) return undefined
    const { scope } = liveRoomInputsInputSchema.parse(await request.json())
    // The Scene scopes stay with the base room's raw Scene.
    if (scope.kind === 'SCENE' || scope.kind === 'SCENE_DEFINITION') return undefined
    return Response.json(
      atCampaignRevision(
        roomInputsResponse(scope, {
          campaignId,
          systemId: SRD_SYSTEM_ID,
          ownerUserId: base.userId,
          members: base.authorization.members,
          assignments,
          characterInputs: {
            ...page,
            run: {
              kind: 'RUN',
              encounterVersion: 0,
              activeEncounterId: null,
              maintenanceCharacterOwners: [],
              documents: [],
              continueCursor: null
            }
          },
          definitions
        })
      )
    )
  })
  await synchronizeScene(base, scene)
  const player = await connectPlayer(base)
  const notify = async (scopes: string[]) => {
    const response = await SELF.fetch(`https://session.test${LIVE_SESSION_CONTROL_PATH}`, {
      body: JSON.stringify({ campaignId, operation: { type: 'INVALIDATE_INPUTS', scopes } }),
      headers: { 'content-type': 'application/json', [LIVE_SESSION_CONTROL_SECRET_HEADER]: secret },
      method: 'POST'
    })
    expect(response.status).toBe(200)
  }
  return {
    base,
    player,
    /** Convex commits a change to the Character's sheet and notifies the room. */
    async saveSheet(play?: CharacterPlayOverrides) {
      page = await readCharacter(play)
      // Every sheet change advances the Character's play clock.
      const part = page.parts[0]
      if (part?.status !== 'ASSIGNED' || !part.inputs)
        throw new Error('The Character fixture part has no inputs.')
      part.inputs.owner.play.streamVersion += ++sheetSaves
      await notify(['CHARACTER'])
    },
    /** Convex assigns the Character to the player, or takes it away, and notifies the room. */
    async assign(assigned: boolean) {
      campaignRevision = crypto.randomUUID()
      assignments = assigned ? [{ characterId: CHARACTER_ID, userId: ownerUserId }] : []
      await notify(['CAMPAIGN'])
    },
    showsPlayer: (labels: string[]) =>
      vi.waitFor(() => expect(playerMap(player.messages)).toEqual(labels), ROOM_REPLY_WAIT)
  }
}

describe('a Character exploring outside an Encounter', () => {
  it('sees in the dark by its own Darkvision', async () => {
    const room = await cave({ darkvision: true })
    await room.showsPlayer(['Hero', 'Lurker'])
  }, 60_000)

  it('sees nothing in the dark without it', async () => {
    const room = await cave({})
    await room.showsPlayer(['Hero'])
    expect(JSON.stringify(room.player.messages)).not.toContain('Lurker')
  }, 60_000)

  it('sees nothing in bright light while a homebrew condition on its sheet blocks sight', async () => {
    const room = await cave({ ambientIllumination: 'BRIGHT', play: blinded })
    await room.showsPlayer(['Hero'])
    expect(JSON.stringify(room.player.messages)).not.toContain('Lurker')
  }, 60_000)

  it('loses and regains its sight as the condition is added to and removed from its sheet', async () => {
    const room = await cave({ ambientIllumination: 'BRIGHT' })
    await room.showsPlayer(['Hero', 'Lurker'])
    await room.saveSheet(blinded)
    await room.showsPlayer(['Hero'])
    await room.saveSheet()
    await room.showsPlayer(['Hero', 'Lurker'])
  }, 60_000)
})

/** Evicting a member with no socket here closes nothing, and still discards the Scene cache. */
async function discardSceneCache(campaignId: string) {
  const response = await SELF.fetch(`https://session.test${LIVE_SESSION_CONTROL_PATH}`, {
    body: JSON.stringify({
      campaignId,
      operation: {
        membershipEpoch: new Date().toISOString(),
        type: 'EVICT_USER',
        userId: crypto.randomUUID()
      }
    }),
    headers: { 'content-type': 'application/json', [LIVE_SESSION_CONTROL_SECRET_HEADER]: secret },
    method: 'POST'
  })
  expect(await response.json()).toEqual({ closed: 0 })
}

describe('an input change while the room holds no Scene cache', () => {
  it('shows a synced player the sight its Character loses with no command', async () => {
    const room = await cave({ ambientIllumination: 'BRIGHT' })
    await room.showsPlayer(['Hero', 'Lurker'])
    await discardSceneCache(room.base.capture.campaignId)
    await room.saveSheet(blinded)
    await room.showsPlayer(['Hero'])
  }, 60_000)

  it('takes back the senses of a Character taken away from the player with no command', async () => {
    const room = await cave({ darkvision: true })
    await room.showsPlayer(['Hero', 'Lurker'])
    await discardSceneCache(room.base.capture.campaignId)
    await room.assign(false)
    await room.showsPlayer(['Hero'])
  }, 60_000)
})

describe('a GM edit of a token that sees by its Character', () => {
  it('saves the token as the table shows it, keeps its sight and clears its fog', async () => {
    const room = await cave({ darkvision: true, fogMode: 'SHARED_PARTY' })
    // Fog clears when the token moves, so nothing around it is explored yet.
    await room.showsPlayer(['Hero'])
    const shown = playerScene(room.base.messages)!
    const hero = shown.tokens.find(({ label }) => label === 'Hero')!
    expect(hero.senses).not.toEqual([])
    const edited = { ...hero, label: 'Renamed Hero', position: { x: 150, y: 650 } }
    const commandId = crypto.randomUUID()
    const first = room.base.messages.length
    room.base.socket.send(
      JSON.stringify({
        type: 'COMMAND',
        expectedSessionSequence: 0,
        command: {
          scope: 'SCENE',
          command: {
            type: 'UPSERT_SCENE_TOKEN',
            commandId,
            expectedSceneVersion: shown.version,
            sceneId: shown.id,
            token: edited
          }
        }
      })
    )
    await vi.waitFor(() => {
      const answer = room.base.messages
        .slice(first)
        .find((message) => 'commandId' in message && message.commandId === commandId)
      expect(answer?.type, JSON.stringify(answer)).toBe('COMMAND_COMMITTED')
      const after = playerScene(room.base.messages.slice(first))
      expect(after?.tokens.find(({ id }) => id === hero.id)).toEqual(edited)
      // 20 ft from the Hero's new place: dark, so only its Darkvision clears it.
      expect(isScenePointExplored(after!, room.base.playerId, { x: 550, y: 650 })).toBe(true)
    }, ROOM_REPLY_WAIT)
    await room.showsPlayer(['Lurker', 'Renamed Hero'])
  }, 60_000)
})

describe('a linked Character no active member has', () => {
  it.each(['UNASSIGNED', 'OWNER_LEFT'] as const)(
    'gives its token no senses and leaves the Scene standing (%s)',
    async (character) => {
      const room = await cave({ darkvision: true, character })
      await room.showsPlayer(['Hero'])
      expect(playerScene(room.base.messages)?.tokens.map(({ senses }) => senses)).toEqual([[], []])
    },
    60_000
  )

  it('gives its senses from its assignment until it is taken away', async () => {
    const room = await cave({ darkvision: true, character: 'UNASSIGNED' })
    await room.showsPlayer(['Hero'])
    await room.assign(true)
    await room.showsPlayer(['Hero', 'Lurker'])
    await room.assign(false)
    await room.showsPlayer(['Hero'])
  }, 60_000)
})

it.each([
  ['Darkvision in the dark', 'ORDINARY_DARKNESS', undefined, ['Hero', 'Lurker']],
  ['the Blinded condition in bright light', 'BRIGHT', srdBlinded, ['Hero']]
] as const)(
  'shows the same map before, during and after an Encounter: %s',
  async (_name, ambientIllumination, characterPlay, expected) => {
    const heroId = testUuid(0xd3a1)
    const lurkerId = testUuid(0xd3a2)
    const room = await movementRoom({
      actors: [
        { ...characterActor({ id: heroId, characterId: CHARACTER_ID }), label: 'Hero' },
        srdCreatureActor({
          id: lurkerId,
          creature: { ...plainWolf, label: 'Lurker' },
          disposition: 'NEUTRAL'
        })
      ],
      moverActorId: heroId,
      positions: { [heroId]: HERO_AT, [lurkerId]: LURKER_AT },
      status: 'PREPARED',
      autoRoll: 'EVERYONE',
      linkCharacterTokens: true,
      characterDarkvision: true,
      characterPlay,
      sceneOverrides: { ambientIllumination }
    })
    /** What a player who opens the table now is sent. */
    const mapOnJoin = async () => {
      const player = await connectPlayer(room.base)
      await vi.waitFor(
        () => expect(playerMap(player.messages)).toEqual([...expected]),
        ROOM_REPLY_WAIT
      )
    }
    const encounter = async (type: 'START' | 'COMPLETE') => {
      const commandId = crypto.randomUUID()
      const answer = await room.send(commandId, {
        scope: 'ENCOUNTER',
        command: {
          type,
          encounterId: room.encounterId,
          commandId,
          expectedVersion: (await readRoomHistory(room.base.stub)).runs[0]!.version
        }
      })
      expect(answer.type, JSON.stringify(answer)).toBe('COMMAND_COMMITTED')
      return answer
    }
    await mapOnJoin()
    const started = await encounter('START')
    // The GM settles an initiative tie before the first turn.
    const tie =
      started.type === 'COMMAND_COMMITTED' && started.delta?.scope === 'ENCOUNTER'
        ? started.delta.result.occurrence?.pending
        : undefined
    if (tie && tie.kind !== 'INITIATIVE_ORDER') throw new Error(`Got ${tie.kind}.`)
    if (tie) {
      const commandId = crypto.randomUUID()
      const answer = await room.send(commandId, {
        scope: 'ENCOUNTER',
        command: {
          type: 'RESOLVE_RULE_OCCURRENCE',
          encounterId: room.encounterId,
          commandId,
          expectedVersion: tie.encounterVersion,
          occurrenceId: tie.occurrenceId,
          expectedOccurrenceVersion: tie.occurrenceVersion,
          correlationId: null,
          resolution: { kind: 'INITIATIVE_ENTITY', requestId: tie.requestId, entityId: heroId }
        }
      })
      expect(answer.type, JSON.stringify(answer)).toBe('COMMAND_COMMITTED')
    }
    expect((await readRoomHistory(room.base.stub)).runs[0]).toMatchObject({ status: 'ACTIVE' })
    await mapOnJoin()
    await encounter('COMPLETE')
    room.base.capture.sceneEncounterId = null
    await mapOnJoin()
  },
  90_000
)

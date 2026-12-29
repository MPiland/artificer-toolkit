import {
  currentSrdDefinition,
  srdCreatureActor
} from '@artificer-toolkit/rules-runtime/testing/dnd5eSrdEncounter'
import type { LiveSessionWebSocketServerMessageDto } from '@artificer-toolkit/schema/api/liveSessions'
import type { CampaignSceneStateDto } from '@artificer-toolkit/schema/api/vttScenes'
import { CONDITION_RULE_STATE_DEFINITION_FAMILY_KEY } from '@artificer-toolkit/schema/shared/reusableDefinitionIdentity'
import { conditionRuleStateReusableDefinitionDocumentDtoSchema } from '@artificer-toolkit/schema/shared/ruleState'
import { checksumRuleDocument } from '@artificer-toolkit/shared/rules'
import { applySceneDelta, isScenePointExplored } from '@artificer-toolkit/shared/vtt'
import { SRD_SYSTEM_ID } from '@artificer-toolkit/source-data/srd/vocabulary.js'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { testUuid } from '../src/testing/liveCaptureFixture.js'
import { plainWolf } from '../src/testing/movementPlannerFixture.js'
import { closeTrackedSockets, connectPlayer, ROOM_REPLY_WAIT } from './liveRoomFixture.js'
import { movementRoom, type MovementRoomConfig } from './movementRoomFixture.js'
import { readRoomHistory } from './roomHistoryReads.js'

/** What the room sends a player follows the Scene's light and their creature's sight (D239). */

const HERO_ID = testUuid(0xd390)
const LURKER_ID = testUuid(0xd391)
const HERO_AT = { x: 150, y: 150 }
/** Within the torch's reach, and well outside it. */
const LIT = { x: 350, y: 150 }
const UNLIT = { x: 850, y: 150 }
const torch: CampaignSceneStateDto['lights'][number] = {
  id: testUuid(0xd392),
  kind: 'POINT',
  position: HERO_AT,
  brightRadius: 150,
  dimRadius: 300,
  color: '#ffffff',
  intensity: 1
}

afterEach(() => {
  closeTrackedSockets()
  vi.restoreAllMocks()
})

/** A homebrew condition whose authored rules take away every sense that relies on sight. */
const sandInTheEyes = (() => {
  const id = testUuid(0xd393)
  const document = conditionRuleStateReusableDefinitionDocumentDtoSchema.parse({
    schemaVersion: 1,
    kind: 'CONDITION_RULE_STATE',
    id,
    gameSystemId: SRD_SYSTEM_ID,
    capabilitySuppressions: [],
    perceptionContributions: [
      {
        id: testUuid(0xd394),
        order: 0,
        kind: 'SENSE_SUPPRESS',
        senseDefinitionIds: [],
        channels: ['VISUAL']
      }
    ],
    mechanics: []
  })
  return currentSrdDefinition({
    id,
    definitionFamilyKey: CONDITION_RULE_STATE_DEFINITION_FAMILY_KEY,
    label: 'Sand in the Eyes',
    description: 'Sand takes away your sight.',
    document,
    checksum: checksumRuleDocument(document)
  })
})()

/** The player's Hero beside its torch, and a Lurker, both plain Wolves with no special sense. */
async function darkRoom(config: {
  lurkerAt: { x: number; y: number }
  light?: MovementRoomConfig['sceneOverrides']
  heroConditionIds?: readonly string[]
}) {
  const room = await movementRoom({
    actors: [
      srdCreatureActor({
        id: LURKER_ID,
        creature: { ...plainWolf, label: 'Lurker' },
        disposition: 'NEUTRAL'
      }),
      srdCreatureActor({
        id: HERO_ID,
        creature: { ...plainWolf, label: 'Hero' },
        disposition: 'NEUTRAL',
        conditionIds: config.heroConditionIds
      })
    ],
    moverActorId: LURKER_ID,
    positions: { [LURKER_ID]: config.lurkerAt, [HERO_ID]: HERO_AT },
    playerControlledActorIds: [HERO_ID],
    sceneOverrides: { ambientIllumination: 'ORDINARY_DARKNESS', lights: [torch], ...config.light },
    definitions: [sandInTheEyes]
  })
  const player = await connectPlayer(room.base)
  player.socket.send(JSON.stringify({ type: 'SUBSCRIBE_ENCOUNTER_SESSION', timeline: false }))
  await vi.waitFor(() => {
    expect(playerMap(player.messages)).toBeDefined()
    expect(playerList(player.messages)).toBeDefined()
  }, ROOM_REPLY_WAIT)
  const lurkerTokenId = room.scene.tokens.find(({ label }) => label === 'Lurker')!.id

  const sendScene = async (command: Record<string, unknown>) => {
    const commandId = crypto.randomUUID()
    const answer = await room.send(commandId, {
      scope: 'SCENE',
      command: { commandId, sceneId: room.scene.id, ...command }
    })
    expect(answer.type, JSON.stringify(answer)).toBe('COMMAND_COMMITTED')
  }
  return {
    ...room,
    player,
    lurkerTokenId,
    setLight: (illumination: string, expectedSceneVersion: number) =>
      sendScene({
        type: 'SET_SCENE_AMBIENT_ILLUMINATION',
        daylight: false,
        expectedSceneVersion,
        illumination
      }),
    setFog: (mode: CampaignSceneStateDto['fogMode'], expectedSceneVersion: number) =>
      sendScene({ type: 'SET_SCENE_FOG_MODE', expectedSceneVersion, mode }),
    async updateActor(change: Record<string, unknown>) {
      const commandId = crypto.randomUUID()
      const answer = await room.send(commandId, {
        scope: 'ENCOUNTER',
        command: {
          type: 'UPDATE_ACTOR',
          encounterId: room.encounterId,
          commandId,
          expectedVersion: (await readRoomHistory(room.base.stub)).runs[0]!.version,
          ...change
        }
      })
      expect(answer.type, JSON.stringify(answer)).toBe('COMMAND_COMMITTED')
    },
    /** Waits until the player's map and Encounter list show exactly these creatures. */
    showsPlayer: (map: string[], list = map) =>
      vi.waitFor(() => {
        expect(playerMap(player.messages)).toEqual([...map].sort())
        expect(playerList(player.messages)).toEqual([...list].sort())
      }, ROOM_REPLY_WAIT)
  }
}

/** The player's Scene: the last snapshot with every later delta applied. */
function playerScene(messages: readonly LiveSessionWebSocketServerMessageDto[]) {
  let scene: CampaignSceneStateDto | null = null
  for (const message of messages) {
    if (message.type === 'STATE_SYNC') scene = message.state.scene
    if (message.type !== 'COMMAND_COMMITTED' || !scene) continue
    if (message.delta?.scope === 'SCENE_VERSION')
      scene = { ...scene, version: message.delta.version }
    if (message.delta?.scope === 'SCENE' && message.delta.result.delta)
      scene = applySceneDelta(scene, message.delta.result.delta, message.delta.result.version)
  }
  return scene
}

/** The creatures on the player's map. */
function playerMap(messages: readonly LiveSessionWebSocketServerMessageDto[]) {
  return playerScene(messages)
    ?.tokens.map(({ label }) => label)
    .sort()
}

/** The creatures in the player's last Encounter list. */
function playerList(messages: readonly LiveSessionWebSocketServerMessageDto[]) {
  return messages
    .flatMap((message) =>
      message.type === 'ENCOUNTER_SESSION' && message.session.held
        ? [message.session.state.encounter?.actors ?? []]
        : []
    )
    .at(-1)
    ?.map(({ label }) => label)
    .sort()
}

/** The current actor in each Campaign summary the player was sent. */
function summaryTurns(messages: readonly LiveSessionWebSocketServerMessageDto[]) {
  return messages.flatMap((message) =>
    message.type === 'CAMPAIGN_SUMMARY' ? [message.summary.encounter?.currentActorId] : []
  )
}

describe('a creature the player cannot see in darkness (VTT_UI-10.5)', () => {
  it('is in no payload the player receives until light reaches it', async () => {
    const room = await darkRoom({ lurkerAt: UNLIT })
    await room.showsPlayer(['Hero'])
    const sent = JSON.stringify(room.player.messages)
    expect(sent).not.toContain('Lurker')
    expect(sent).not.toContain(room.lurkerTokenId)
    expect(sent).not.toContain(LURKER_ID)
    // The GM's browser has it all along.
    expect(JSON.stringify(room.base.messages)).toContain(room.lurkerTokenId)

    await room.setLight('BRIGHT', 0)
    await room.showsPlayer(['Hero', 'Lurker'])
  }, 60_000)

  it('leaves the player when it walks out of the light, and returns when it walks back', async () => {
    const room = await darkRoom({ lurkerAt: LIT })
    await room.showsPlayer(['Hero', 'Lurker'])

    const out = await room.move([LIT, UNLIT])
    expect(out.type, JSON.stringify(out)).toBe('COMMAND_COMMITTED')
    await room.showsPlayer(['Hero'])
    // The player learns that it left, never where it went.
    const after = room.player.messages.slice(-1)
    expect(JSON.stringify(room.player.messages)).not.toContain(JSON.stringify(UNLIT))
    expect(JSON.stringify(after)).not.toContain('Lurker')

    const back = await room.teleport(
      [UNLIT, LIT],
      (await readRoomHistory(room.base.stub)).runs[0]!.version,
      1
    )
    expect(back.type, JSON.stringify(back)).toBe('COMMAND_COMMITTED')
    await room.showsPlayer(['Hero', 'Lurker'])
  }, 60_000)

  it('reaches the player in a drag preview only once it is dragged into light', async () => {
    const room = await darkRoom({ lurkerAt: UNLIT })
    await room.showsPlayer(['Hero'])
    const drag = (sequence: number, position: { x: number; y: number }) =>
      room.base.socket.send(
        JSON.stringify({
          type: 'TRANSIENT',
          envelope: {
            audience: 'TABLE',
            baselineVersion: 0,
            kind: 'TOKEN_DRAG_PREVIEW',
            position,
            sceneId: room.scene.id,
            sequence,
            tokenId: room.lurkerTokenId
          }
        })
      )
    drag(1, { x: 750, y: 150 })
    drag(2, LIT)
    const previews = () =>
      room.player.messages.flatMap((message) =>
        message.type === 'TRANSIENT' && message.message.envelope.kind === 'TOKEN_DRAG_PREVIEW'
          ? [message.message.envelope.position]
          : []
      )
    await vi.waitFor(() => expect(previews()).toEqual([LIT]), ROOM_REPLY_WAIT)
  }, 60_000)

  it('is listed by name when the GM reveals it, and still not drawn', async () => {
    const room = await darkRoom({ lurkerAt: UNLIT })
    await room.showsPlayer(['Hero'])
    await room.updateActor({ actorId: LURKER_ID, reveal: 'NAMED' })
    await room.showsPlayer(['Hero'], ['Hero', 'Lurker'])
  }, 60_000)
})

describe("the GM's Scene light (VTT_UI-10.1)", () => {
  it("reaches every player's map and changes who they see", async () => {
    const room = await darkRoom({
      lurkerAt: UNLIT,
      light: { ambientIllumination: 'BRIGHT' }
    })
    room.player.socket.send(JSON.stringify({ type: 'SUBSCRIBE_CAMPAIGN_SUMMARY' }))
    // The Campaign page names the current actor, the Lurker, only while the map shows it.
    const showsTurn = (actorId: string | null) =>
      vi.waitFor(
        () => expect(summaryTurns(room.player.messages).at(-1)).toBe(actorId),
        ROOM_REPLY_WAIT
      )
    await room.showsPlayer(['Hero', 'Lurker'])
    await showsTurn(LURKER_ID)
    await room.setLight('ORDINARY_DARKNESS', 0)
    await room.showsPlayer(['Hero'])
    await showsTurn(null)
    await room.setLight('DIM', 1)
    await room.showsPlayer(['Hero', 'Lurker'])
    await showsTurn(LURKER_ID)
    const lights = room.player.messages.flatMap((message) =>
      message.type === 'COMMAND_COMMITTED' &&
      message.delta?.scope === 'SCENE' &&
      message.delta.result.delta
        ? [JSON.stringify(message.delta.result.delta)]
        : []
    )
    expect(lights.some((delta) => delta.includes('ORDINARY_DARKNESS'))).toBe(true)
    expect(lights.some((delta) => delta.includes('"DIM"'))).toBe(true)
  }, 60_000)
})

describe('fog in darkness (VTT_UI-10.6)', () => {
  it('clears as far as light reaches, and further when the GM brightens the Scene', async () => {
    const room = await darkRoom({ lurkerAt: UNLIT })
    const explored = (point: { x: number; y: number }) =>
      isScenePointExplored(playerScene(room.player.messages)!, room.base.playerId, point)
    await room.setFog('SHARED_PARTY', 0)
    await vi.waitFor(() => expect(explored(LIT)).toBe(true), ROOM_REPLY_WAIT)
    expect(explored(UNLIT)).toBe(false)
    await room.showsPlayer(['Hero'])
    await room.setLight('DIM', 1)
    await vi.waitFor(() => expect(explored(UNLIT)).toBe(true), ROOM_REPLY_WAIT)
    await room.showsPlayer(['Hero', 'Lurker'])
  }, 60_000)
})

describe('a condition that blocks sight (VTT_UI-10.3)', () => {
  it('leaves the player their own creature only, and gives the map back when it ends', async () => {
    const room = await darkRoom({
      lurkerAt: LIT,
      light: { ambientIllumination: 'BRIGHT' },
      heroConditionIds: [sandInTheEyes.id]
    })
    await room.showsPlayer(['Hero'])
    expect(JSON.stringify(room.player.messages)).not.toContain(room.lurkerTokenId)
    await room.updateActor({ actorId: HERO_ID, conditions: [] })
    await room.showsPlayer(['Hero', 'Lurker'])
  }, 60_000)
})

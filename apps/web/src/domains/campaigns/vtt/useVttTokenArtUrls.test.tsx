import { renderHook, waitFor } from '@testing-library/react'
import { QueryClientProvider } from '@tanstack/react-query'
import { ConvexProvider, ConvexReactClient } from 'convex/react'
import type { ReactNode } from 'react'
import { expect, it, vi } from 'vitest'
import {
  projectGm,
  projectPlayerEncounterProjection
} from '@artificer-toolkit/rules-runtime/encounterProjection'
import {
  characterActor,
  installedSrdCreature,
  srdActorRules,
  srdCreatureActor,
  srdEncounterState,
  testUuid
} from '@artificer-toolkit/rules-runtime/testing/dnd5eSrdEncounter'
import type { EncounterReadDto } from '@artificer-toolkit/schema/api/encounterRead'
import { goblin } from '@artificer-toolkit/source-data/srd/creatures/goblin.js'
import { createAppQueryClient } from '#app/query/createAppQueryClient'
import { tabletopLiveScene } from './CampaignTabletop.stories.fixtures'
import { useVttTokenArtUrls } from './useVttTokenArtUrls'

const GOBLIN = testUuid(0xd1)
const GOBLIN_TOKEN = testUuid(0xd2)
const ARIA = testUuid(0xd3)
const ARIA_TOKEN = testUuid(0xd4)
const ARIA_CHARACTER = testUuid(0xd5)
const PLAYER = testUuid(0xd6)
const OTHER_PLAYER = testUuid(0xd7)

it("pictures a player's creature tokens from the room and another player's portrait", async () => {
  const actors = [
    srdCreatureActor({ id: GOBLIN, creature: installedSrdCreature(goblin) }),
    characterActor({ id: ARIA, characterId: ARIA_CHARACTER })
  ]
  const gm = projectGm(
    {
      ...srdEncounterState({ actors, currentActorId: null }),
      actors,
      initiativeRoundState: null,
      healthDisplayDefault: 'HIDDEN'
    },
    srdActorRules(actors),
    new Map([
      [
        ARIA_CHARACTER,
        {
          current: 9,
          temporary: 0,
          maximum: 24,
          conditions: [],
          consequences: [],
          deathSaves: { successes: 0, failures: 0, stable: false },
          dead: false
        }
      ]
    ])
  )
  const encounter = projectPlayerEncounterProjection(gm, {
    userId: PLAYER,
    characters: new Map([[ARIA_CHARACTER, { ownerUserId: OTHER_PLAYER, health: 'HIDDEN' }]]),
    unseenActorIds: new Set(),
    unseenConditionTypeIds: new Set()
  })
  const scene = {
    tokens: [GOBLIN_TOKEN, ARIA_TOKEN].map((id) => ({ ...tabletopLiveScene.tokens[0]!, id }))
  }
  const actorIdByTokenId = new Map([
    [GOBLIN_TOKEN, GOBLIN],
    [ARIA_TOKEN, ARIA]
  ])
  const convex = new ConvexReactClient('https://token-art-test.convex.cloud')
  const action = vi.spyOn(convex, 'action').mockResolvedValue({
    assetId: testUuid(0xd8),
    url: 'https://media.example.com/aria.webp',
    expiresAt: 1
  })
  const readEncounter = vi.fn(async (read: EncounterReadDto) => ({
    type: 'ENCOUNTER_READ_RESULT' as const,
    requestId: crypto.randomUUID(),
    version: 1,
    result: {
      kind: 'TOKEN_ART' as const,
      result:
        read.kind === 'TOKEN_ART'
          ? [{ tokenIds: read.input.tokenIds, url: 'data:image/webp;base64,UklGRg==' }]
          : []
    }
  }))
  const queryClient = createAppQueryClient()
  const hook = renderHook(
    (props: { tokens: typeof scene.tokens }) =>
      useVttTokenArtUrls({ actorIdByTokenId, encounter, readEncounter, scene: props }),
    {
      initialProps: scene,
      wrapper: ({ children }: { children: ReactNode }) => (
        <ConvexProvider client={convex}>
          <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
        </ConvexProvider>
      )
    }
  )

  await waitFor(() =>
    expect(hook.result.current).toEqual({
      [GOBLIN_TOKEN]: 'data:image/webp;base64,UklGRg==',
      [ARIA_TOKEN]: 'https://media.example.com/aria.webp'
    })
  )
  expect(readEncounter.mock.calls.map(([read]) => read)).toEqual([
    { kind: 'TOKEN_ART', input: { encounterId: encounter.id, tokenIds: [GOBLIN_TOKEN] } }
  ])
  // Only the portrait is asked of Convex: the player holds no creature id to ask with.
  expect(action.mock.calls.map(([, args]) => args)).toEqual([
    {
      target: {
        campaignId: encounter.campaignId,
        characterId: ARIA_CHARACTER,
        type: 'CHARACTER_PORTRAIT'
      },
      variantKind: 'THUMBNAIL'
    }
  ])
  // A moved token asks for nothing again.
  hook.rerender({
    tokens: scene.tokens.map((token) => ({ ...token, position: { x: 25, y: 25 } }))
  })
  expect(readEncounter).toHaveBeenCalledTimes(1)
  queryClient.clear()
  await convex.close()
})

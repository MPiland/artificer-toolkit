import { useMemo } from 'react'
import { keepPreviousData, useQueries, useQuery } from '@tanstack/react-query'
import { useConvex } from 'convex/react'
import { api as convexApi } from '@artificer-toolkit/apis/convex/api'
import type {
  EncounterGmProjectionDto,
  EncounterPlayerProjectionDto
} from '@artificer-toolkit/schema/api/encounters'
import type { ImageLookupInput } from '@artificer-toolkit/schema/api/media'
import type { CampaignSceneStateDto } from '@artificer-toolkit/schema/api/vttScenes'
import type { useCampaignLiveSession } from './useCampaignLiveSession'

const pictureQueryOptions = {
  refetchOnReconnect: 'always' as const,
  refetchOnWindowFocus: false,
  staleTime: 4 * 60_000
}

/**
 * Thumbnail URLs by token id for the Encounter's Character portraits and Creature art. A player is
 * never told which creature is behind a token, so for those tokens the live room is asked: it
 * answers for the ones the player sees.
 */
export function useVttTokenArtUrls({
  actorIdByTokenId,
  encounter,
  readEncounter,
  scene
}: {
  actorIdByTokenId: ReadonlyMap<string, string>
  encounter: EncounterGmProjectionDto | EncounterPlayerProjectionDto | null | undefined
  readEncounter: ReturnType<typeof useCampaignLiveSession>['readEncounter']
  scene: Pick<CampaignSceneStateDto, 'tokens'> | null | undefined
}): Record<string, string> {
  const convex = useConvex()
  const actors = encounter?.actors
  const campaignId = encounter?.campaignId
  const encounterId = encounter?.id
  const tokens = scene?.tokens
  const { lookups, roomTokenIds } = useMemo(() => {
    const actorsById = new Map((actors ?? []).map((actor) => [actor.id, actor] as const))
    const drawn = (tokens ?? []).flatMap((token) => {
      const actorId = actorIdByTokenId.get(token.id)
      const actor = actorId === undefined ? undefined : actorsById.get(actorId)
      return actor ? [{ actor, token }] : []
    })
    return {
      lookups: drawn.flatMap(({ actor, token }) => {
        if (!campaignId || !actor.sourceId) return []
        if (actor.kind !== 'CHARACTER' && actor.kind !== 'CREATURE') return []
        const target: ImageLookupInput['target'] =
          actor.kind === 'CHARACTER'
            ? { campaignId, characterId: actor.sourceId, type: 'CHARACTER_PORTRAIT' }
            : {
                scope: 'ACTIVE',
                subjectId: actor.sourceId,
                subjectKind: 'CREATURE',
                type: 'AUTHORED_IMAGE'
              }
        return [{ target, tokenAssetId: token.assetId, tokenId: token.id }]
      }),
      // A token pinned to one asset takes no room picture: the room never says which asset it sent.
      roomTokenIds: drawn
        .filter(
          ({ actor, token }) =>
            actor.kind === 'CREATURE' && actor.sourceId === null && token.assetId === null
        )
        .map(({ token }) => token.id)
        .sort()
    }
  }, [actors, actorIdByTokenId, campaignId, tokens])
  const roomArt = useQuery({
    ...pictureQueryOptions,
    enabled: encounterId !== undefined && roomTokenIds.length > 0,
    // Asked again only when the tokens to picture change, never on each projection update.
    placeholderData: keepPreviousData,
    queryFn: async () => {
      if (encounterId === undefined) return []
      const { result } = await readEncounter({
        kind: 'TOKEN_ART',
        input: { encounterId, tokenIds: roomTokenIds }
      })
      return result.kind === 'TOKEN_ART' ? result.result : []
    },
    queryKey: ['media', 'TOKEN_ART', encounterId, roomTokenIds] as const,
    // The room refuses while it is connecting or lacks the Run's inputs.
    refetchInterval: (query) => (query.state.status === 'error' ? 30_000 : false)
  })
  const urls = useQueries({
    queries: lookups.map((lookup) => ({
      ...pictureQueryOptions,
      queryFn: () =>
        lookup.target.type === 'CHARACTER_PORTRAIT'
          ? convex.action(convexApi.media.characterPortraitActions.getImage, {
              target: lookup.target,
              variantKind: 'THUMBNAIL'
            })
          : convex.action(convexApi.media.authoredActions.getImage, {
              target: lookup.target,
              variantKind: 'THUMBNAIL'
            }),
      queryKey: ['media', lookup.target, 'THUMBNAIL'] as const
    })),
    combine: (results) =>
      Object.fromEntries(
        lookups.flatMap((lookup, index) => {
          const image = results[index]?.data
          return image && (!lookup.tokenAssetId || lookup.tokenAssetId === image.assetId)
            ? [[lookup.tokenId, image.url]]
            : []
        })
      )
  })
  return useMemo(() => {
    const asked = new Set(roomTokenIds)
    return {
      ...urls,
      ...Object.fromEntries(
        (roomArt.data ?? []).flatMap(({ tokenIds, url }) =>
          tokenIds.filter((tokenId) => asked.has(tokenId)).map((tokenId) => [tokenId, url])
        )
      )
    }
  }, [roomArt.data, roomTokenIds, urls])
}

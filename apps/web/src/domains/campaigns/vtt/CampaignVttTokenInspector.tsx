import type { RefObject } from 'react'
import { convexQuery } from '@convex-dev/react-query'
import { useQuery } from '@tanstack/react-query'
import { Text } from '@mantine/core'
import { api as convexApi } from '@artificer-toolkit/apis/convex/api'
import type { CampaignSceneStateDto } from '@artificer-toolkit/schema/api/vttScenes'
import { CampaignVttTokenCard } from './CampaignVttTokenCard'
import { CampaignVttTokenStatusList } from './CampaignVttTokenStatusList'
import type { VttSceneRenderer } from './vttSceneRenderer'
import type { VttTokenPresentation } from './vttSceneRenderer.model'
import { describeTargetEntry, type VttTargetEntry } from './vttTargeting.model'
import { buildVttTokenCard, type VttTokenCardActor } from './vttTokenCard.model'

/**
 * What the Stage says about tokens: the card of the hovered or focused one, otherwise the selected
 * token's statuses. A GM previewing as a player holds no player projection to build a card from, so
 * the preview lists statuses only.
 */
export function CampaignVttTokenInspector({
  actorIdByTokenId,
  actors,
  gameSystemId,
  gmPreview,
  inspectedTokenId,
  presentations,
  renderer,
  selectedTokenId,
  target,
  tokens = []
}: {
  actorIdByTokenId: ReadonlyMap<string, string>
  actors: readonly VttTokenCardActor[] | undefined
  gameSystemId: string
  gmPreview: boolean
  inspectedTokenId: string | null
  presentations: Readonly<Record<string, VttTokenPresentation>> | undefined
  renderer: RefObject<VttSceneRenderer | null>
  selectedTokenId: string | null
  /** The targeting readout of the inspected token, while an action is choosing its target. */
  target: VttTargetEntry | undefined
  tokens: CampaignSceneStateDto['tokens'] | undefined
}) {
  // The token card names damage types from the System vocabulary.
  const damageTypes = useQuery({
    ...convexQuery(convexApi.content.systems.get, { id: gameSystemId }),
    select: (system) => system?.damageTypes
  }).data
  const inspected = gmPreview ? undefined : tokens.find(({ id }) => id === inspectedTokenId)
  const listedId = inspected ? null : (inspectedTokenId ?? selectedTokenId)
  const listed = listedId ? presentations?.[listedId] : undefined
  const targetText = target ? `${target.label}: ${describeTargetEntry(target)}` : null
  return (
    <>
      {inspected ? (
        <CampaignVttTokenCard
          card={buildVttTokenCard({
            actor: actors?.find(({ id }) => id === actorIdByTokenId.get(inspected.id)),
            damageTypes,
            label: inspected.label,
            presentation: presentations?.[inspected.id]
          })}
          targetText={targetText}
          tokenRect={() => renderer.current?.tokenScreenRect(inspected)}
        />
      ) : targetText ? (
        <Text aria-live='polite' role='status' size='sm'>
          {targetText}
        </Text>
      ) : null}
      {listed?.dispositionLabel || listed?.statuses.length ? (
        <CampaignVttTokenStatusList
          dispositionLabel={listed.dispositionLabel}
          label={tokens.find(({ id }) => id === listedId)?.label ?? ''}
          statuses={listed.statuses}
        />
      ) : null}
    </>
  )
}

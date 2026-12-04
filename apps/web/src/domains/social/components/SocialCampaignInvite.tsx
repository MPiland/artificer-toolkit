import { api as convexApi } from '@artificer-toolkit/apis/convex/api'
import { usePaginatedQuery } from 'convex/react'
import { noActiveCampaign } from '../socialInviteModel'
import { SocialInviteDialog } from './SocialInviteDialog'

const pageSize = 8

/** Invites a player into one of the GM's active Campaigns, picked from the Social Hub. */
export function SocialCampaignInvite() {
  const campaigns = usePaginatedQuery(
    convexApi.campaigns.queries.list,
    {},
    {
      initialNumItems: pageSize
    }
  )
  const destinations = campaigns.results
    .filter((campaign) => campaign.capabilities.manageActiveCampaign)
    .map((campaign) => ({
      name: campaign.name,
      target: { kind: 'CAMPAIGN' as const, campaignId: campaign.id }
    }))
  return (
    <SocialInviteDialog
      destinations={destinations}
      loading={campaigns.status === 'LoadingFirstPage'}
      unavailable={
        campaigns.status === 'Exhausted' && destinations.length === 0 ? noActiveCampaign : undefined
      }
      onLoadMore={
        campaigns.status === 'CanLoadMore' ? () => campaigns.loadMore(pageSize) : undefined
      }
    />
  )
}

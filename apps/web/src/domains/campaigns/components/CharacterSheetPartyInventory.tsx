import { Alert } from '@mantine/core'
import { LoadingState } from '#app/ui/primitives/LoadingState'
import { useQuery } from '@tanstack/react-query'
import { getCampaignDetail } from '#app/data/campaigns/queries'
import { CampaignInventory } from './CampaignInventory'

export function CharacterSheetPartyInventory({
  campaignId,
  currentUserId
}: {
  campaignId: string
  currentUserId: string
}) {
  const campaign = useQuery(getCampaignDetail(campaignId))

  if (campaign.isPending) return <LoadingState label='Loading party inventory' />
  if (campaign.error) return <Alert color='red'>{campaign.error.message}</Alert>
  return campaign.data ? (
    <CampaignInventory campaign={campaign.data} currentUserId={currentUserId} partyOnly />
  ) : null
}

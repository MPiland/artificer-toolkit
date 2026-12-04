import { Button } from '@mantine/core'
import { convexQuery } from '@convex-dev/react-query'
import { api as convexApi } from '@artificer-toolkit/apis/convex/api'
import { useQuery } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'

/** Opens the Campaign's Social listing, or a new one with this Campaign chosen. */
export function CampaignSocialPost({ campaignId }: { campaignId: string }) {
  const navigate = useNavigate()
  const listing = useQuery(convexQuery(convexApi.social.listings.getForCampaign, { campaignId }))
  const listingPublicId = listing.data?.listingPublicId ?? null
  return (
    <Button
      loading={listing.isPending}
      size='sm'
      variant='default'
      onClick={() =>
        listingPublicId
          ? navigate({
              params: { listingPublicId },
              search: { section: 'listing' },
              to: '/social/hosting/$listingPublicId/edit'
            })
          : navigate({ search: { campaignId }, to: '/social/hosting/new' })
      }
    >
      Post to Social Hub
    </Button>
  )
}

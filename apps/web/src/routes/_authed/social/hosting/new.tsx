import { createFileRoute } from '@tanstack/react-router'
import { SocialListingFormPage } from '#domains/social/SocialListingFormPage'
import { socialNewListingSearchSchema } from '#domains/social/socialSearch'

export const Route = createFileRoute('/_authed/social/hosting/new')({
  validateSearch: socialNewListingSearchSchema,
  component: SocialNewListingRoute
})

function SocialNewListingRoute() {
  const { audience, campaignId } = Route.useSearch()
  return <SocialListingFormPage initialAudience={audience} initialCampaignId={campaignId} />
}

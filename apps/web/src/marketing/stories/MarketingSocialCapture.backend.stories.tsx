import type { Meta, StoryObj } from '@storybook/tanstack-react'
import {
  MARKETING_SCENARIO,
  type StoryAccountKey
} from '../../../../apis/tests/developmentReviewDataScenarios'
import { SocialHubPage } from '#domains/social/SocialHubPage'
import { SocialListingDetailPage } from '#domains/social/SocialListingDetailPage'
import { SeededHostedListing } from '#domains/social/stories/SeededSocialListing'
import { socialStoryLoadTimeout } from '#domains/social/stories/storyLoad'
import { saveMarketingCapture } from './saveMarketingCapture'

// The marketing captures of the Social Hub: the Ashen Road listing the GM opened through product
// commands, as a reader browses it and as its detail page shows it (D218, D221).
const meta = {
  title: 'Guest/Marketing/Product captures/Social Hub',
  parameters: { layout: 'fullscreen' }
} satisfies Meta

export default meta

export const Discovery: StoryObj = {
  parameters: { storyAccount: 'marketingCaster' satisfies StoryAccountKey },
  render: () => (
    <SocialHubPage
      search={{ view: 'discover', query: MARKETING_SCENARIO.campaign }}
      onSearchChange={() => {}}
    />
  ),
  play: async ({ canvas }) => {
    await canvas.findByText(MARKETING_SCENARIO.campaign, {}, { timeout: socialStoryLoadTimeout })
    await saveMarketingCapture('social-hub', { width: 1100, height: 520 })
  }
}

export const ListingDetail: StoryObj = {
  parameters: { storyAccount: 'marketingGm' satisfies StoryAccountKey },
  render: () => (
    <SeededHostedListing title={MARKETING_SCENARIO.campaign}>
      {({ listingPublicId }) => (
        <SocialListingDetailPage listingPublicId={listingPublicId.toUpperCase()} />
      )}
    </SeededHostedListing>
  ),
  play: async ({ canvas }) => {
    await canvas.findByRole(
      'heading',
      { name: MARKETING_SCENARIO.campaign },
      { timeout: socialStoryLoadTimeout }
    )
    await saveMarketingCapture('social-listing', { width: 1100, height: 760 })
  }
}

export const DiscoveryPhone: StoryObj = {
  ...Discovery,
  play: async ({ canvas }) => {
    await canvas.findByText(MARKETING_SCENARIO.campaign, {}, { timeout: socialStoryLoadTimeout })
    await saveMarketingCapture('social-hub-phone', { width: 390, height: 844 })
  }
}

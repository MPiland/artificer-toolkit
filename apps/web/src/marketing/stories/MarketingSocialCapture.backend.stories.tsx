import type { Meta, StoryObj } from '@storybook/tanstack-react'
import {
  MARKETING_SCENARIO,
  type StoryAccountKey
} from '../../../../apis/tests/developmentReviewDataScenarios'
import { SocialHubPage } from '#domains/social/SocialHubPage'
import { socialStoryLoadTimeout } from '#domains/social/stories/storyLoad'
import { MarketingAppFrame } from './MarketingAppFrame'
import { marketingPlayerEmail } from './marketingAccounts'
import { saveMarketingCapture } from './saveMarketingCapture'

// The marketing captures of the Social Hub: the Ashen Road listing the GM opened through product
// commands, as a reader browses it on a desktop and on a phone (D218, D221).
const meta = {
  title: 'Guest/Marketing/Product captures/Social Hub',
  parameters: { layout: 'fullscreen' }
} satisfies Meta

export default meta

export const DiscoveryDesktop: StoryObj = {
  parameters: { storyAccount: 'marketingCaster' satisfies StoryAccountKey },
  render: () => (
    <MarketingAppFrame email={marketingPlayerEmail}>
      <SocialHubPage
        search={{ view: 'discover', query: MARKETING_SCENARIO.campaign }}
        onSearchChange={() => {}}
      />
    </MarketingAppFrame>
  ),
  play: async ({ canvas }) => {
    await canvas.findByText(MARKETING_SCENARIO.campaign, {}, { timeout: socialStoryLoadTimeout })
    await saveMarketingCapture('social-hub-desktop', { width: 1280, height: 800 })
  }
}

export const DiscoveryPhone: StoryObj = {
  ...DiscoveryDesktop,
  play: async ({ canvas }) => {
    await canvas.findByText(MARKETING_SCENARIO.campaign, {}, { timeout: socialStoryLoadTimeout })
    await saveMarketingCapture('social-hub-phone', { width: 390, height: 844 })
  }
}

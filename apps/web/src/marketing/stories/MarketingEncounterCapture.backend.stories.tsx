import type { Meta, StoryObj } from '@storybook/tanstack-react'
import { Stack } from '@mantine/core'
import { convexQuery } from '@convex-dev/react-query'
import { useSuspenseQuery } from '@tanstack/react-query'
import { api } from '@artificer-toolkit/apis/convex/api'
import { expect, userEvent, waitFor, within } from 'storybook/test'
import { CampaignEncounters } from '#domains/campaigns/components/CampaignEncounters'
import { SeededCampaign } from '#domains/campaigns/stories/SeededCampaign'
import { STORY_CAMPAIGN } from '../../../../apis/tests/developmentReviewDataScenarios'
import { saveMarketingCapture } from './saveMarketingCapture'

function EncounterCapture() {
  const { data: session } = useSuspenseQuery(convexQuery(api.account.session, {}))
  return (
    <SeededCampaign>
      {(campaign) => (
        <Stack p='xl'>
          <CampaignEncounters
            campaign={campaign}
            currentUserId={session.user?.userId ?? ''}
            liveSummary={null}
            mode='PREPARE'
          />
        </Stack>
      )}
    </SeededCampaign>
  )
}

// The marketing capture of the GM's Encounter preparation (D218, D221); writes are spies.
const meta = {
  title: 'Guest/Marketing/Product captures/Encounter',
  component: EncounterCapture,
  parameters: { layout: 'fullscreen' }
} satisfies Meta<typeof EncounterCapture>

export default meta

export const EncounterPrepared: StoryObj<typeof meta> = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const page = within(canvasElement.ownerDocument.body)
    await userEvent.click(await canvas.findByLabelText('Encounter', { selector: 'input' }))
    await userEvent.click(
      await page.findByRole('option', { name: STORY_CAMPAIGN.preparedBlueprintName })
    )
    await waitFor(() => expect(canvas.getByText('Ready')).toBeVisible())
    await saveMarketingCapture('encounter-prepared')
  }
}

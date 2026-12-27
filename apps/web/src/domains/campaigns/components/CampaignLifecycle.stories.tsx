import type { Meta, StoryObj } from '@storybook/tanstack-react'
import { Box } from '@mantine/core'
import { convexQuery } from '@convex-dev/react-query'
import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { api } from '@artificer-toolkit/apis/convex/api'
import { expect, within } from 'storybook/test'
import { getSystemListPage } from '#app/data/systems/queries'
import { createCampaignDetail } from '../campaignDetail.fixtures'
import { CampaignSettings } from './CampaignSettings'

const campaign = createCampaignDetail()

function LifecycleStory() {
  const queryClient = useQueryClient()
  useState(() => {
    queryClient.setQueryData(getSystemListPage(null).queryKey, {
      page: [
        {
          id: campaign.gameSystemId,
          label: 'Story System',
          rulesetCode: 'STORY',
          rulesetVersion: '1',
          userId: 'story-user',
          rulesCatalogues: [
            {
              id: campaign.primaryRulesCatalogueId,
              label: 'Story Rules Catalogue',
              description: null
            }
          ]
        }
      ],
      isDone: true,
      continueCursor: ''
    })
    queryClient.setQueryData(
      convexQuery(api.campaigns.queries.settings, { id: campaign.id }).queryKey,
      campaign
    )
    // An unlimited host plan has no usage meters, so the panel renders nothing.
    queryClient.setQueryData(
      convexQuery(api.campaigns.queries.contentUsage, { id: campaign.id }).queryKey,
      null
    )
  })
  return (
    <Box p='md'>
      <CampaignSettings campaign={campaign} />
    </Box>
  )
}

const meta = {
  title: 'Domains/Campaigns/Lifecycle',
  component: LifecycleStory,
  parameters: { layout: 'fullscreen' }
} satisfies Meta<typeof LifecycleStory>
export default meta
type Story = StoryObj<typeof meta>

/** Archive and Delete sit side by side at their own width, each with a one-line note. */
export const ArchiveAndDelete: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(await canvas.findByRole('button', { name: 'Archive' })).toBeVisible()
    await expect(canvas.getByRole('button', { name: 'Delete' })).toBeVisible()
    await expect(canvas.getByText('Makes the Campaign read-only.')).toBeVisible()
  }
}

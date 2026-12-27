import type { Meta, StoryObj } from '@storybook/tanstack-react'
import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useMutation } from 'convex/react'
import { expect, mocked, userEvent, within } from 'storybook/test'
import { getSystemListPage } from '#app/data/systems/queries'
import { Shell } from '#app/shell'
import { buildPlatformNavigation, contentKindOrder } from '#app/shell/navigation'
import { CampaignCreatePage } from './CampaignCreatePage'

const creationRefusal = 'The story deployment refuses Campaign creation.'

function StoryPage() {
  const queryClient = useQueryClient()
  useState(() =>
    queryClient.setQueryData(getSystemListPage(null).queryKey, {
      page: [
        {
          id: 'story-system',
          label: 'Story System',
          rulesetCode: 'STORY',
          rulesetVersion: '1',
          userId: 'story-user',
          rulesCatalogues: [
            {
              id: '00000000-0000-4000-8000-000000000001',
              label: 'Story Rules Catalogue',
              description: null
            }
          ]
        }
      ],
      isDone: true,
      continueCursor: ''
    })
  )
  return (
    <Shell
      navigation={buildPlatformNavigation(contentKindOrder)}
      currentPath='/campaigns/new'
      isAuthenticated
      userEmail='creator@example.test'
    >
      <CampaignCreatePage />
    </Shell>
  )
}

const meta = {
  title: 'Campaigns/Create page',
  component: StoryPage,
  parameters: { layout: 'fullscreen' },
  beforeEach() {
    mocked(useMutation).mockImplementation(() =>
      Object.assign(() => Promise.reject(new Error(creationRefusal)), {
        withOptimisticUpdate: () => {
          throw new Error('Optimistic updates are not used by Campaign creation.')
        }
      })
    )
  }
} satisfies Meta<typeof StoryPage>
export default meta
type Story = StoryObj<typeof meta>

export const InAppShell: Story = {}

export const PublicChosen: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await userEvent.click(await canvas.findByRole('radio', { name: /Public/ }))
    await expect(canvas.getByRole('button', { name: 'Create and set up listing' })).toBeVisible()
  }
}

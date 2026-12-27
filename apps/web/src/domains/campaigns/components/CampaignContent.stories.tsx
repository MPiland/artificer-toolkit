import type { Meta, StoryObj } from '@storybook/tanstack-react'
import { Box } from '@mantine/core'
import { convexQuery } from '@convex-dev/react-query'
import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { usePaginatedQuery } from 'convex/react'
import { api } from '@artificer-toolkit/apis/convex/api'
import type { AuthoredSubjectKindDto } from '@artificer-toolkit/schema/api/content'
import { expect, mocked, userEvent, within } from 'storybook/test'
import { useContentCatalogue } from '#app/data/contentSnapshots/useContentCatalogue'
import { createCampaignDetail } from '../campaignDetail.fixtures'
import { CampaignContent } from './CampaignContent'

const me = '22222222-2222-4222-8222-222222222222'
const them = '77777777-7777-4777-8777-777777777777'
const owned: Partial<Record<AuthoredSubjectKindDto, Array<{ id: string; label: string }>>> = {
  SPELL: [
    { id: '33333333-3333-4333-8333-333333333301', label: 'Ashen Spark' },
    { id: '33333333-3333-4333-8333-333333333302', label: 'Cinder Veil' },
    { id: '33333333-3333-4333-8333-333333333303', label: 'Emberfall' }
  ],
  EQUIPMENT: [
    { id: '44444444-4444-4444-8444-444444444401', label: 'Ward Lantern' },
    { id: '44444444-4444-4444-8444-444444444402', label: 'Soot Cloak' }
  ],
  FEAT: [{ id: '55555555-5555-4555-8555-555555555501', label: 'Cinder Guard' }]
}
const timestamps = { createdAt: '2026-09-01T00:00:00.000Z', updatedAt: '2026-09-01T00:00:00.000Z' }
const campaign = createCampaignDetail({
  memberships: [
    {
      userId: them,
      username: 'Wren',
      role: 'PLAYER',
      accessStartedAt: timestamps.createdAt,
      acceptedAt: timestamps.createdAt,
      activeCharacter: {
        id: '88888888-8888-4888-8888-888888888888',
        publicId: 'tamsin',
        label: 'Tamsin',
        systemId: '00000000-0000-4000-8000-000000000001'
      },
      benchedCharacters: [],
      characterControllerUserIds: []
    }
  ]
})

function ContentStory() {
  const queryClient = useQueryClient()
  useState(() =>
    queryClient.setQueryData(
      convexQuery(api.campaigns.contentShares.keys, { campaignId: campaign.id }).queryKey,
      [
        { subjectKind: 'SPELL', subjectId: owned.SPELL?.[0]?.id, sharedBy: me },
        { subjectKind: 'SPELL', subjectId: owned.SPELL?.[1]?.id, sharedBy: me }
      ]
    )
  )
  return (
    <Box p='md'>
      <CampaignContent campaign={campaign} currentUserId={me} />
    </Box>
  )
}

const meta = {
  title: 'Domains/Campaigns/Content sharing',
  component: ContentStory,
  parameters: { layout: 'fullscreen' },
  beforeEach() {
    mocked(useContentCatalogue).mockImplementation(
      (kind) =>
        // The fixture supplies only the fields the sharing list reads.
        ({
          items: owned[kind as AuthoredSubjectKindDto] ?? [],
          isPending: false,
          isError: false
        }) as unknown as ReturnType<typeof useContentCatalogue>
    )
    mocked(usePaginatedQuery).mockReturnValue({
      isLoading: false,
      loadMore: () => undefined,
      status: 'Exhausted',
      results: [
        {
          subjectKind: 'FEAT',
          subjectId: owned.FEAT?.[0]?.id,
          document: { label: 'Wren’s Ember Oath' },
          sharedBy: them,
          ...timestamps
        }
      ]
    } as unknown as ReturnType<typeof usePaginatedQuery>)
  }
} satisfies Meta<typeof ContentStory>
export default meta
type Story = StoryObj<typeof meta>

/** Groups with shares start open; the others stay collapsed, each header counting its shares. */
export const Groups: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(await canvas.findByRole('button', { name: /Spell.*2 of 3 shared/ })).toBeVisible()
    await expect(canvas.getByRole('button', { name: /Equipment.*0 of 2 shared/ })).toBeVisible()
  }
}

export const PartlySharedGroupExpanded: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await userEvent.click(await canvas.findByRole('button', { name: /Equipment/ }))
    await expect(await canvas.findByRole('checkbox', { name: 'Ward Lantern' })).not.toBeChecked()
  }
}

/** Unticking content that Characters may use asks first. */
export const StopSharingDialog: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await userEvent.click(await canvas.findByRole('checkbox', { name: 'Ashen Spark' }))
    await expect(
      await within(canvasElement.ownerDocument.body).findByText('Stop sharing Ashen Spark?')
    ).toBeVisible()
  }
}

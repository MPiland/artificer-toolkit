import type { Meta, StoryObj } from '@storybook/tanstack-react'
import { SocialListingStatusNotice } from './SocialListingStatusNotice'

const meta = {
  title: 'Social/Listing/Status notice',
  component: SocialListingStatusNotice,
  tags: ['ai-generated', 'needs-work'],
  parameters: { layout: 'padded' }
} satisfies Meta<typeof SocialListingStatusNotice>

export default meta

type Story = StoryObj<typeof meta>

export const Draft: Story = { args: { status: 'DRAFT' } }
export const Open: Story = { args: { status: 'OPEN' } }
export const Closed: Story = { args: { status: 'CLOSED' } }

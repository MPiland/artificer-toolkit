import type { Meta, StoryObj } from '@storybook/tanstack-react'
import { MarketingFooter, MarketingHeader } from '../components'
import { MarketingLandingPage } from '../pages'

const meta = {
  title: 'Guest/Marketing',
  parameters: {
    layout: 'fullscreen'
  }
} satisfies Meta

export default meta

type Story = StoryObj<typeof meta>

export const Page: Story = {
  render: () => <MarketingLandingPage publicSignUpEnabled />
}

export const Header: Story = {
  render: () => <MarketingHeader publicSignUpEnabled />
}

export const Footer: Story = {
  render: () => <MarketingFooter />
}

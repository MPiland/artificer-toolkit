import type { Meta, StoryObj } from '@storybook/tanstack-react'
import { within } from 'storybook/test'
import { MarketingLandingPage, MarketingPage } from '../pages'
import { saveMarketingCapture } from './saveMarketingCapture'

// Review screenshots of the marketing page itself, at desktop and phone widths (RELEASE-9). The
// browser proof keeps them with the product captures; nothing is asserted beyond the page loading.
const meta = {
  title: 'Guest/Marketing/Page captures',
  parameters: { layout: 'fullscreen' },
  render: (_args, { name }) =>
    name.startsWith('Landing') ? (
      <MarketingLandingPage publicSignUpEnabled />
    ) : (
      <MarketingPage
        publicSignUpEnabled
        heroVariant={name.startsWith('Spells') ? 'spells' : 'homebrew'}
      />
    )
} satisfies Meta

export default meta

type Story = StoryObj<typeof meta>

const pageLoaded = async (canvasElement: HTMLElement) => {
  await within(canvasElement).findByRole('heading', { level: 1 })
  await Promise.all(
    [...canvasElement.querySelectorAll('img')].map((image) => image.decode().catch(() => null))
  )
}

// The landing page reveals sections as they enter the viewport, so a full page capture first
// scrolls through the page the way a reader does.
const scrollThroughPage = async (canvasElement: HTMLElement) => {
  for (const node of canvasElement.querySelectorAll('main section, main section *')) {
    node.scrollIntoView({ block: 'center' })
    await new Promise((resolve) => setTimeout(resolve, 20))
  }
  await new Promise((resolve) => setTimeout(resolve, 600))
}

export const Desktop: Story = {
  play: async ({ canvasElement }) => {
    await pageLoaded(canvasElement)
    await saveMarketingCapture('comp-d-1440', { width: 1440, height: 'page' })
  }
}

export const Phone: Story = {
  play: async ({ canvasElement }) => {
    await pageLoaded(canvasElement)
    await saveMarketingCapture('comp-d-375', { width: 375, height: 'page' })
  }
}

export const SpellsDesktop: Story = {
  play: async ({ canvasElement }) => {
    await pageLoaded(canvasElement)
    await saveMarketingCapture('comp-e-1440', { width: 1440, height: 'page' })
  }
}

export const SpellsPhone: Story = {
  play: async ({ canvasElement }) => {
    await pageLoaded(canvasElement)
    await saveMarketingCapture('comp-e-375', { width: 375, height: 'page' })
  }
}

export const LandingDesktop: Story = {
  play: async ({ canvasElement }) => {
    await pageLoaded(canvasElement)
    await scrollThroughPage(canvasElement)
    await saveMarketingCapture('comp-f-1440', { width: 1440, height: 'page' })
  }
}

export const LandingPhone: Story = {
  play: async ({ canvasElement }) => {
    await pageLoaded(canvasElement)
    await scrollThroughPage(canvasElement)
    await saveMarketingCapture('comp-f-375', { width: 375, height: 'page' })
  }
}

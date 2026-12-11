import type { Meta, StoryObj } from '@storybook/tanstack-react'
import { within } from 'storybook/test'
import { MarketingLandingPage } from '../pages'
import { saveMarketingCapture } from './saveMarketingCapture'

// Review screenshots of the landing page itself at its four reviewed widths (RELEASE-9). The
// browser proof keeps them with the product captures; nothing is asserted beyond the page loading.
const meta = {
  title: 'Guest/Marketing/Page captures',
  parameters: { layout: 'fullscreen' },
  render: () => <MarketingLandingPage publicSignUpEnabled />
} satisfies Meta

export default meta

type Story = StoryObj<typeof meta>

const pageLoaded = async (canvasElement: HTMLElement) => {
  await within(canvasElement).findByRole('heading', { level: 1 })
  // A lazy image below the fold never decodes until it is near the viewport, so all of them load now.
  const images = [...canvasElement.querySelectorAll('img')]
  for (const image of images) image.loading = 'eager'
  await Promise.all(images.map((image) => image.decode().catch(() => null)))
}

// The page reveals sections as they enter the viewport, so a full page capture first scrolls
// through the page the way a reader does.
const scrollThroughPage = async (canvasElement: HTMLElement) => {
  for (const node of canvasElement.querySelectorAll('main section, main section *')) {
    node.scrollIntoView({ block: 'center' })
    await new Promise((resolve) => setTimeout(resolve, 20))
  }
  await new Promise((resolve) => setTimeout(resolve, 600))
}

const capturesAt =
  (name: string, width: number): Story['play'] =>
  async ({ canvasElement }) => {
    await pageLoaded(canvasElement)
    await scrollThroughPage(canvasElement)
    await saveMarketingCapture(name, { width, height: 'page' })
  }

export const Desktop: Story = { play: capturesAt('landing-1440', 1440) }

export const TabletLandscape: Story = { play: capturesAt('landing-1024', 1024) }

export const TabletPortrait: Story = { play: capturesAt('landing-768', 768) }

export const Phone: Story = { play: capturesAt('landing-375', 375) }

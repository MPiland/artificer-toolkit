import type { Meta, StoryObj } from '@storybook/tanstack-react'
import { useQuery } from 'convex/react'
import { api } from '@artificer-toolkit/apis/convex/api'
import { expect, userEvent, waitFor, within } from 'storybook/test'
import { latestEncounter, liveFramesReceived } from '#app/test/storybook/storyLiveSession'
import { CampaignTabletopWindow } from '#domains/campaigns/vtt/CampaignTabletopWindow'
import { SeededCampaign } from '#domains/campaigns/stories/SeededCampaign'
import {
  MARKETING_SCENARIO,
  type StoryAccountKey
} from '../../../../apis/tests/developmentReviewDataScenarios'
import { saveMarketingCapture } from './saveMarketingCapture'

const roomJoinTimeoutMs = 30_000

function MarketingTabletop() {
  const session = useQuery(api.account.session, {})
  return (
    <SeededCampaign campaign={{ name: MARKETING_SCENARIO.campaign }}>
      {(detail) =>
        session?.user ? (
          <div data-campaign-id={detail.id} data-testid='seeded-campaign'>
            <CampaignTabletopWindow campaignId={detail.id} currentUserId={session.user.userId} />
          </div>
        ) : null
      }
    </SeededCampaign>
  )
}

// The marketing captures of the live table (D218): the dedicated marketing Campaign's Scene on its
// real map, with its Encounter running, as the GM sees it. Client writes are spies, never sent.
const meta = {
  title: 'Guest/Marketing/Product captures/Tabletop',
  component: MarketingTabletop,
  parameters: { layout: 'fullscreen', storyAccount: 'marketingGm' satisfies StoryAccountKey }
} satisfies Meta<typeof MarketingTabletop>

export default meta

type Story = StoryObj<typeof meta>

/** Waits until the room has synced, its map has loaded and the connection light is lit. */
async function settledTable(canvasElement: HTMLElement) {
  const page = within(canvasElement.ownerDocument.body)
  const seeded = await page.findByTestId('seeded-campaign', undefined, {
    timeout: roomJoinTimeoutMs
  })
  await page.findByRole(
    'region',
    { name: `Live scene: ${MARKETING_SCENARIO.campaign} map` },
    { timeout: roomJoinTimeoutMs }
  )
  await waitFor(
    () =>
      expect(liveFramesReceived()).toEqual(
        expect.arrayContaining([
          { type: 'TRANSIENT_READY', campaignId: seeded.dataset.campaignId },
          expect.objectContaining({ type: 'STATE_SYNC' })
        ])
      ),
    { timeout: roomJoinTimeoutMs }
  )
  await page.findByText('Scene map ready.', undefined, { timeout: roomJoinTimeoutMs })
  const tabletop = page.getByRole('region', { name: /^Live scene:/ })
  await waitFor(() => expect(tabletop.querySelector('[data-connected]')).not.toBeNull(), {
    timeout: roomJoinTimeoutMs
  })
  // The camera opens far out on a large map, so fit it to the view the way a GM would.
  await userEvent.click(page.getByRole('button', { name: 'Fit map to view' }))
  await new Promise((resolve) => setTimeout(resolve, 800))
  return page
}

const stage = 'section[aria-label^="Live scene"]'
const toolbar = '[role="toolbar"]'
const header = `${stage} > div:first-child`
// With the header and the tool rail gone, the map takes the stage's whole row and column; left in
// their grid tracks it would shrink into the rail's 3.25rem column.
const layout = `${stage}{grid-template-rows:minmax(0,1fr) !important}${stage} > div:last-child{grid-template-columns:minmax(0,1fr) !important}`
const diceButton = '[aria-label="Open manual dice roller"]'
const overlayPills = `${stage} div:has(> canvas) > :not(canvas)`
const toolbarless = { collapse: [toolbar, header], layout }
// The tool rail stays; only the stage header goes, so the map takes the stage's whole row.
const railLayout = `${stage}{grid-template-rows:minmax(0,1fr) !important}`
// The window's own header (campaign name, GM badge, Show control), kept in place so the stage keeps its row.
const windowHeader = '[data-testid="seeded-campaign"] > div > header'

/** The hero: the map and its tokens alone, without the toolbar, the header or the overlay pills. */
export const HeroTable: Story = {
  play: async ({ canvasElement }) => {
    await settledTable(canvasElement)
    await saveMarketingCapture(
      'hero-table',
      { width: 1440, height: 900 },
      {
        ...toolbarless,
        hide: [overlayPills, diceButton],
        element: `${stage} canvas`
      }
    )
  }
}

/** The table's own section: the stage with its left tool rail, so it differs from the hero's bare map. */
export const LiveTable: Story = {
  play: async ({ canvasElement }) => {
    await settledTable(canvasElement)
    await saveMarketingCapture(
      'live-table',
      { width: 1280, height: 800 },
      { collapse: [header], layout: railLayout, hide: [overlayPills, diceButton], element: stage }
    )
  }
}

export const TurnOrder: Story = {
  play: async ({ canvasElement }) => {
    const page = await settledTable(canvasElement)
    await userEvent.click(page.getByRole('button', { name: 'Open turn order' }))
    const drawer = within(await page.findByRole('dialog', { name: 'Turn order' }))
    const { name, round, actors } = latestEncounter()
    await expect(drawer.getAllByText(name).length).toBeGreaterThan(0)
    await waitFor(() => expect(drawer.getByText(`Round ${round}`)).toBeVisible())
    for (const { label } of actors)
      await expect(drawer.getAllByText(label).length).toBeGreaterThan(0)
    await saveMarketingCapture(
      'encounter-turn-order',
      { width: 1280, height: 800 },
      {
        ...toolbarless,
        hide: ['.mantine-Drawer-overlay', '.mantine-Tooltip-tooltip', diceButton, windowHeader]
      }
    )
  }
}

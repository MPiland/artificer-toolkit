import type { Meta, StoryObj } from '@storybook/tanstack-react'
import { useQuery } from 'convex/react'
import { api } from '@artificer-toolkit/apis/convex/api'
import { userEvent, within } from 'storybook/test'
import { CampaignDetailPage } from '#domains/campaigns/CampaignDetailPage'
import { SeededCampaign } from '#domains/campaigns/stories/SeededCampaign'
import {
  MARKETING_NOTES,
  MARKETING_SCENARIO,
  type StoryAccountKey
} from '../../../../apis/tests/developmentReviewDataScenarios'
import { MarketingAppFrame } from './MarketingAppFrame'
import { marketingGmEmail, marketingPlayerEmail } from './marketingAccounts'
import { saveMarketingCapture } from './saveMarketingCapture'

const loadTimeout = 30_000

function MarketingCampaign({ email }: { email: string }) {
  const session = useQuery(api.account.session, {})
  return (
    <MarketingAppFrame email={email}>
      <SeededCampaign campaign={{ name: MARKETING_SCENARIO.campaign }}>
        {(detail) =>
          session?.user ? (
            <CampaignDetailPage campaignId={detail.id} currentUserId={session.user.userId} />
          ) : null
        }
      </SeededCampaign>
    </MarketingAppFrame>
  )
}

// The marketing captures of the Campaign page: its shared notes on a phone and a desktop, and the
// table chat on a desktop. The Campaign is the seeded Ashen Road. Notes show as a player reads them,\n// since the author of a note sees an editor instead (RELEASE-9).
const meta = {
  title: 'Guest/Marketing/Product captures/Campaign',
  component: MarketingCampaign,
  parameters: { layout: 'fullscreen', storyAccount: 'marketingGm' satisfies StoryAccountKey },
  args: { email: marketingGmEmail }
} satisfies Meta<typeof MarketingCampaign>

export default meta

type Story = StoryObj<typeof meta>

/** Opens the Notes tab at the story's default width, so a later resize keeps it open. */
async function openNotes(canvasElement: HTMLElement) {
  const page = within(canvasElement.ownerDocument.body)
  await userEvent.click(await page.findByRole('tab', { name: 'Notes' }, { timeout: loadTimeout }))
  await page.findByText(MARKETING_NOTES[0].title, undefined, { timeout: loadTimeout })
}

export const NotesDesktop: Story = {
  parameters: { storyAccount: 'marketingCaster' satisfies StoryAccountKey },
  args: { email: marketingPlayerEmail },
  play: async ({ canvasElement }) => {
    await openNotes(canvasElement)
    await saveMarketingCapture('notes-desktop', { width: 1280, height: 800 })
  }
}

export const NotesPhone: Story = {
  ...NotesDesktop,
  play: async ({ canvasElement }) => {
    await openNotes(canvasElement)
    await saveMarketingCapture('notes-phone', { width: 390, height: 844 })
  }
}

export const ChatDesktop: Story = {
  play: async ({ canvasElement }) => {
    const page = within(canvasElement.ownerDocument.body)
    await userEvent.click(
      await page.findByRole('button', { name: 'Open Campaign chat' }, { timeout: loadTimeout })
    )
    const chat = within(await page.findByRole('dialog', undefined, { timeout: loadTimeout }))
    const message = await chat.findByText(/Emberburst scorched/, undefined, {
      timeout: loadTimeout
    })
    message.scrollIntoView({ block: 'center' })
    await saveMarketingCapture(
      'chat-desktop',
      { width: 1280, height: 800 },
      { hide: ['.mantine-Drawer-overlay', '.mantine-Tooltip-tooltip'] }
    )
  }
}

import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { getFunctionName } from 'convex/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from '@artificer-toolkit/apis/convex/api'
import { renderWithAppProviders } from '#test/renderWithAppProviders'
import { createTabletopCampaign } from '../vtt/CampaignTabletop.stories.fixtures'
import { CampaignClockEditor } from './CampaignClock/CampaignClockEditor'
import { CampaignSocialPost } from './CampaignSocialPost'

const mocks = vi.hoisted(() => ({
  navigate: vi.fn(),
  query: vi.fn(),
  listing: { data: undefined as { listingPublicId: string | null } | undefined, isPending: false }
}))

vi.mock('@tanstack/react-router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@tanstack/react-router')>()),
  useNavigate: () => mocks.navigate
}))
vi.mock('@convex-dev/react-query', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@convex-dev/react-query')>()),
  convexQuery: (reference: Parameters<typeof getFunctionName>[0], args: unknown) => ({
    queryKey: [getFunctionName(reference), args]
  })
}))
vi.mock('@tanstack/react-query', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@tanstack/react-query')>()),
  useQuery: (query: { queryKey: unknown[] }) => {
    mocks.query(query.queryKey)
    return mocks.listing
  }
}))

const campaignId = '11111111-1111-4111-8111-111111111111'
const listingPublicId = '22222222-2222-4222-8222-222222222222'

describe('Post to Social Hub (SOCIAL-1.8)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.listing = { data: undefined, isPending: false }
  })

  it('opens the listing form with this Campaign chosen when it has no listing', async () => {
    const user = userEvent.setup()
    mocks.listing = { data: { listingPublicId: null }, isPending: false }
    renderWithAppProviders(<CampaignSocialPost campaignId={campaignId} />)
    expect(mocks.query).toHaveBeenCalledWith([
      getFunctionName(api.social.listings.getForCampaign),
      { campaignId }
    ])
    await user.click(screen.getByRole('button', { name: 'Post to Social Hub' }))
    expect(mocks.navigate).toHaveBeenCalledWith({
      search: { campaignId },
      to: '/social/hosting/new'
    })
  })

  it('is sized like the Set time button beside it in the Campaign header (CAMPAIGN-9.1)', () => {
    mocks.listing = { data: { listingPublicId: null }, isPending: false }
    renderWithAppProviders(
      <>
        <CampaignSocialPost campaignId={campaignId} />
        <CampaignClockEditor campaign={createTabletopCampaign('OWNER')} clock={null} />
      </>
    )
    expect(screen.getByRole('button', { name: 'Set time' })).toHaveAttribute(
      'data-size',
      screen.getByRole('button', { name: 'Post to Social Hub' }).getAttribute('data-size')
    )
  })

  it('opens the existing listing instead of a second one', async () => {
    const user = userEvent.setup()
    mocks.listing = { data: { listingPublicId }, isPending: false }
    renderWithAppProviders(<CampaignSocialPost campaignId={campaignId} />)
    await user.click(screen.getByRole('button', { name: 'Post to Social Hub' }))
    expect(mocks.navigate).toHaveBeenCalledWith({
      params: { listingPublicId },
      search: { section: 'listing' },
      to: '/social/hosting/$listingPublicId/edit'
    })
  })
})

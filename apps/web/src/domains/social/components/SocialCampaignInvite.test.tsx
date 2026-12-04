import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { getFunctionName } from 'convex/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from '@artificer-toolkit/apis/convex/api'
import { renderWithAppProviders } from '#test/renderWithAppProviders'
import { createCampaignDetail } from '#domains/campaigns/campaignDetail.fixtures'
import { SocialCampaignInvite } from './SocialCampaignInvite'

const mocks = vi.hoisted(() => ({
  page: { results: [] as unknown[], status: 'Exhausted', loadMore: vi.fn() },
  paginatedQuery: vi.fn(),
  byUsername: vi.fn(),
  byEmail: vi.fn()
}))

vi.mock('convex/react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('convex/react')>()),
  usePaginatedQuery: (...args: unknown[]) => {
    mocks.paginatedQuery(...args)
    return mocks.page
  },
  useMutation: (reference: Parameters<typeof getFunctionName>[0]) =>
    getFunctionName(reference) === getFunctionName(api.social.invitations.createForEmail)
      ? mocks.byEmail
      : mocks.byUsername
}))

const hosted = createCampaignDetail({ id: '44444444-4444-4444-8444-444444444444', name: 'Ash' })
const alsoHosted = createCampaignDetail({
  id: '77777777-7777-4777-8777-777777777777',
  name: 'Second table'
})
const archived = createCampaignDetail({
  id: '55555555-5555-4555-8555-555555555555',
  name: 'Old road',
  status: 'ARCHIVED'
})
const joined = createCampaignDetail({
  id: '66666666-6666-4666-8666-666666666666',
  name: 'Their table',
  role: 'PLAYER'
})

describe('Social Hub Invite player (SOCIAL-1.7)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.page.status = 'Exhausted'
    mocks.byUsername.mockResolvedValue({})
  })

  it('picks one of the GM’s active Campaigns and invites a username into it', async () => {
    const user = userEvent.setup()
    mocks.page.results = [joined, archived, hosted, alsoHosted]
    renderWithAppProviders(<SocialCampaignInvite />)
    expect(mocks.paginatedQuery).toHaveBeenCalledWith(
      api.campaigns.queries.list,
      {},
      {
        initialNumItems: 8
      }
    )
    await user.click(screen.getByRole('button', { name: 'Invite player' }))
    await user.click(await screen.findByRole('combobox', { name: 'Campaign' }))
    // Only Campaigns the GM can still run are offered.
    expect((await screen.findAllByRole('option')).map((option) => option.textContent)).toEqual([
      'Ash',
      'Second table'
    ])
    await user.click(screen.getByRole('option', { name: 'Ash' }))
    await user.type(screen.getByRole('textbox', { name: 'Email or username' }), 'AshPlayer')
    await user.click(screen.getByRole('button', { name: 'Send invitation' }))
    await waitFor(() =>
      expect(mocks.byUsername).toHaveBeenCalledWith({
        target: { kind: 'CAMPAIGN', campaignId: hosted.id },
        username: 'AshPlayer'
      })
    )
  })

  it('names the GM’s only active Campaign instead of asking them to pick it', async () => {
    const user = userEvent.setup()
    mocks.page.results = [joined, hosted]
    renderWithAppProviders(<SocialCampaignInvite />)
    await user.click(screen.getByRole('button', { name: 'Invite player' }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText('Invite to Ash')).toBeVisible()
    expect(within(dialog).queryByRole('combobox', { name: 'Campaign' })).not.toBeInTheDocument()
    await user.type(within(dialog).getByRole('textbox', { name: 'Email or username' }), 'AshPlayer')
    await user.click(within(dialog).getByRole('button', { name: 'Send invitation' }))
    await waitFor(() =>
      expect(mocks.byUsername).toHaveBeenCalledWith({
        target: { kind: 'CAMPAIGN', campaignId: hosted.id },
        username: 'AshPlayer'
      })
    )
  })

  it('loads more Campaigns from inside the picker', async () => {
    const user = userEvent.setup()
    mocks.page.results = [hosted]
    mocks.page.status = 'CanLoadMore'
    renderWithAppProviders(<SocialCampaignInvite />)
    await user.click(screen.getByRole('button', { name: 'Invite player' }))
    await user.click(await screen.findByRole('button', { name: 'Load more Campaigns' }))
    expect(mocks.page.loadMore).toHaveBeenCalledWith(8)
  })

  it('explains the disabled action when the GM has no active Campaign', async () => {
    const user = userEvent.setup()
    mocks.page.results = [joined, archived]
    renderWithAppProviders(<SocialCampaignInvite />)
    expect(screen.getByRole('button', { name: 'Invite player' })).toBeDisabled()
    expect(screen.getByText('No active Campaign')).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'About No active Campaign' }))
    expect(await screen.findByText(/Create a Campaign to invite players/)).toBeVisible()
  })
})

import { notifications } from '@mantine/notifications'
import { fireEvent, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { getFunctionName } from 'convex/server'
import { ConvexError } from 'convex/values'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from '@artificer-toolkit/apis/convex/api'
import { renderWithAppProviders } from '#test/renderWithAppProviders'
import { listingInvite } from '../socialInviteModel'
import { SocialInviteDialog } from './SocialInviteDialog'

const campaignIds = [
  '22222222-2222-4222-8222-222222222222',
  '33333333-3333-4333-8333-333333333333'
] as const

const mocks = vi.hoisted(() => ({
  useMutation: vi.fn(),
  byUsername: vi.fn(),
  byEmail: vi.fn()
}))

vi.mock('convex/react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('convex/react')>()),
  useMutation: mocks.useMutation
}))

const listing = {
  listingPublicId: '11111111-1111-4111-8111-111111111111',
  version: 3,
  status: 'OPEN' as const,
  moderationStatus: 'VISIBLE' as const,
  title: 'Storm table'
}
const target = {
  target: { kind: 'LISTING', listingPublicId: listing.listingPublicId, expectedListingVersion: 3 }
}

async function send(recipient: string) {
  renderWithAppProviders(<SocialInviteDialog {...listingInvite(listing)} />)
  fireEvent.click(screen.getByRole('button', { name: 'Invite player' }))
  fireEvent.change(await screen.findByRole('textbox', { name: 'Email or username' }), {
    target: { value: recipient }
  })
  fireEvent.click(screen.getByRole('button', { name: 'Send invitation' }))
}

describe('SocialInviteDialog', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.useMutation.mockImplementation((reference) =>
      getFunctionName(reference) === getFunctionName(api.social.invitations.createForEmail)
        ? mocks.byEmail
        : mocks.byUsername
    )
    mocks.byUsername.mockResolvedValue({})
    mocks.byEmail.mockResolvedValue(null)
    vi.spyOn(notifications, 'show').mockReturnValue('invite-notification')
  })

  it('sends a trimmed username as a username invitation', async () => {
    await send('  StormPlayer ')
    await waitFor(() =>
      expect(notifications.show).toHaveBeenCalledWith({
        color: 'green',
        message: 'Invitation added to the player inbox.'
      })
    )
    expect(mocks.byUsername).toHaveBeenCalledWith({ ...target, username: 'StormPlayer' })
    expect(mocks.byEmail).not.toHaveBeenCalled()
  })

  it('sends an address as an email invitation with a confirmation that reveals nothing about it', async () => {
    await send(' storm@example.invalid ')
    await waitFor(() =>
      expect(notifications.show).toHaveBeenCalledWith({
        color: 'green',
        message: "Invitation sent. They'll find it in their Social Hub inbox after signing in."
      })
    )
    expect(mocks.byEmail).toHaveBeenCalledWith({ ...target, email: 'storm@example.invalid' })
    expect(mocks.byUsername).not.toHaveBeenCalled()
  })

  it('shows a refusal message and keeps what was typed', async () => {
    const message = 'No account has that username. Check the spelling, or invite them by email.'
    mocks.byUsername.mockRejectedValue(
      new ConvexError({ code: 'DOMAIN_REJECTED', reason: 'SOCIAL_REFUSED', message })
    )
    await send('Nobody')
    expect(await screen.findByText(message)).toBeVisible()
    await waitFor(() =>
      expect(screen.getByRole('textbox', { name: 'Email or username' })).toHaveValue('Nobody')
    )
  })

  it('explains invitations behind a help icon', async () => {
    renderWithAppProviders(<SocialInviteDialog {...listingInvite(listing)} />)
    fireEvent.click(screen.getByRole('button', { name: 'Invite player' }))
    fireEvent.click(await screen.findByRole('button', { name: 'About invitations' }))
    expect(await screen.findByText(/For privacy, you won't see which/)).toBeVisible()
  })

  // SOCIAL-1.10: the GM is never left with a silently disabled Invite player button.
  it.each([
    ['DRAFT', 'VISIBLE', 'Draft listing', /Open it with Save and open on the Listing tab/],
    ['CLOSED', 'VISIBLE', 'Closed listing', /use Return to draft, then Save and open/],
    ['OPEN', 'HIDDEN', 'Hidden listing', /Moderation has hidden this listing/]
  ] as const)(
    'says why a %s (%s) listing cannot invite and how to change that',
    async (status, moderationStatus, label, help) => {
      renderWithAppProviders(
        <SocialInviteDialog {...listingInvite({ ...listing, status, moderationStatus })} />
      )
      expect(screen.getByRole('button', { name: 'Invite player' })).toBeDisabled()
      expect(screen.getByText(label)).toBeVisible()
      fireEvent.click(screen.getByRole('button', { name: `About ${label}` }))
      expect(await screen.findByText(help)).toBeVisible()
      expect(screen.getByText(/use Invite player in the Campaign Party/)).toBeVisible()
    }
  )

  it('makes the GM choose a Campaign when there is more than one, and invites into it', async () => {
    renderWithAppProviders(
      <SocialInviteDialog
        destinations={[
          { name: 'Storm table', target: { kind: 'CAMPAIGN', campaignId: campaignIds[0] } },
          { name: 'Ash table', target: { kind: 'CAMPAIGN', campaignId: campaignIds[1] } }
        ]}
      />
    )
    fireEvent.click(screen.getByRole('button', { name: 'Invite player' }))
    fireEvent.change(await screen.findByRole('textbox', { name: 'Email or username' }), {
      target: { value: 'AshPlayer' }
    })
    expect(screen.getByRole('button', { name: 'Send invitation' })).toBeDisabled()
    const user = userEvent.setup()
    await user.click(screen.getByRole('combobox', { name: 'Campaign' }))
    await user.click(await screen.findByRole('option', { name: 'Ash table' }))
    fireEvent.click(screen.getByRole('button', { name: 'Send invitation' }))
    await waitFor(() =>
      expect(mocks.byUsername).toHaveBeenCalledWith({
        target: { kind: 'CAMPAIGN', campaignId: campaignIds[1] },
        username: 'AshPlayer'
      })
    )
  })
})

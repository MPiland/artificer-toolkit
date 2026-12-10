import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { StrictMode } from 'react'
import { renderToString } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { UpdatePasswordPage } from './UpdatePasswordPage'

const mocks = vi.hoisted(() => ({
  clear: vi.fn(),
  invalidate: vi.fn(),
  fetch: vi.fn(),
  navigate: vi.fn(),
  result: { ok: true } as { ok: boolean }
}))

// Only the Better Auth HTTP transport is faked; the auth client's status check runs for real.
vi.mock('../betterAuthClient', () => ({
  betterAuthClient: { $fetch: mocks.fetch }
}))

vi.mock('@tanstack/react-query', () => ({
  useQueryClient: () => ({ clear: mocks.clear })
}))

vi.mock('@tanstack/react-router', () => ({
  useNavigate: () => mocks.navigate,
  useRouter: () => ({ invalidate: mocks.invalidate })
}))

vi.mock('../components/AuthPageShell', () => ({
  AuthPageShell: ({ title, children }: { title: string; children: React.ReactNode }) => (
    <>
      <h1>{title}</h1>
      {children}
    </>
  )
}))

vi.mock('../components/UpdatePasswordForm', () => ({
  UpdatePasswordForm: ({
    invitation,
    invitationCredentials,
    onSuccess
  }: {
    invitation: boolean
    invitationCredentials?: { email: string; token: string }
    onSuccess?: (result: { ok: boolean }) => Promise<void>
  }) => (
    <>
      <span data-testid='invitation-email'>{invitationCredentials?.email}</span>
      <button
        disabled={invitation && !invitationCredentials}
        onClick={() => void onSuccess?.(mocks.result)}
      >
        Complete registration
      </button>
    </>
  )
}))

vi.mock('./InviteLinkErrorPage', () => ({
  InviteLinkErrorPage: () => <p>This invitation is no longer valid</p>
}))

describe('UpdatePasswordPage invitation flow', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.navigate.mockResolvedValue(undefined)
    mocks.fetch.mockResolvedValue({ data: { redeemable: true }, error: null })
    window.history.replaceState({}, '', '/update-password?flow=invite')
  })

  it('server renders a link check, never the form or fragment credentials', () => {
    const token = 'a'.repeat(64)
    window.history.replaceState(
      {},
      '',
      `/update-password?flow=invite#email=player%40example.com&token=${token}`
    )
    const html = renderToString(<UpdatePasswordPage invitation />)

    expect(html).toContain('Complete your account')
    expect(html).toContain('Checking your invitation link')
    expect(html).not.toContain('Complete registration')
    expect(html).not.toContain(token)
    expect(html).not.toContain('player@example.com')
    expect(html).not.toContain('Preparing secure registration')
  })

  it('rejects an absent invitation fragment', async () => {
    render(
      <StrictMode>
        <UpdatePasswordPage invitation />
      </StrictMode>
    )

    expect(await screen.findByText('This invitation is no longer valid')).toBeInTheDocument()
  })

  it('rejects an invalid invitation fragment and removes it from the address bar', async () => {
    window.history.replaceState(
      {},
      '',
      '/update-password?flow=invite#email=player%40example.com&token=bad'
    )

    render(
      <StrictMode>
        <UpdatePasswordPage invitation />
      </StrictMode>
    )

    expect(await screen.findByText('This invitation is no longer valid')).toBeInTheDocument()
    expect(window.location.hash).toBe('')
  })

  it('says a used, expired or replaced invitation is no longer valid and never shows the form', async () => {
    // Regression (ACCOUNTS-17): a used link opened the registration form and let sign-up proceed.
    mocks.fetch.mockResolvedValue({ data: { redeemable: false }, error: null })
    const token = 'b'.repeat(64)
    window.history.replaceState(
      {},
      '',
      `/update-password?flow=invite#email=player%40example.com&token=${token}`
    )

    render(
      <StrictMode>
        <UpdatePasswordPage invitation />
      </StrictMode>
    )

    expect(screen.getByRole('status')).toHaveTextContent('Checking your invitation link')
    expect(screen.queryByRole('button', { name: 'Complete registration' })).not.toBeInTheDocument()
    expect(await screen.findByText('This invitation is no longer valid')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Complete registration' })).not.toBeInTheDocument()
    expect(mocks.fetch).toHaveBeenCalledExactlyOnceWith('/invitation/status', {
      method: 'POST',
      body: { email: 'player@example.com', token }
    })
    expect(window.location.hash).toBe('')
  })

  it('keeps valid credentials in memory, clears the fragment, and opens the signed-in home after redemption', async () => {
    const token = 'a'.repeat(64)
    window.history.replaceState(
      {},
      '',
      `/update-password?flow=invite#email=PLAYER%40example.com&token=${token}`
    )

    render(
      <StrictMode>
        <UpdatePasswordPage invitation />
      </StrictMode>
    )

    await waitFor(() =>
      expect(screen.getByTestId('invitation-email')).toHaveTextContent('player@example.com')
    )
    expect(window.location.hash).toBe('')

    const assign = vi.fn()
    vi.stubGlobal('location', { ...window.location, assign })
    try {
      fireEvent.click(screen.getByRole('button', { name: 'Complete registration' }))

      await waitFor(() => expect(assign).toHaveBeenCalledExactlyOnceWith('/home'))
      expect(mocks.clear).toHaveBeenCalledOnce()
      expect(mocks.navigate).not.toHaveBeenCalled()
      expect(mocks.invalidate).not.toHaveBeenCalled()
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it.each([
    { name: 'a password reset', invitation: false, result: { ok: true } },
    { name: 'an invitation whose sign-in failed', invitation: true, result: { ok: false } }
  ])('returns to sign in after $name', async ({ invitation, result }) => {
    window.history.replaceState(
      {},
      '',
      `/update-password?flow=invite#email=player%40example.com&token=${'a'.repeat(64)}`
    )
    mocks.result = result
    const assign = vi.fn()
    vi.stubGlobal('location', { ...window.location, assign })

    try {
      render(<UpdatePasswordPage invitation={invitation} />)
      const submit = await screen.findByRole('button', { name: 'Complete registration' })
      await waitFor(() => expect(submit).toBeEnabled())
      fireEvent.click(submit)

      await waitFor(() => expect(mocks.navigate).toHaveBeenCalledWith({ to: '/sign-in' }))
      expect(assign).not.toHaveBeenCalled()
      expect(mocks.clear).not.toHaveBeenCalled()
    } finally {
      mocks.result = { ok: true }
      vi.unstubAllGlobals()
    }
  })
})

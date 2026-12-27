import { fireEvent, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderWithAppProviders } from '#test/renderWithAppProviders'
import { VerifyPasswordResetPage } from './pages/VerifyPasswordResetPage'

// Real page, forms and Better Auth client; only the network and the document load are faked.
const email = 'player@example.com'
const password = 'New-password-123'

describe('resetting a forgotten password', () => {
  const assign = vi.fn()
  const requests: { path: string; body: unknown }[] = []
  let signInStatus = 200

  beforeEach(() => {
    assign.mockReset()
    requests.length = 0
    window.history.replaceState(null, '', '/verify-password-reset')
    vi.stubGlobal('location', { ...window.location, assign })
    vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = new Request(input, init)
      const path = new URL(request.url).pathname.replace(/^\/api\/auth/, '')
      requests.push({ path, body: await request.json().catch(() => null) })
      return path === '/sign-in/email'
        ? Response.json({ token: 'session-token', user: { email } }, { status: signInStatus })
        : Response.json({ success: true })
    })
  })
  afterEach(() => vi.unstubAllGlobals())

  async function resetPassword() {
    renderWithAppProviders(<VerifyPasswordResetPage initialEmail={email} />)
    fireEvent.paste(await screen.findByRole('textbox', { name: 'Verification code digit 1' }), {
      clipboardData: { getData: () => '123456' }
    })
    fireEvent.change(await screen.findByLabelText(/new password/i, { selector: 'input' }), {
      target: { value: password }
    })
    fireEvent.change(screen.getByLabelText(/confirm password/i, { selector: 'input' }), {
      target: { value: password }
    })
    fireEvent.click(screen.getByRole('button', { name: 'Update password' }))
  }

  it('names the step the reader is on', async () => {
    renderWithAppProviders(<VerifyPasswordResetPage initialEmail={email} />)
    expect(screen.getByRole('heading', { name: 'Verify your reset code' })).toBeVisible()
    fireEvent.paste(await screen.findByRole('textbox', { name: 'Verification code digit 1' }), {
      clipboardData: { getData: () => '123456' }
    })
    expect(await screen.findByRole('heading', { name: 'Set a new password' })).toBeVisible()
  })

  it('signs in with the new password and opens the signed-in home', async () => {
    signInStatus = 200
    await resetPassword()

    await waitFor(() => expect(assign).toHaveBeenCalledExactlyOnceWith('/home'))
    expect(requests.slice(-2)).toEqual([
      { path: '/email-otp/reset-password', body: { email, otp: '123456', password } },
      { path: '/sign-in/email', body: { email, password } }
    ])
  })

  it('leaves the reset in place and does not open the app when signing in fails', async () => {
    signInStatus = 429
    await resetPassword()

    // Back at the start: the page dropped the used code and handed over to the sign-in route.
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Update password' })).not.toBeInTheDocument()
    )
    expect(requests.at(-1)?.path).toBe('/sign-in/email')
    expect(assign).not.toHaveBeenCalled()
  })
})

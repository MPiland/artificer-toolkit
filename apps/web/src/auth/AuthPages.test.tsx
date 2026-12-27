import { screen } from '@testing-library/react'
import { renderWithAppProviders } from '#test/renderWithAppProviders'
import {
  AuthConfirmedPage,
  InviteLinkErrorPage,
  SignUpPage,
  VerifyPasswordResetPage
} from './pages'

describe('SignUpPage', () => {
  it('renders the existing registration form when public sign-up is enabled', () => {
    renderWithAppProviders(<SignUpPage publicSignUpEnabled />, {
      initialPath: '/sign-up'
    })

    expect(screen.getByRole('button', { name: 'Create account' })).toBeInTheDocument()
  })

  it('renders an invite-only state instead of the registration form by default', () => {
    renderWithAppProviders(<SignUpPage />, { initialPath: '/sign-up' })

    expect(
      screen.getByRole('heading', { name: 'Access is currently invite-only' })
    ).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Create account' })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Already have an account? Sign in.' })).toHaveAttribute(
      'href',
      '/sign-in'
    )
  })

  it('renders a recovery state for unavailable invitation links', () => {
    renderWithAppProviders(<InviteLinkErrorPage />, {
      initialPath: '/auth/confirmed'
    })

    expect(
      screen.getByRole('heading', {
        name: 'This invitation is no longer valid'
      })
    ).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/sign-in')
  })
})

describe('VerifyPasswordResetPage', () => {
  it('keeps the requested email after the page removes it from the address', async () => {
    const view = renderWithAppProviders(
      <VerifyPasswordResetPage initialEmail='player@example.com' />,
      { initialPath: '/verify-password-reset?email=player%40example.com' }
    )
    await screen.findByText(/sent to player@example\.com/)

    // The page strips `email` from the URL, so the route's search no longer carries it.
    view.rerender(<VerifyPasswordResetPage />)

    expect(screen.getByText(/sent to player@example\.com/)).toBeInTheDocument()
    expect(screen.queryByRole('textbox', { name: 'Email address' })).not.toBeInTheDocument()
  })

  it('still knows the email after a reload, without it in the address', async () => {
    window.history.replaceState(null, '', '/verify-password-reset?email=player%40example.com')
    const firstLoad = renderWithAppProviders(
      <VerifyPasswordResetPage initialEmail='player@example.com' />
    )
    await screen.findByText(/sent to player@example\.com/)
    expect(window.location.href).not.toContain('player')

    // A reload builds the page again from the cleaned address; only the history entry survives.
    firstLoad.unmount()
    renderWithAppProviders(<VerifyPasswordResetPage />)

    expect(await screen.findByText(/sent to player@example\.com/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Send another code' })).toBeInTheDocument()
    expect(screen.queryByRole('textbox', { name: 'Email address' })).not.toBeInTheDocument()
    window.history.replaceState(null, '', '/')
  })
})

describe('AuthConfirmedPage', () => {
  it.each([false, true])(
    'renders the verification outcome without authenticating: %s',
    (verificationFailed) => {
      renderWithAppProviders(<AuthConfirmedPage verificationFailed={verificationFailed} />, {
        initialPath: '/auth/confirmed'
      })
      expect(
        screen.getByRole('heading', {
          name: verificationFailed
            ? 'This confirmation link is unavailable'
            : 'Your account is confirmed.'
        })
      ).toBeInTheDocument()
      expect(screen.getByRole('link', { name: 'Continue to sign in' })).toHaveAttribute(
        'href',
        '/sign-in'
      )
      if (verificationFailed)
        expect(screen.getByText(/request a new confirmation link/)).toBeInTheDocument()
    }
  )
})

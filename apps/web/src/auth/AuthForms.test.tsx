import { MantineProvider } from '@mantine/core'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { ReactElement } from 'react'
import { renderToString } from 'react-dom/server'
import { resolver, theme } from '#css/theme'
import {
  ResetPasswordForm,
  SignInForm,
  SignUpForm,
  UpdatePasswordForm,
  VerifyPasswordResetForm
} from './components'
import { passwordRuleUnmet } from './auth.css'
import type { AuthClient, AuthResult } from './authClient'

function renderAuthForm(ui: ReactElement) {
  return render(
    <MantineProvider theme={theme} cssVariablesResolver={resolver} defaultColorScheme='dark'>
      {ui}
    </MantineProvider>
  )
}

function createAuthClient(overrides: Partial<AuthClient> = {}): AuthClient {
  return {
    isInvitationRedeemable: async () => true,
    completeInvitation: async () => ({ ok: true }),
    signIn: async () => ({ ok: true }),
    signUp: async () => ({ ok: true }),
    requestPasswordReset: async () => ({ ok: true }),
    verifyPasswordRecovery: async () => ({ ok: true }),
    resetPassword: async () => ({ ok: true }),
    signOut: async () => ({ ok: true }),
    ...overrides
  }
}

describe('AuthForms', () => {
  it('blocks recovery controls before hydration can attach their API handlers', () => {
    for (const form of [
      <ResetPasswordForm />,
      <VerifyPasswordResetForm />,
      <UpdatePasswordForm />
    ]) {
      const container = document.createElement('div')
      container.innerHTML = renderToString(
        <MantineProvider theme={theme} cssVariablesResolver={resolver} defaultColorScheme='dark'>
          {form}
        </MantineProvider>
      )
      expect(container.querySelector('button[type="submit"]')).toBeDisabled()
      for (const input of container.querySelectorAll(
        'input[name="email"], input[name="token"]:not([type="hidden"])'
      )) {
        expect(input).toBeDisabled()
      }
    }
  })

  it('preserves fields typed before hydration and blocks registration until credentials are read', async () => {
    const completeInvitation = vi.fn(async () => ({ ok: true }))
    const authClient = createAuthClient({ completeInvitation })
    const credentials = { email: 'player@example.com', token: 'a'.repeat(64) }
    const form = (ready = false) => (
      <MantineProvider theme={theme} cssVariablesResolver={resolver} defaultColorScheme='dark'>
        <UpdatePasswordForm
          authClient={authClient}
          invitation
          invitationCredentials={ready ? credentials : undefined}
        />
      </MantineProvider>
    )
    const container = document.createElement('div')
    container.innerHTML = renderToString(form())
    document.body.append(container)
    const username = container.querySelector<HTMLInputElement>('input[name="username"]')!
    const password = container.querySelector<HTMLInputElement>('input[name="password"]')!
    const confirmation = container.querySelector<HTMLInputElement>('input[name="confirmPassword"]')!
    expect(username).toBeEnabled()
    expect(container.querySelector('button[type="submit"]')).toBeDisabled()
    // Native DOM edits before React has attached any event handlers.
    username.value = 'early_player'
    password.value = 'Early-password-123'
    confirmation.value = 'Early-password-123'
    const { rerender } = render(form(), { container, hydrate: true })
    expect(completeInvitation).not.toHaveBeenCalled()
    rerender(form(true))
    expect(username).toHaveValue('early_player')
    expect(password).toHaveValue('Early-password-123')
    expect(confirmation).toHaveValue('Early-password-123')
    fireEvent.click(screen.getByRole('button', { name: 'Complete registration' }))
    await waitFor(() =>
      expect(completeInvitation).toHaveBeenCalledWith({
        ...credentials,
        username: 'early_player',
        password: 'Early-password-123'
      })
    )
  })

  it('marks sign-in credentials for safe browser autofill without GET fallback', () => {
    renderAuthForm(<SignInForm authClient={createAuthClient()} />)

    const identifierInput = screen.getByRole('textbox', { name: /email or username/i })
    const passwordInput = screen.getByLabelText(/^password/i, { selector: 'input' })

    expect(identifierInput.closest('form')).toHaveAttribute('method', 'post')
    expect(identifierInput).toHaveAttribute('autocomplete', 'username')
    expect(passwordInput).toHaveAttribute('autocomplete', 'current-password')
  })

  it('hides the public sign-up link by default', () => {
    renderAuthForm(<SignInForm authClient={createAuthClient()} />)

    expect(screen.queryByRole('link', { name: 'Sign up' })).not.toBeInTheDocument()
  })

  it('shows the public sign-up link when enabled', () => {
    renderAuthForm(<SignInForm authClient={createAuthClient()} publicSignUpEnabled />)

    expect(screen.getByRole('link', { name: 'Sign up' })).toHaveAttribute('href', '/sign-up')
  })

  it('submits login through the auth client', async () => {
    const signIn = vi.fn(async () => ({ ok: true }))
    const onSuccess = vi.fn()

    renderAuthForm(<SignInForm authClient={createAuthClient({ signIn })} onSuccess={onSuccess} />)

    fireEvent.change(screen.getByRole('textbox', { name: /email or username/i }), {
      target: { value: 'player@example.com' }
    })
    fireEvent.change(screen.getByLabelText(/password/i, { selector: 'input' }), {
      target: { value: 'Password-123' }
    })
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))

    await waitFor(() =>
      expect(signIn).toHaveBeenCalledWith({
        identifier: 'player@example.com',
        password: 'Password-123'
      })
    )
    expect(onSuccess).toHaveBeenCalled()
  })

  it('keeps the sign-in action visible while its button shows progress', async () => {
    let resolveSignIn: ((result: AuthResult) => void) | undefined
    const signIn = vi.fn(
      () =>
        new Promise<AuthResult>((resolve) => {
          resolveSignIn = resolve
        })
    )

    renderAuthForm(<SignInForm authClient={createAuthClient({ signIn })} />)

    fireEvent.change(screen.getByRole('textbox', { name: /email or username/i }), {
      target: { value: 'player@example.com' }
    })
    fireEvent.change(screen.getByLabelText(/password/i, { selector: 'input' }), {
      target: { value: 'Password-123' }
    })
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))

    const button = screen.getByRole('button', { name: 'Sign in' })
    await waitFor(() => expect(button).toHaveAttribute('data-loading', 'true'))
    expect(button).toBeDisabled()
    expect(screen.queryByText('Signing in...')).not.toBeInTheDocument()

    resolveSignIn?.({ ok: false })
    await waitFor(() => expect(button).not.toHaveAttribute('data-loading'))
  })

  it('marks sign-up credentials for account creation autofill', () => {
    renderAuthForm(<SignUpForm authClient={createAuthClient()} />)

    const emailInput = screen.getByRole('textbox', { name: /email address/i })
    const passwordInput = screen.getByLabelText(/^password/i, { selector: 'input' })
    const confirmPasswordInput = screen.getByLabelText(/confirm password/i, {
      selector: 'input'
    })

    expect(emailInput.closest('form')).toHaveAttribute('method', 'post')
    expect(screen.queryByRole('textbox', { name: /^name/i })).not.toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: /^username/i })).toHaveAttribute(
      'autocomplete',
      'username'
    )
    expect(emailInput).toHaveAttribute('autocomplete', 'email')
    expect(passwordInput).toHaveAttribute('autocomplete', 'new-password')
    // The checklist reports a short password; a native minlength popup would repeat it.
    expect(passwordInput).not.toHaveAttribute('minlength')
    expect(passwordInput).toHaveAttribute('maxlength', '128')
    expect(confirmPasswordInput).toHaveAttribute('autocomplete', 'new-password')
    // The minimum-length rule moved from a static description into the live rules checklist.
    expect(screen.getByText('At least 12 characters').closest('li')).toHaveTextContent(
      '(not met yet)'
    )
    expect(passwordInput).toHaveAccessibleDescription(/At least 12 characters/)
  })

  it('submits the required signup fields and shows neutral confirmation copy', async () => {
    const signUp = vi.fn(async () => ({ ok: true }))

    renderAuthForm(
      <SignUpForm
        authClient={createAuthClient({ signUp })}
        getUsernameStatus={async () => ({ status: 'available' })}
      />
    )

    fireEvent.change(screen.getByRole('textbox', { name: /email address/i }), {
      target: { value: 'morgan@example.com' }
    })
    fireEvent.change(screen.getByRole('textbox', { name: /^username/i }), {
      target: { value: 'morgan' }
    })
    fireEvent.change(screen.getByLabelText(/^password/i, { selector: 'input' }), {
      target: { value: 'Password-1234' }
    })
    fireEvent.change(screen.getByLabelText(/confirm password/i, { selector: 'input' }), {
      target: { value: 'Password-1234' }
    })
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }))

    await waitFor(() =>
      expect(signUp).toHaveBeenCalledWith({
        email: 'morgan@example.com',
        password: 'Password-1234',
        username: 'morgan'
      })
    )
    expect(
      await screen.findByText(
        "If we can create an account with that email, we'll send a confirmation link. Check your inbox."
      )
    ).toBeInTheDocument()
  })

  it('requires email verification after successful signup', async () => {
    const signUp = vi.fn(async () => ({ ok: true }))
    const onSuccess = vi.fn()

    renderAuthForm(
      <SignUpForm
        authClient={createAuthClient({ signUp })}
        getUsernameStatus={async () => ({ status: 'available' })}
        onSuccess={onSuccess}
      />
    )

    fireEvent.change(screen.getByRole('textbox', { name: /email address/i }), {
      target: { value: 'morgan@example.com' }
    })
    fireEvent.change(screen.getByRole('textbox', { name: /^username/i }), {
      target: { value: 'morgan' }
    })
    fireEvent.change(screen.getByLabelText(/^password/i, { selector: 'input' }), {
      target: { value: 'Password-1234' }
    })
    fireEvent.change(screen.getByLabelText(/confirm password/i, { selector: 'input' }), {
      target: { value: 'Password-1234' }
    })
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }))

    await waitFor(() => expect(onSuccess).toHaveBeenCalledWith({ ok: true }))
    expect(await screen.findByText(/send a confirmation link/i)).toBeInTheDocument()
  })

  it('marks reset-password email for browser autofill without GET fallback', () => {
    renderAuthForm(<ResetPasswordForm authClient={createAuthClient()} />)

    const emailInput = screen.getByRole('textbox', { name: /email address/i })

    expect(emailInput.closest('form')).toHaveAttribute('method', 'post')
    expect(emailInput).toHaveAttribute('autocomplete', 'email')
  })

  it('requests a password reset', async () => {
    const requestPasswordReset = vi.fn(async () => ({ ok: true }))
    const onCodeSent = vi.fn()

    renderAuthForm(
      <ResetPasswordForm
        authClient={createAuthClient({ requestPasswordReset })}
        onCodeSent={onCodeSent}
      />
    )

    fireEvent.change(screen.getByRole('textbox', { name: /email address/i }), {
      target: { value: 'reset@example.com' }
    })
    fireEvent.click(screen.getByRole('button', { name: 'Send verification code' }))

    await waitFor(() =>
      expect(requestPasswordReset).toHaveBeenCalledWith({
        email: 'reset@example.com'
      })
    )
    expect(onCodeSent).toHaveBeenCalledWith('reset@example.com')
  })

  it('shows reset-password submit errors only in the form', async () => {
    const requestPasswordReset = vi.fn(async () => ({
      ok: false,
      message: 'Unable to reach the reset service.'
    }))

    renderAuthForm(<ResetPasswordForm authClient={createAuthClient({ requestPasswordReset })} />)

    fireEvent.change(screen.getByRole('textbox', { name: /email address/i }), {
      target: { value: 'reset@example.com' }
    })
    fireEvent.click(screen.getByRole('button', { name: 'Send verification code' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Unable to reach the reset service.')
    expect(screen.getAllByText('Unable to reach the reset service.')).toHaveLength(1)
    expect(screen.queryByText('Unable to send reset link')).not.toBeInTheDocument()
  })

  it('asks only for the code when the email is known and automatically verifies it', async () => {
    const verifyPasswordRecovery = vi.fn(async () => ({ ok: true }))
    const onSuccess = vi.fn()
    const onVerified = vi.fn()

    renderAuthForm(
      <VerifyPasswordResetForm
        authClient={createAuthClient({ verifyPasswordRecovery })}
        initialEmail='reset@example.com'
        onVerified={onVerified}
        onSuccess={onSuccess}
      />
    )

    expect(screen.queryByRole('textbox', { name: /email address/i })).not.toBeInTheDocument()
    expect(
      screen.getByText(
        'Enter the six-digit code we sent to reset@example.com, if it belongs to an account.'
      )
    ).toBeInTheDocument()
    fireEvent.change(screen.getByRole('textbox', { name: 'Verification code digit 1' }), {
      target: { value: '123456' }
    })

    await waitFor(() =>
      expect(verifyPasswordRecovery).toHaveBeenCalledWith({
        email: 'reset@example.com',
        token: '123456'
      })
    )
    expect(onVerified).toHaveBeenCalledWith({ email: 'reset@example.com', token: '123456' })
    expect(onSuccess).toHaveBeenCalled()
  })

  it('sends another code to the known email in place and says it was sent', async () => {
    const requestPasswordReset = vi.fn(async () => ({ ok: true }))
    renderAuthForm(
      <VerifyPasswordResetForm
        authClient={createAuthClient({ requestPasswordReset })}
        initialEmail='reset@example.com'
      />
    )

    fireEvent.click(screen.getByRole('button', { name: 'Send another code' }))

    expect(await screen.findByRole('status')).toHaveTextContent(
      'If an account exists for that email, we sent a new code.'
    )
    expect(requestPasswordReset).toHaveBeenCalledWith({ email: 'reset@example.com' })
    expect(screen.getByRole('textbox', { name: 'Verification code digit 1' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Use a different email' })).toHaveAttribute(
      'href',
      '/reset-password'
    )
  })

  it('asks for the email when the verify page is opened without one', async () => {
    const verifyPasswordRecovery = vi.fn(async () => ({ ok: true }))
    renderAuthForm(
      <VerifyPasswordResetForm authClient={createAuthClient({ verifyPasswordRecovery })} />
    )

    expect(screen.queryByRole('button', { name: 'Send another code' })).not.toBeInTheDocument()
    fireEvent.change(screen.getByRole('textbox', { name: /email address/i }), {
      target: { value: ' typed@example.com ' }
    })
    fireEvent.change(screen.getByRole('textbox', { name: 'Verification code digit 1' }), {
      target: { value: '654321' }
    })

    await waitFor(() =>
      expect(verifyPasswordRecovery).toHaveBeenCalledWith({
        email: 'typed@example.com',
        token: '654321'
      })
    )
  })

  it('shows live password confirmation feedback during sign-up', () => {
    renderAuthForm(<SignUpForm authClient={createAuthClient()} />)

    fireEvent.change(screen.getByLabelText(/^password/i, { selector: 'input' }), {
      target: { value: 'Password-1234' }
    })
    fireEvent.change(screen.getByLabelText(/confirm password/i, { selector: 'input' }), {
      target: { value: 'Password-123' }
    })
    expect(screen.getByRole('status')).toHaveTextContent('Passwords do not match.')

    fireEvent.change(screen.getByLabelText(/confirm password/i, { selector: 'input' }), {
      target: { value: 'Password-1234' }
    })
    expect(screen.getByRole('status')).toHaveTextContent('Passwords match.')
  })

  it('checks a new password against the rules as it is typed on sign-up, invitation and reset', () => {
    const credentials = { email: 'player@example.com', token: 'a'.repeat(64) }
    const recovery = { email: 'reset@example.com', token: '123456' }
    for (const form of [
      <SignUpForm authClient={createAuthClient()} />,
      <UpdatePasswordForm
        authClient={createAuthClient()}
        invitation
        invitationCredentials={credentials}
      />,
      <UpdatePasswordForm authClient={createAuthClient()} recovery={recovery} />
    ]) {
      const { unmount } = renderAuthForm(form)
      const password = screen.getByLabelText(/^(new )?password/i, { selector: 'input' })

      fireEvent.change(password, { target: { value: 'too-short' } })
      expect(screen.getByText('Password rules')).toBeInTheDocument()
      expect(screen.getByText('At least 12 characters').closest('li')).toHaveTextContent(
        '(not met yet)'
      )
      // These forms have no current password to compare; the server refuses reuse on reset.
      expect(screen.queryByText('Different from your current password')).not.toBeInTheDocument()

      fireEvent.change(password, { target: { value: 'Long-enough-password-1' } })
      expect(screen.getByText('Password meets every rule')).toBeInTheDocument()
      expect(screen.getByText('At least 12 characters').closest('li')).toHaveTextContent('(met)')
      unmount()
    }
  })

  it('marks update-password fields as new-password entries without GET fallback', () => {
    renderAuthForm(<UpdatePasswordForm authClient={createAuthClient()} />)

    const newPasswordInput = screen.getByLabelText(/new password/i, { selector: 'input' })
    const confirmPasswordInput = screen.getByLabelText(/confirm password/i, { selector: 'input' })

    expect(newPasswordInput.closest('form')).toHaveAttribute('method', 'post')
    expect(newPasswordInput).toHaveAttribute('autocomplete', 'new-password')
    expect(newPasswordInput).not.toHaveAttribute('minlength')
    expect(newPasswordInput).toHaveAttribute('maxlength', '128')
    expect(confirmPasswordInput).toHaveAttribute('autocomplete', 'new-password')
    expect(confirmPasswordInput).not.toHaveAttribute('minlength')
    expect(confirmPasswordInput).toHaveAttribute('maxlength', '128')
    expect(screen.getByRole('link', { name: 'Back to sign in' })).toHaveAttribute(
      'href',
      '/sign-in'
    )
  })

  it('clears password-setup authentication before returning to sign in', async () => {
    const calls: string[] = []
    const signOut = vi.fn(async () => {
      calls.push('sign-out')
      return { ok: true }
    })
    const onBackToSignIn = vi.fn(async () => {
      calls.push('navigate')
    })

    renderAuthForm(
      <UpdatePasswordForm
        authClient={createAuthClient({ signOut })}
        onBackToSignIn={onBackToSignIn}
      />
    )

    fireEvent.click(screen.getByRole('link', { name: 'Back to sign in' }))

    await waitFor(() => expect(onBackToSignIn).toHaveBeenCalled())
    expect(calls).toEqual(['sign-out', 'navigate'])
  })

  it('resets the password only with a verified recovery code', async () => {
    const resetPassword = vi.fn(async () => ({ ok: true }))
    const signIn = vi.fn(async () => ({ ok: true }))
    const onSuccess = vi.fn()

    renderAuthForm(
      <UpdatePasswordForm
        authClient={createAuthClient({ resetPassword, signIn })}
        recovery={{ email: 'reset@example.com', token: '123456' }}
        onSuccess={onSuccess}
      />
    )

    fireEvent.change(screen.getByLabelText(/new password/i, { selector: 'input' }), {
      target: { value: 'New-password-123' }
    })
    fireEvent.change(screen.getByLabelText(/confirm password/i, { selector: 'input' }), {
      target: { value: 'New-password-123' }
    })
    fireEvent.click(screen.getByRole('button', { name: 'Update password' }))

    await waitFor(() =>
      expect(resetPassword).toHaveBeenCalledWith({
        email: 'reset@example.com',
        password: 'New-password-123',
        token: '123456'
      })
    )
    expect(onSuccess).toHaveBeenCalled()
    expect(signIn).toHaveBeenCalledExactlyOnceWith({
      identifier: 'reset@example.com',
      password: 'New-password-123'
    })
  })

  it('highlights the unmet rules on leaving the password field, and not while typing', () => {
    renderAuthForm(<UpdatePasswordForm authClient={createAuthClient()} />)
    const password = screen.getByLabelText(/new password/i, { selector: 'input' })

    fireEvent.change(password, { target: { value: 'all lowercase words' } })
    expect(password).not.toHaveAttribute('aria-invalid', 'true')
    fireEvent.blur(password)
    expect(password).toHaveAttribute('aria-invalid', 'true')
    const unmet = screen
      .getAllByRole('listitem')
      .filter((item) => item.classList.contains(passwordRuleUnmet))
      .map((item) => item.firstChild?.nextSibling?.textContent)
    expect(unmet).toEqual(['One uppercase letter', 'One number', 'One special symbol'])

    fireEvent.change(password, { target: { value: 'New-password-123' } })
    expect(password).not.toHaveAttribute('aria-invalid', 'true')
  })

  it('highlights a mismatched confirmation on leaving it', () => {
    renderAuthForm(<UpdatePasswordForm authClient={createAuthClient()} />)
    const confirmation = screen.getByLabelText(/confirm password/i, { selector: 'input' })
    fireEvent.change(screen.getByLabelText(/new password/i, { selector: 'input' }), {
      target: { value: 'New-password-123' }
    })

    fireEvent.change(confirmation, { target: { value: 'New-password-12' } })
    expect(confirmation).not.toHaveAttribute('aria-invalid', 'true')
    fireEvent.blur(confirmation)
    expect(confirmation).toHaveAttribute('aria-invalid', 'true')
  })

  it.each([
    { password: 'New-password', confirmation: 'New-password', field: /new password/i },
    { password: 'New-password-123', confirmation: 'New-password-12', field: /confirm password/i }
  ])(
    'moves to the field that blocks submitting, without a second message: $password',
    async ({ password, confirmation, field }) => {
      const resetPassword = vi.fn(async () => ({ ok: true }))
      renderAuthForm(
        <UpdatePasswordForm
          authClient={createAuthClient({ resetPassword })}
          recovery={{ email: 'reset@example.com', token: '123456' }}
        />
      )
      fireEvent.change(screen.getByLabelText(/new password/i, { selector: 'input' }), {
        target: { value: password }
      })
      fireEvent.change(screen.getByLabelText(/confirm password/i, { selector: 'input' }), {
        target: { value: confirmation }
      })
      fireEvent.click(screen.getByRole('button', { name: 'Update password' }))

      await waitFor(() => expect(screen.getByLabelText(field, { selector: 'input' })).toHaveFocus())
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
      expect(resetPassword).not.toHaveBeenCalled()
    }
  )

  it('does not reset a password without a verified recovery code', async () => {
    const resetPassword = vi.fn(async () => ({ ok: true }))
    renderAuthForm(<UpdatePasswordForm authClient={createAuthClient({ resetPassword })} />)

    fireEvent.change(screen.getByLabelText(/new password/i, { selector: 'input' }), {
      target: { value: 'New-password-123' }
    })
    fireEvent.change(screen.getByLabelText(/confirm password/i, { selector: 'input' }), {
      target: { value: 'New-password-123' }
    })
    fireEvent.click(screen.getByRole('button', { name: 'Update password' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Request a new verification code')
    expect(resetPassword).not.toHaveBeenCalled()
  })

  it('shows live password confirmation feedback during password updates', () => {
    renderAuthForm(<UpdatePasswordForm authClient={createAuthClient()} />)

    fireEvent.change(screen.getByLabelText(/new password/i, { selector: 'input' }), {
      target: { value: 'New-password-123' }
    })
    fireEvent.change(screen.getByLabelText(/confirm password/i, { selector: 'input' }), {
      target: { value: 'New-password-12' }
    })
    expect(screen.getByRole('status')).toHaveTextContent('Passwords do not match.')

    fireEvent.change(screen.getByLabelText(/confirm password/i, { selector: 'input' }), {
      target: { value: 'New-password-123' }
    })
    expect(screen.getByRole('status')).toHaveTextContent('Passwords match.')
  })

  it('completes an invitation with a username and new password', async () => {
    const completeInvitation = vi.fn(async () => ({ ok: true }))
    const onSuccess = vi.fn()

    renderAuthForm(
      <UpdatePasswordForm
        authClient={createAuthClient({ completeInvitation })}
        invitation
        invitationCredentials={{
          email: 'player@example.com',
          token: 'a'.repeat(64)
        }}
        onSuccess={onSuccess}
      />
    )

    fireEvent.change(screen.getByRole('textbox', { name: /^username/i }), {
      target: { value: 'player_one' }
    })
    fireEvent.change(screen.getByLabelText(/new password/i, { selector: 'input' }), {
      target: { value: 'New-password-123' }
    })
    fireEvent.change(screen.getByLabelText(/confirm password/i, { selector: 'input' }), {
      target: { value: 'New-password-123' }
    })
    fireEvent.click(screen.getByRole('button', { name: 'Complete registration' }))

    await waitFor(() =>
      expect(completeInvitation).toHaveBeenCalledWith({
        email: 'player@example.com',
        password: 'New-password-123',
        token: 'a'.repeat(64),
        username: 'player_one'
      })
    )
    expect(onSuccess).toHaveBeenCalled()
  })

  it.each([
    { signedIn: { ok: true }, message: 'Your account is ready.' },
    {
      signedIn: { ok: false, message: 'Too many sign-in attempts. Try again shortly.' },
      message: 'Your account is ready. Sign in to continue.'
    }
  ])(
    'signs in with the invited email and new password after redemption: $message',
    async ({ signedIn, message }) => {
      const calls: string[] = []
      const completeInvitation = vi.fn(async () => {
        calls.push('redeem')
        return { ok: true }
      })
      const signIn = vi.fn(async () => {
        calls.push('sign-in')
        return signedIn
      })
      const onSuccess = vi.fn()

      renderAuthForm(
        <UpdatePasswordForm
          authClient={createAuthClient({ completeInvitation, signIn })}
          invitation
          invitationCredentials={{ email: 'player@example.com', token: 'a'.repeat(64) }}
          onSuccess={onSuccess}
        />
      )
      fireEvent.change(screen.getByRole('textbox', { name: /^username/i }), {
        target: { value: 'player_one' }
      })
      fireEvent.change(screen.getByLabelText(/new password/i, { selector: 'input' }), {
        target: { value: 'New-password-123' }
      })
      fireEvent.change(screen.getByLabelText(/confirm password/i, { selector: 'input' }), {
        target: { value: 'New-password-123' }
      })
      fireEvent.click(screen.getByRole('button', { name: 'Complete registration' }))

      await waitFor(() => expect(onSuccess).toHaveBeenCalledExactlyOnceWith(signedIn))
      expect(calls).toEqual(['redeem', 'sign-in'])
      expect(signIn).toHaveBeenCalledWith({
        identifier: 'player@example.com',
        password: 'New-password-123'
      })
      expect(screen.getByText(message)).toBeInTheDocument()
    }
  )
})

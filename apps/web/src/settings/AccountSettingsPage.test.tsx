import { fireEvent, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  PASSWORD_UNCHANGED_CODE,
  PASSWORD_UNCHANGED_MESSAGE
} from '@artificer-toolkit/schema/api/auth'
import { renderWithAppProviders } from '#test/renderWithAppProviders'

// Only the Better Auth HTTP transport is faked; the page and accountClient run for real.
const mocks = vi.hoisted(() => ({ fetch: vi.fn() }))

vi.mock('#app/auth/betterAuthClient', () => ({
  betterAuthClient: { $fetch: mocks.fetch }
}))

import { AccountSettingsPage } from './AccountSettingsPage'

function fillPasswordForm(container: HTMLElement, currentPassword: string, password: string) {
  fireEvent.click(screen.getByRole('button', { name: 'Change password' }))
  for (const [name, value] of [
    ['currentPassword', currentPassword],
    ['password', password],
    ['confirmPassword', password]
  ])
    fireEvent.change(container.querySelector(`input[name="${name}"]`)!, { target: { value } })
  fireEvent.click(screen.getByRole('button', { name: 'Update password' }))
}

describe('AccountSettingsPage credential changes', () => {
  beforeEach(() => vi.clearAllMocks())

  it('keeps the password form open with a refusal when the current password is wrong', async () => {
    mocks.fetch.mockResolvedValue({
      data: null,
      error: { code: 'INVALID_PASSWORD', message: 'Invalid password' }
    })
    const { container } = renderWithAppProviders(<AccountSettingsPage email='player@example.com' />)

    fillPasswordForm(container, 'Wrong-current-password-1!', 'New-account-password-2!')

    expect(await screen.findByText('Your current password is incorrect.')).toBeInTheDocument()
    expect(mocks.fetch).toHaveBeenCalledWith('/account/password', {
      method: 'POST',
      body: {
        email: 'player@example.com',
        currentPassword: 'Wrong-current-password-1!',
        password: 'New-account-password-2!'
      }
    })
    expect(container.querySelector('input[name="currentPassword"]')).toHaveValue(
      'Wrong-current-password-1!'
    )
    expect(screen.queryByText('Password updated.')).not.toBeInTheDocument()
  })

  it('reloads this window under its replacement session after the password changes', async () => {
    // Regression (ACCOUNTS-15): the change rotates this window's session, so staying on the page
    // kept a backend token for a deleted session and the next read signed the person out.
    const assign = vi.fn()
    vi.stubGlobal('location', { ...window.location, assign })
    mocks.fetch.mockResolvedValue({ data: null, error: null })
    const { container } = renderWithAppProviders(<AccountSettingsPage email='player@example.com' />)

    fillPasswordForm(container, 'Current-account-password-1!', 'New-account-password-2!')

    await waitFor(() => expect(assign).toHaveBeenCalledWith('/settings/account?passwordChanged=1'))
    vi.unstubAllGlobals()
  })

  it('confirms the change and that other devices were signed out on arrival', () => {
    renderWithAppProviders(<AccountSettingsPage email='player@example.com' passwordChanged />)

    expect(screen.getByText('Password updated')).toBeInTheDocument()
    expect(
      screen.getByText('You are still signed in here. Every other device was signed out.')
    ).toBeInTheDocument()
  })

  it('names the reason when the new password matches the current one', async () => {
    mocks.fetch.mockResolvedValue({
      data: null,
      error: { code: PASSWORD_UNCHANGED_CODE, message: PASSWORD_UNCHANGED_MESSAGE }
    })
    const { container } = renderWithAppProviders(<AccountSettingsPage email='player@example.com' />)

    fillPasswordForm(container, 'Same-account-password-1!', 'Same-account-password-1!')

    expect(await screen.findByText(PASSWORD_UNCHANGED_MESSAGE)).toBeInTheDocument()
    expect(container.querySelector('input[name="currentPassword"]')).toHaveValue(
      'Same-account-password-1!'
    )
  })

  it('checks the new password against every rule as it is typed', () => {
    const { container } = renderWithAppProviders(<AccountSettingsPage email='player@example.com' />)
    fireEvent.click(screen.getByRole('button', { name: 'Change password' }))
    const type = (name: string, value: string) =>
      fireEvent.change(container.querySelector(`input[name="${name}"]`)!, { target: { value } })

    type('currentPassword', 'Current-account-password-1!')
    type('password', 'short')
    expect(screen.getByText('Password rules')).toBeInTheDocument()
    expect(screen.getByText('At least 12 characters').closest('li')).toHaveTextContent(
      '(not met yet)'
    )
    expect(screen.queryByText('Password meets every rule')).not.toBeInTheDocument()

    type('password', 'Current-account-password-1!')
    expect(
      screen.getByText('Different from your current password').closest('li')
    ).toHaveTextContent('(not met yet)')

    type('password', 'New-account-password-2!')
    expect(screen.getByText('Password meets every rule')).toBeInTheDocument()
    for (const item of screen.getAllByRole('listitem')) expect(item).toHaveTextContent('(met)')
  })

  it('requests an email change and keeps showing the current address until it is confirmed', async () => {
    mocks.fetch.mockResolvedValue({ data: { status: true }, error: null })
    renderWithAppProviders(<AccountSettingsPage email='player@example.com' />)

    fireEvent.click(screen.getByRole('button', { name: 'Change email' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'New email' }), {
      target: { value: 'new@example.com' }
    })
    fireEvent.click(screen.getByRole('button', { name: 'Update email' }))

    expect(
      await screen.findByText('Check both email addresses to confirm the change.')
    ).toBeInTheDocument()
    expect(mocks.fetch).toHaveBeenCalledWith('/change-email', {
      method: 'POST',
      body: {
        newEmail: 'new@example.com',
        callbackURL: `${window.location.origin}/settings/account?emailChanged=1`
      }
    })
    expect(screen.getByText('player@example.com')).toBeInTheDocument()
    expect(screen.queryByRole('textbox', { name: 'New email' })).not.toBeInTheDocument()
  })
})

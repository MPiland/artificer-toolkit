import { describe, expect, it } from 'vitest'
import {
  accountDeleteInputSchema,
  accountSettingsSearchSchema,
  accountProfileDtoSchema,
  accountProfileUpdateInputSchema,
  accountProfileVisibilityInputSchema,
  publicProfileDtoSchema,
  publicProfileInputSchema
} from '../api/account.js'
import {
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  authEmailConfirmationSearchSchema,
  authInvitationCompletionInputSchema,
  authSignInInputSchema,
  authSignUpInputSchema,
  passwordInputSchema
} from '../api/auth.js'

describe('account contracts', () => {
  it('keeps verification failures bounded and strips unrelated search fields', () => {
    expect(authEmailConfirmationSearchSchema.parse({})).toEqual({})
    expect(
      authEmailConfirmationSearchSchema.parse({
        error: 'TOKEN_EXPIRED',
        redirect: '/home'
      })
    ).toEqual({ error: 'TOKEN_EXPIRED' })
    expect(
      accountSettingsSearchSchema.parse({
        emailChanged: '1',
        error: 'TOKEN_EXPIRED',
        redirect: '/home'
      })
    ).toEqual({ emailChanged: '1', error: 'TOKEN_EXPIRED' })
    expect(accountSettingsSearchSchema.safeParse({ emailChanged: 'true' }).success).toBe(false)
    for (const error of ['x'.repeat(129), { message: 'private' }, false]) {
      expect(authEmailConfirmationSearchSchema.parse({ error })).toEqual({
        error: 'INVALID_CALLBACK'
      })
      expect(accountSettingsSearchSchema.parse({ emailChanged: '1', error })).toEqual({
        emailChanged: '1',
        error: 'INVALID_CALLBACK'
      })
    }
  })
  it('normalizes blank profile values to null', () => {
    expect(accountProfileUpdateInputSchema.parse({ bio: '' })).toEqual({
      bio: null
    })
    expect(
      accountProfileUpdateInputSchema.parse({
        username: 'legacy_player',
        bio: ''
      })
    ).toEqual({
      username: 'legacy_player',
      bio: null
    })
    expect(
      accountProfileDtoSchema.parse({ username: 'player_one', bio: null, visibility: 'PRIVATE' })
    ).toEqual({
      username: 'player_one',
      bio: null,
      visibility: 'PRIVATE'
    })
    expect(
      accountProfileDtoSchema.parse({ username: null, bio: null, visibility: 'PUBLIC' })
    ).toEqual({
      username: null,
      bio: null,
      visibility: 'PUBLIC'
    })
  })

  it('exposes only username, bio and avatar revision on a public profile', () => {
    const profile = { username: 'player_one', bio: null, avatarRevision: 2 }
    expect(publicProfileDtoSchema.parse(profile)).toEqual(profile)
    expect(publicProfileDtoSchema.safeParse({ ...profile, email: 'a@example.test' }).success).toBe(
      false
    )
    expect(accountProfileVisibilityInputSchema.safeParse({ visibility: 'FRIENDS' }).success).toBe(
      false
    )
    expect(publicProfileInputSchema.parse({ username: 'player_one' })).toEqual({
      username: 'player_one'
    })
  })

  it('requires usernames for account creation and invitation completion', () => {
    expect(
      authSignUpInputSchema.parse({
        email: 'player@example.com',
        password: 'Password-1234',
        username: 'player_one'
      })
    ).toEqual({
      email: 'player@example.com',
      password: 'Password-1234',
      username: 'player_one'
    })
    expect(
      authInvitationCompletionInputSchema.parse({
        password: 'Password-1234',
        username: 'player_one'
      })
    ).toEqual({ password: 'Password-1234', username: 'player_one' })
    expect(
      authInvitationCompletionInputSchema.safeParse({
        password: 'Password-1234'
      }).success
    ).toBe(false)
  })

  it('accepts either an email or username as a sign-in identifier', () => {
    expect(
      authSignInInputSchema.parse({
        identifier: '  player_one  ',
        password: 'password1234'
      })
    ).toEqual({ identifier: 'player_one', password: 'password1234' })
  })

  it('accepts only passwords between the shared 12 and 128 character bounds', () => {
    const ofLength = (length: number) => 'Aa1!'.padEnd(length, 'p')
    expect(passwordInputSchema.safeParse(ofLength(PASSWORD_MIN_LENGTH - 1)).success).toBe(false)
    expect(passwordInputSchema.safeParse(ofLength(PASSWORD_MIN_LENGTH)).success).toBe(true)
    expect(passwordInputSchema.safeParse(ofLength(PASSWORD_MAX_LENGTH)).success).toBe(true)
    expect(passwordInputSchema.safeParse(ofLength(PASSWORD_MAX_LENGTH + 1)).success).toBe(false)
  })

  it.each([
    ['no-uppercase-123', 'one uppercase letter'],
    ['NO-LOWERCASE-123', 'one lowercase letter'],
    ['No-number-here', 'one number'],
    ['NoSymbolHere 123', 'one special symbol']
  ])('refuses the new password %s and names what it lacks', (password, missing) => {
    expect(
      passwordInputSchema.safeParse(password).error?.issues.map(({ message }) => message)
    ).toEqual([`Use at least ${missing} in your password.`])
  })

  it('requires both email and current password to delete an account', () => {
    expect(
      accountDeleteInputSchema.safeParse({
        email: 'player@example.com',
        currentPassword: ''
      }).success
    ).toBe(false)
  })
})

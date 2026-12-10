import { describe, expect, it } from 'vitest'
import { PASSWORD_MIN_LENGTH } from '@artificer-toolkit/schema/api/auth'
import { passwordRuleChecks } from './passwordRules'

describe('passwordRuleChecks', () => {
  it('meets the length rule exactly at the shared minimum', () => {
    expect(passwordRuleChecks('x'.repeat(PASSWORD_MIN_LENGTH - 1))).toEqual([
      { label: `At least ${PASSWORD_MIN_LENGTH} characters`, met: false }
    ])
    expect(passwordRuleChecks('x'.repeat(PASSWORD_MIN_LENGTH))).toEqual([
      { label: `At least ${PASSWORD_MIN_LENGTH} characters`, met: true }
    ])
  })

  it('adds the different-from-current rule only when a current password is known', () => {
    const differs = (password: string, current: string) =>
      passwordRuleChecks(password, current).find(
        ({ label }) => label === 'Different from your current password'
      )?.met

    expect(differs('', '')).toBe(false)
    expect(differs('Same-password-123', 'Same-password-123')).toBe(false)
    expect(differs('New-password-456', 'Same-password-123')).toBe(true)
    expect(differs('New-password-456', '')).toBe(true)
  })
})

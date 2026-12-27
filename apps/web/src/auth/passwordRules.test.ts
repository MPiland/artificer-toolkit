import { describe, expect, it } from 'vitest'
import { PASSWORD_MIN_LENGTH, passwordInputSchema } from '@artificer-toolkit/schema/api/auth'
import { passwordRuleChecks } from './passwordRules'

describe('passwordRuleChecks', () => {
  it('meets the length rule exactly at the shared minimum', () => {
    const label = `At least ${PASSWORD_MIN_LENGTH} characters`
    expect(passwordRuleChecks('x'.repeat(PASSWORD_MIN_LENGTH - 1))).toContainEqual({
      label,
      met: false
    })
    expect(passwordRuleChecks('x'.repeat(PASSWORD_MIN_LENGTH))).toContainEqual({ label, met: true })
  })

  it.each([
    ['', []],
    ['lower', ['One lowercase letter']],
    ['UPPER', ['One uppercase letter']],
    ['12', ['One number']],
    ['-', ['One special symbol']],
    // A space is not a symbol, and an accented letter counts as the letter it is.
    ['é É', ['One uppercase letter', 'One lowercase letter']],
    [
      'Correct-horse-7',
      [
        'At least 12 characters',
        'One uppercase letter',
        'One lowercase letter',
        'One number',
        'One special symbol'
      ]
    ]
  ])('reports the rules %j meets, and agrees with the shared schema', (password, met) => {
    const checks = passwordRuleChecks(password)
    expect(checks.filter((check) => check.met).map(({ label }) => label)).toEqual(met)
    expect(passwordInputSchema.safeParse(password).success).toBe(checks.every((check) => check.met))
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

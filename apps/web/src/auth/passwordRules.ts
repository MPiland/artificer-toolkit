import { PASSWORD_MIN_LENGTH } from '@artificer-toolkit/schema/api/auth'

export interface PasswordRuleCheck {
  label: string
  met: boolean
}

/**
 * The rules a new password is checked against as it is typed. `currentPassword` is the value the
 * person typed into a current-password field, when the form has one; the server still refuses an
 * unchanged password on submit (PASSWORD_UNCHANGED) where the form cannot know the current one.
 */
export function passwordRuleChecks(
  password: string,
  currentPassword?: string
): PasswordRuleCheck[] {
  return [
    {
      label: `At least ${PASSWORD_MIN_LENGTH} characters`,
      met: password.length >= PASSWORD_MIN_LENGTH
    },
    ...(currentPassword === undefined
      ? []
      : [
          {
            label: 'Different from your current password',
            met: password.length > 0 && password !== currentPassword
          }
        ])
  ]
}

import { PASSWORD_CHARACTER_RULES, PASSWORD_MIN_LENGTH } from '@artificer-toolkit/schema/api/auth'

/**
 * The rules a new password is checked against as it is typed. `currentPassword` is the value the
 * person typed into a current-password field, when the form has one; the server still refuses an
 * unchanged password on submit (PASSWORD_UNCHANGED) where the form cannot know the current one.
 */
export function passwordRuleChecks(
  password: string,
  currentPassword?: string
): { label: string; met: boolean }[] {
  return [
    {
      label: `At least ${PASSWORD_MIN_LENGTH} characters`,
      met: password.length >= PASSWORD_MIN_LENGTH
    },
    ...PASSWORD_CHARACTER_RULES.map(({ label, pattern }) => ({
      label,
      met: pattern.test(password)
    })),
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

/**
 * Moves focus to the field that stops a new password from being submitted. The field already shows
 * what is wrong, so the form adds no message of its own. Returns whether there was such a field.
 */
export function focusInvalidNewPassword(
  form: HTMLFormElement,
  {
    password,
    confirmation,
    currentPassword
  }: { password: string; confirmation: string; currentPassword?: string }
): boolean {
  const name = passwordRuleChecks(password, currentPassword).some(({ met }) => !met)
    ? 'password'
    : password === confirmation
      ? null
      : 'confirmPassword'
  if (!name) return false

  form.querySelector<HTMLInputElement>(`input[name='${name}']`)?.focus()
  return true
}

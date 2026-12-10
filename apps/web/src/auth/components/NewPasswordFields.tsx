import { PasswordInput, VisuallyHidden } from '@mantine/core'
import { IconCircle, IconCircleCheckFilled } from '@tabler/icons-react'
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from '@artificer-toolkit/schema/api/auth'
import { HelpIcon } from '#app/ui/primitives/HelpIcon'
import {
  passwordRule,
  passwordRuleIcon,
  passwordRuleList,
  passwordRuleMet,
  passwordRules,
  passwordRulesComplete,
  passwordRulesHeader
} from '../auth.css'
import { passwordRuleChecks } from '../passwordRules'
import { PasswordMatchFeedback } from './PasswordMatchFeedback'

/** The one new-password + confirmation pair used by sign-up, invitation, reset and Account Settings. */
export function NewPasswordFields({
  password,
  confirmation,
  onPasswordChange,
  onConfirmationChange,
  currentPassword,
  disabled = false,
  inputClassName,
  passwordLabel = 'New password',
  confirmationLabel = 'Confirm password'
}: {
  password: string
  confirmation: string
  onPasswordChange: (value: string) => void
  onConfirmationChange: (value: string) => void
  currentPassword?: string
  disabled?: boolean
  inputClassName?: string
  passwordLabel?: string
  confirmationLabel?: string
}) {
  const checks = passwordRuleChecks(password, currentPassword)
  const allMet = checks.every((check) => check.met)
  const inputProps = {
    autoComplete: 'new-password',
    classNames: inputClassName ? { input: inputClassName } : undefined,
    disabled,
    maxLength: PASSWORD_MAX_LENGTH,
    minLength: PASSWORD_MIN_LENGTH,
    placeholder: '********',
    required: true
  } as const

  return (
    <>
      <PasswordInput
        {...inputProps}
        // The live checklist is the input's description, so assistive tech reads the rules with it.
        description={
          <div className={passwordRules}>
            <div className={`${passwordRulesHeader} ${allMet ? passwordRulesComplete : ''}`}>
              <span aria-live='polite'>
                {allMet ? 'Password meets every rule' : 'Password rules'}
              </span>
              <HelpIcon label='choosing a password'>
                Use a password you do not use at another table or tool. A longer phrase is easier to
                remember and harder to guess than a short mix of symbols.
              </HelpIcon>
            </div>
            <ul className={passwordRuleList}>
              {checks.map((check) => (
                <li
                  className={`${passwordRule} ${check.met ? passwordRuleMet : ''}`}
                  key={check.label}
                >
                  {check.met ? (
                    <IconCircleCheckFilled aria-hidden className={passwordRuleIcon} size={14} />
                  ) : (
                    <IconCircle aria-hidden className={passwordRuleIcon} size={14} />
                  )}
                  {check.label}
                  <VisuallyHidden>{check.met ? ' (met)' : ' (not met yet)'}</VisuallyHidden>
                </li>
              ))}
            </ul>
          </div>
        }
        descriptionProps={{ component: 'div' }}
        inputWrapperOrder={['label', 'input', 'description', 'error']}
        label={passwordLabel}
        name='password'
        value={password}
        onChange={(event) => onPasswordChange(event.currentTarget.value)}
      />
      <PasswordInput
        {...inputProps}
        label={confirmationLabel}
        name='confirmPassword'
        value={confirmation}
        onChange={(event) => onConfirmationChange(event.currentTarget.value)}
      />
      <PasswordMatchFeedback confirmation={confirmation} password={password} />
    </>
  )
}

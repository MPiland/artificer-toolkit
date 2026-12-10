import { type SubmitEvent, useRef, useState } from 'react'
import { Anchor, Button, PinInput, TextInput } from '@mantine/core'
import { useHydrated } from '@tanstack/react-router'
import IArrowLeft from '#assets/icons/IArrowLeft'
import { browserAuthClient } from '../authClient'
import {
  authButton,
  authFooterRow,
  authForm,
  fieldGroup,
  fieldHint,
  fieldLabel,
  inlineLink,
  inlineLinkIcon,
  inlineLinkIconGlyph,
  textInput,
  verificationCodeDigit,
  verificationCodeGroup
} from '../auth.css'
import { AuthDivider } from './AuthDivider'
import { AuthFormFeedback } from './AuthFormFeedback'
import type { AuthFeedback, AuthFormProps } from './authForm.types'

export function VerifyPasswordResetForm({
  authClient = browserAuthClient,
  initialEmail = '',
  onVerified,
  onSuccess
}: AuthFormProps & {
  /** The address the code was requested for, carried from the request step or the email link. */
  initialEmail?: string
  onVerified?: (recovery: { email: string; token: string }) => void | Promise<void>
}) {
  const hydrated = useHydrated()
  const knownEmail = initialEmail.trim()
  const [enteredEmail, setEnteredEmail] = useState('')
  const [token, setToken] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isResending, setIsResending] = useState(false)
  const [feedback, setFeedback] = useState<AuthFeedback | null>(null)
  const isVerifying = useRef(false)
  const email = knownEmail || enteredEmail.trim()

  async function verifyCode(code: string) {
    if (isVerifying.current || code.length !== 6) return

    if (!email) {
      setFeedback({
        tone: 'error',
        message: 'Enter the email address that received this verification code.'
      })
      return
    }

    isVerifying.current = true
    setIsSubmitting(true)
    setFeedback(null)

    try {
      const result = await authClient.verifyPasswordRecovery({ email, token: code })
      if (!result.ok) {
        setFeedback({
          tone: 'error',
          message: result.message ?? 'That verification code is invalid or has expired.'
        })
        return
      }

      await onVerified?.({ email, token: code })
      await onSuccess?.(result)
    } finally {
      isVerifying.current = false
      setIsSubmitting(false)
    }
  }

  async function resendCode() {
    setIsResending(true)
    setFeedback(null)

    try {
      const result = await authClient.requestPasswordReset({ email: knownEmail })
      setToken('')
      setFeedback(
        result.ok
          ? {
              tone: 'success',
              message:
                'If an account exists for that email, we sent a new code. Use the newest code; earlier ones stop working.'
            }
          : { tone: 'error', message: result.message ?? 'Could not send another code. Try again.' }
      )
    } finally {
      setIsResending(false)
    }
  }

  function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    void verifyCode(token)
  }

  return (
    <form className={authForm} method='post' onSubmit={handleSubmit}>
      {!knownEmail && (
        <TextInput
          label='Email address'
          classNames={{ input: textInput }}
          autoComplete='email'
          name='email'
          type='email'
          placeholder='you@example.com'
          value={enteredEmail}
          onChange={(event) => {
            setEnteredEmail(event.currentTarget.value)
            setFeedback(null)
          }}
          disabled={!hydrated || isSubmitting}
          required
        />
      )}
      <div className={fieldGroup}>
        <span className={fieldLabel} id='verification-code-label'>
          Verification code
        </span>
        <p className={fieldHint}>
          {knownEmail
            ? `Enter the six-digit code we sent to ${knownEmail}, if it belongs to an account.`
            : 'Enter the six-digit code from your password reset email.'}
        </p>
        <PinInput
          aria-labelledby='verification-code-label'
          classNames={{ pinInput: verificationCodeDigit, root: verificationCodeGroup }}
          disabled={!hydrated || isSubmitting}
          error={feedback?.tone === 'error'}
          getInputProps={(index) => ({
            'aria-label': `Verification code digit ${index + 1}`
          })}
          hiddenInputProps={{ pattern: '[0-9]{6}', required: true }}
          length={6}
          name='token'
          oneTimeCode
          type='number'
          value={token}
          onChange={(value) => {
            setToken(value)
            setFeedback(null)
          }}
          onComplete={(value) => void verifyCode(value)}
        />
      </div>
      <Button
        className={authButton}
        type='submit'
        disabled={!hydrated || token.length !== 6}
        loading={isSubmitting}
      >
        Continue
      </Button>
      {knownEmail && (
        <Button
          type='button'
          variant='subtle'
          disabled={!hydrated || isSubmitting}
          loading={isResending}
          onClick={() => void resendCode()}
        >
          Send another code
        </Button>
      )}
      <AuthFormFeedback feedback={feedback} />
      <AuthDivider />
      <div className={authFooterRow}>
        <Anchor className={inlineLink} href='/reset-password'>
          <span className={inlineLinkIcon} aria-hidden='true'>
            <IArrowLeft className={inlineLinkIconGlyph} size={14} />
          </span>
          {knownEmail ? 'Use a different email' : 'Request another code'}
        </Anchor>
      </div>
    </form>
  )
}

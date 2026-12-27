import { useEffect, useState, useSyncExternalStore } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import type { AuthPasswordResetInput } from '@artificer-toolkit/schema/api/auth'
import type { AuthResult } from '../authClient'
import { AuthPageShell } from '../components/AuthPageShell'
import { UpdatePasswordForm } from '../components/UpdatePasswordForm'
import { VerifyPasswordResetForm } from '../components/VerifyPasswordResetForm'
import { openSignedInDocument } from '../openSignedInDocument'

// History state has no change event; stripping the URL re-renders the route, which reads it again.
const subscribeToNothing = () => () => {}

function readSavedEmail(): string | undefined {
  const email: unknown = window.history.state?.passwordResetEmail
  return typeof email === 'string' ? email : undefined
}

export function VerifyPasswordResetPage({ initialEmail }: { initialEmail?: string }) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const savedEmail = useSyncExternalStore(subscribeToNothing, readSavedEmail, () => undefined)
  const knownEmail = initialEmail ?? savedEmail
  const [recovery, setRecovery] = useState<Pick<AuthPasswordResetInput, 'email' | 'token'> | null>(
    null
  )

  // The email moves from the URL into this history entry's state: out of the address bar and logs,
  // but still there after a reload.
  useEffect(() => {
    if (!initialEmail) return

    const url = new URL(window.location.href)
    url.searchParams.delete('email')
    window.history.replaceState(
      { ...window.history.state, passwordResetEmail: initialEmail },
      '',
      `${url.pathname}${url.search}${url.hash}`
    )
  }, [initialEmail])

  async function handleSuccess(result: AuthResult) {
    if (result.ok) {
      await openSignedInDocument(queryClient, '/home')
      return
    }
    // The password changed but signing in did not work, so the person signs in themselves.
    setRecovery(null)
    await navigate({ to: '/sign-in', replace: true })
  }

  return (
    <AuthPageShell
      title={recovery ? 'Set a new password' : 'Verify your reset code'}
      description={
        recovery
          ? 'Choose a new password for your account.'
          : 'Confirm the code from your email before choosing a new password.'
      }
    >
      {recovery ? (
        <UpdatePasswordForm recovery={recovery} onSuccess={handleSuccess} />
      ) : (
        <VerifyPasswordResetForm initialEmail={knownEmail} onVerified={setRecovery} />
      )}
    </AuthPageShell>
  )
}

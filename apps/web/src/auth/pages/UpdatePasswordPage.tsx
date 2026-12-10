import { useEffect, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useNavigate, useRouter } from '@tanstack/react-router'
import {
  authInvitationCredentialsInputSchema,
  type AuthInvitationCredentialsInput
} from '@artificer-toolkit/schema/api/auth'
import { transitionContent } from '../auth.css'
import { type AuthResult, browserAuthClient } from '../authClient'
import { AuthPageShell } from '../components/AuthPageShell'
import { UpdatePasswordForm } from '../components/UpdatePasswordForm'
import { openSignedInDocument } from '../openSignedInDocument'
import { InviteLinkErrorPage } from './InviteLinkErrorPage'

const invitationDescription = 'Choose a username and password to finish setting up your account.'

export function UpdatePasswordPage({ invitation = false }: { invitation?: boolean }) {
  const navigate = useNavigate()
  const router = useRouter()
  const queryClient = useQueryClient()
  // undefined: not yet read and checked; null: missing, malformed, used, expired or replaced.
  const [invitationCredentials, setInvitationCredentials] =
    useState<AuthInvitationCredentialsInput | null>()
  const fragmentRead = useRef(false)

  useEffect(() => {
    if (!invitation || fragmentRead.current) return
    fragmentRead.current = true

    const url = new URL(window.location.href)
    const fragment = new URLSearchParams(url.hash.slice(1))
    const parsed = authInvitationCredentialsInputSchema.safeParse({
      email: fragment.get('email'),
      token: fragment.get('token')
    })

    url.hash = ''
    window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}`)
    const credentials = parsed.success ? parsed.data : null
    void (
      credentials ? browserAuthClient.isInvitationRedeemable(credentials) : Promise.resolve(false)
    ).then((redeemable) => setInvitationCredentials(redeemable ? credentials : null))
  }, [invitation])

  async function handleSuccess(result: AuthResult) {
    // A completed invitation arrives signed in; a reset, or a sign-in that failed after it, signs in again.
    if (invitation && result.ok) await openSignedInDocument(queryClient, '/home')
    else await navigate({ to: '/sign-in' })
  }

  async function handleBackToSignIn() {
    await router.invalidate()
    await navigate({ to: '/sign-in', replace: true })
  }

  if (invitation && invitationCredentials === null) return <InviteLinkErrorPage />

  if (invitation && !invitationCredentials)
    return (
      <AuthPageShell title='Complete your account' description={invitationDescription}>
        <p className={transitionContent} role='status'>
          Checking your invitation link…
        </p>
      </AuthPageShell>
    )

  return (
    <AuthPageShell
      title={invitation ? 'Complete your account' : 'Set a new password'}
      description={invitation ? invitationDescription : 'Choose a new password for your account.'}
    >
      <UpdatePasswordForm
        invitation={invitation}
        invitationCredentials={invitationCredentials ?? undefined}
        onBackToSignIn={handleBackToSignIn}
        onSuccess={handleSuccess}
      />
    </AuthPageShell>
  )
}

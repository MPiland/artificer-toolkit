import { Link } from '@tanstack/react-router'
import { transitionContent } from '../auth.css'
import { AuthPageShell } from '../components/AuthPageShell'
import { ctaRow, primaryLink } from '#app/marketing/marketing.css'

export function InviteLinkErrorPage() {
  return (
    <AuthPageShell
      title='This invitation is no longer valid'
      description='It has already been used, has expired, or was replaced by a newer invitation. If you already finished signing up, sign in. Otherwise, ask the person who invited you for a new invitation.'
    >
      <div className={transitionContent}>
        <div className={ctaRow}>
          <Link className={primaryLink} to='/sign-in'>
            Sign in
          </Link>
        </div>
      </div>
    </AuthPageShell>
  )
}

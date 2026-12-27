import type { ReactNode } from 'react'

export type HeaderProps = {
  accountControl?: ReactNode
  accountLabel?: string
  actions?: ReactNode
  /** Where the brand links: the signed-in home, or the public landing page when signed out. */
  homeTo: '/home' | '/'
  mobileActions?: ReactNode
  navigationActions?: ReactNode
  supplement?: ReactNode
}

import type { ComponentType, ReactNode } from 'react'
import { useMatches } from '@tanstack/react-router'
import { Shell } from '#app/shell'
import { buildPlatformNavigation, contentKindOrder } from '#app/shell/navigation'

/**
 * The signed-in app shell around a marketing capture, so a phone shot shows the header and footer
 * a person really sees (RELEASE-9). The email is the believable account the capture belongs to.
 */
export function MarketingAppFrame({ email, children }: { email: string; children: ReactNode }) {
  const currentPath = useMatches({ select: (matches) => matches.at(-1)?.pathname ?? '/' })
  return (
    <Shell
      navigation={buildPlatformNavigation(contentKindOrder)}
      currentPath={currentPath}
      isAuthenticated
      userEmail={email}
    >
      {children}
    </Shell>
  )
}

/** A route's own page inside the app shell, as a signed-in person opens it. */
export function MarketingRouteFrame({
  email,
  route
}: {
  email: string
  route: { options: { component?: ComponentType } }
}) {
  const Page = route.options.component
  return <MarketingAppFrame email={email}>{Page ? <Page /> : null}</MarketingAppFrame>
}

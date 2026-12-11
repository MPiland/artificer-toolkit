import { createFileRoute, redirect } from '@tanstack/react-router'
import { landingSeo } from '#app/marketing/data/marketingLandingContent'
import { MarketingLandingPage } from '#app/marketing/pages'
import { shouldRedirectRootToHome } from './-guestRouteGuards'

export const Route = createFileRoute('/_guest/')({
  ssr: true,
  beforeLoad: ({ context }) => {
    if (shouldRedirectRootToHome(context.user)) {
      throw redirect({ to: '/home' })
    }
  },
  head: () => ({
    meta: [
      { title: landingSeo.title },
      { name: 'description', content: landingSeo.description },
      { property: 'og:title', content: landingSeo.title },
      { property: 'og:description', content: landingSeo.description },
      { property: 'og:type', content: 'website' }
    ]
  }),
  component: MarketingRoute
})

function MarketingRoute() {
  const { featureFlags } = Route.useRouteContext()

  return <MarketingLandingPage publicSignUpEnabled={featureFlags?.publicSignUpEnabled} />
}

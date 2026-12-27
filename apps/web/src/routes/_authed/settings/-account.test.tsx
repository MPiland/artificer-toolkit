import { MantineProvider } from '@mantine/core'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRootRouteWithContext,
  createRoute,
  createRouter,
  RouterProvider
} from '@tanstack/react-router'
import { render, screen } from '@testing-library/react'
import {
  ENTITLEMENT_LIMITS,
  ENTITLEMENT_PRICING
} from '@artificer-toolkit/shared/account/entitlements'
import { expect, it } from 'vitest'
import type { AppRouterContext } from '#app/routerContext'
import { getAccountEntitlementsQuery } from '#app/settings/accountQueries'
import { Route } from './account'

// The real route on a real router, so the address is parsed exactly as an emailed link's is.
async function openAccountSettings(address: string) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } })
  queryClient.setQueryData(getAccountEntitlementsQuery().queryKey, {
    tier: 'FREE',
    limits: ENTITLEMENT_LIMITS.FREE,
    pricing: ENTITLEMENT_PRICING.FREE,
    usage: {
      storageBytes: 0,
      personalCharacters: 0,
      homebrewRoots: 0,
      activeHostedCampaigns: 0,
      publicListings: 0,
      savedEncounters: 0
    }
  })
  const root = createRootRouteWithContext<AppRouterContext>()()
  const authed = createRoute({ getParentRoute: () => root, id: '_authed' })
  const account = Route.update({
    id: '/settings/account',
    path: '/settings/account',
    getParentRoute: () => authed
  } as never)
  const router = createRouter({
    routeTree: root.addChildren([authed.addChildren([account])]),
    context: { queryClient, user: null },
    history: createMemoryHistory({ initialEntries: [address] }),
    defaultErrorComponent: () => <p>This page could not load</p>
  })
  render(
    <MantineProvider>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </MantineProvider>
  )
  await screen.findByRole('heading', { name: 'Account' })
}

it('opens from the link in an email-change message', async () => {
  await openAccountSettings('/settings/account?emailChanged=1')
  expect(screen.getByText('Email confirmation received')).toBeInTheDocument()
})

it('says the link belongs to another account when this browser is signed in to a different one', async () => {
  await openAccountSettings('/settings/account?emailChanged=1&error=INVALID_USER')
  expect(screen.getByText('Signed in to a different account')).toBeInTheDocument()
  expect(screen.queryByText('Email confirmation failed')).not.toBeInTheDocument()
})

it('asks for a new change when the link itself no longer works', async () => {
  await openAccountSettings('/settings/account?emailChanged=1&error=TOKEN_EXPIRED')
  expect(screen.getByText('Email confirmation failed')).toBeInTheDocument()
})

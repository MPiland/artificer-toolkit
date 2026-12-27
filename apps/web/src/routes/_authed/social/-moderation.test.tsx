import { MantineProvider } from '@mantine/core'
import { QueryClient } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRootRouteWithContext,
  createRoute,
  createRouter,
  RouterProvider
} from '@tanstack/react-router'
import { render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import type { AppRouterContext } from '#app/routerContext'
import { RouteNotFound } from '#app/routeStates'
import { Route } from './moderation'

// The queue itself is covered beside the page; this proves who the address opens it for.
vi.mock('#domains/social/SocialModerationPage', () => ({
  SocialModerationPage: () => <h1>Social moderation</h1>
}))

async function openModeration(isSuperAdmin: boolean) {
  const root = createRootRouteWithContext<AppRouterContext>()()
  const authed = createRoute({ getParentRoute: () => root, id: '_authed' })
  const moderation = Route.update({
    id: '/social/moderation',
    path: '/social/moderation',
    getParentRoute: () => authed
  } as never)
  const router = createRouter({
    routeTree: root.addChildren([authed.addChildren([moderation])]),
    context: { queryClient: new QueryClient(), user: null, isSuperAdmin },
    history: createMemoryHistory({ initialEntries: ['/social/moderation'] }),
    defaultNotFoundComponent: RouteNotFound
  })
  render(
    <MantineProvider>
      <RouterProvider router={router} />
    </MantineProvider>
  )
  return await screen.findByRole('heading', { level: 1 })
}

it('shows an ordinary account the not-found page, with no sign of the queue', async () => {
  expect(await openModeration(false)).toHaveTextContent('Page not found')
  expect(screen.queryByText('Social moderation')).not.toBeInTheDocument()
})

it('opens the queue for a superadmin', async () => {
  expect(await openModeration(true)).toHaveTextContent('Social moderation')
})

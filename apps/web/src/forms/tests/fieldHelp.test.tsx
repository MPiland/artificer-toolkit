import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  nodeRuntimeNormalizeValuesRequestDtoSchema,
  nodeRuntimeResolveRequestDtoSchema
} from '@artificer-toolkit/schema/api/nodeRuntime'
import { compactNodeRuntimeResponse } from '@artificer-toolkit/schema/api/nodeRuntimeTransport'
import { getFunctionName } from 'convex/server'
import { api } from '@artificer-toolkit/apis/convex/api'
import type { AuthSessionUserDto } from '@artificer-toolkit/schema/api/auth'
import { createEditLoaderData } from '#domains/authoredRouteStory.fixtures'
import {
  normalizeFixtureNodeRuntimeValues,
  resolveFixtureNodeRuntime
} from '#test/nodeRuntimeResolver'
import '#test/phoneWidth'
import { TestRouterProvider } from '#test/TestRouterProvider'
import { AuthoringLayout } from '../layout/AuthoringLayout'

const convexMocks = vi.hoisted(() => ({
  action: vi.fn(),
  mutation: vi.fn(),
  nodeRuntimeResolve: vi.fn(),
  query: vi.fn()
}))

vi.mock('convex/react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('convex/react')>()),
  useAction: () => vi.fn(),
  useConvex: () => convexMocks,
  useConvexAuth: () => ({ isAuthenticated: true, isLoading: false }),
  useMutation: () => vi.fn(),
  useQuery: () => ({ assetId: null, revision: 0 })
}))

vi.mock('#app/data/contentSnapshots/useContentCatalogue', () => ({
  useContentCatalogue: () => ({ items: [], isError: false, isPending: false })
}))

vi.mock('#app/query/createAppQueryClient', async (importOriginal) => {
  const actual = await importOriginal<typeof import('#app/query/createAppQueryClient')>()
  return {
    ...actual,
    createAppQueryClient: () => {
      const client = actual.createAppQueryClient()
      client.setQueryDefaults(['convexQuery', getFunctionName(api.authoring.nodeRuntime.resolve)], {
        queryFn: ({ queryKey }) => convexMocks.nodeRuntimeResolve(queryKey)
      })
      return client
    }
  }
})

const author: AuthSessionUserDto = {
  userId: '13c13d4a-1a19-4cdc-8dc8-a9cac3492b1e',
  role: 'user',
  email: 'author@example.invalid',
  username: 'advanced_author',
  registrationCompleted: true,
  authoringExperience: 'advanced'
}

beforeEach(() => {
  convexMocks.nodeRuntimeResolve
    .mockReset()
    .mockImplementation(async (queryKey: unknown[]) =>
      compactNodeRuntimeResponse(
        await resolveFixtureNodeRuntime(nodeRuntimeResolveRequestDtoSchema.parse(queryKey[2]))
      )
    )
  convexMocks.query
    .mockReset()
    .mockImplementation((_reference, input) =>
      normalizeFixtureNodeRuntimeValues(nodeRuntimeNormalizeValuesRequestDtoSchema.parse(input))
    )
})

describe('field help in the advanced form', () => {
  it('opens a sentence beside a field label and a group heading', async () => {
    const user = userEvent.setup()
    render(
      <TestRouterProvider user={author}>
        <AuthoringLayout
          data={createEditLoaderData('spell', 'ownedDraft').authoringData}
          domain='spell'
          mode='edit'
        />
      </TestRouterProvider>
    )
    const rail = await screen.findByLabelText('Authoring steps navigation', { exact: false })
    const level = await screen.findByRole('button', { name: 'About Level' }, { timeout: 20000 })

    await user.click(level)
    expect(
      await screen.findByText('The lowest spell slot that can cast it. Cantrips use none.')
    ).toBeInTheDocument()

    await user.click(within(rail).getAllByText('School and components').at(-1)!)
    await user.click(
      await screen.findByRole('button', { name: 'About Casting Time' }, { timeout: 10000 })
    )
    expect(
      await screen.findByText('How long the caster spends casting before the spell happens.')
    ).toBeInTheDocument()
  }, 60000)
})

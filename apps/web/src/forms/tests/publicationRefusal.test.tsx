import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { getFunctionName } from 'convex/server'
import { ConvexError } from 'convex/values'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from '@artificer-toolkit/apis/convex/api'
import type { AuthSessionUserDto } from '@artificer-toolkit/schema/api/auth'
import { authoredPublicationRefusalSchema } from '@artificer-toolkit/schema/api/content'
import {
  nodeRuntimeNormalizeValuesRequestDtoSchema,
  nodeRuntimeResolveRequestDtoSchema
} from '@artificer-toolkit/schema/api/nodeRuntime'
import { compactNodeRuntimeResponse } from '@artificer-toolkit/schema/api/nodeRuntimeTransport'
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

const loaderData = createEditLoaderData('class', 'ownedDraft').authoringData
const draft = {
  ...loaderData.draft!,
  baseActiveUpdatedAt: null,
  draftState: 'DRAFT_ONLY' as const
}

const NAME_ISSUE = 'This name cannot be published.'
const UNSHOWN_ISSUE = 'The owner of this record is not valid.'

/** The server's refusal as the Convex client raises it. */
const refusal = new ConvexError(
  authoredPublicationRefusalSchema.parse({
    code: 'PUBLICATION_INVALID',
    issues: [
      { code: 'custom', message: NAME_ISSUE, path: ['label'] },
      { code: 'custom', message: UNSHOWN_ISSUE, path: ['userId'] }
    ]
  })
)

beforeEach(() => {
  convexMocks.mutation.mockReset().mockImplementation(async (_reference, input) => ({
    ...draft,
    ...(input as Record<string, unknown>),
    subjectId: '00000000-0000-4000-8000-0000000000c1'
  }))
  convexMocks.action.mockReset().mockRejectedValue(refusal)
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

describe('a refused activation', () => {
  it('moves to the first refused field, marks it, and clears on edit', async () => {
    const user = userEvent.setup()
    render(
      <TestRouterProvider user={author}>
        <AuthoringLayout
          data={{ ...loaderData, draft, response: null }}
          domain='class'
          mode='edit'
        />
      </TestRouterProvider>
    )
    const rail = await screen.findByLabelText('Authoring steps navigation', { exact: false })
    const items = await within(rail).findAllByText('Features', {}, { timeout: 20000 })
    await user.click(items.at(-1)!)

    const activate = screen.getByRole('button', { name: 'Activate' })
    await waitFor(() => expect(activate).toBeEnabled())
    await user.click(activate)

    const canvas = within(screen.getByTestId('authoring-form-canvas'))
    const name = await canvas.findByRole('textbox', { name: /^name/i }, { timeout: 10000 })
    await waitFor(() =>
      expect(name).toHaveAccessibleDescription(expect.stringContaining(NAME_ISSUE))
    )
    expect(name).toBeInvalid()
    const alert = canvas.getByRole('alert')
    expect(alert).toHaveTextContent(NAME_ISSUE)
    expect(
      within(alert)
        .getAllByRole('listitem')
        .map((item) => item.textContent)
    ).toEqual([`Name: ${NAME_ISSUE}`, `User: ${UNSHOWN_ISSUE}`])

    await user.type(name, ' Revised')
    await waitFor(() => expect(name).not.toBeInvalid())
    expect(canvas.getByRole('alert')).not.toHaveTextContent(NAME_ISSUE)
  }, 60000)

  it('lists every issue on the Guided review, which has no step rail', async () => {
    const user = userEvent.setup()
    render(
      <TestRouterProvider user={{ ...author, authoringExperience: 'guided' }}>
        <AuthoringLayout
          data={{ ...loaderData, draft, response: null }}
          domain='class'
          mode='edit'
        />
      </TestRouterProvider>
    )
    await screen.findByRole('button', { name: 'Next' }, { timeout: 20000 })
    for (let next = screen.queryByRole('button', { name: 'Next' }); next;) {
      await waitFor(() => expect(next).toBeEnabled())
      await user.click(next!)
      next = screen.queryByRole('button', { name: 'Next' })
    }
    const activate = await screen.findByRole('button', { name: 'Activate' })
    await waitFor(() => expect(activate).toBeEnabled())
    await user.click(activate)

    const canvas = within(screen.getByTestId('authoring-form-canvas'))
    await waitFor(() => expect(canvas.getByText(new RegExp(UNSHOWN_ISSUE))).toBeVisible())
    expect(canvas.getByText(new RegExp(NAME_ISSUE))).toBeVisible()
  }, 60000)
})

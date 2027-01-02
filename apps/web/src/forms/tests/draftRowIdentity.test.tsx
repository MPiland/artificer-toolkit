import { render, screen, waitFor, within } from '@testing-library/react'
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

const SUBJECT_ID = '00000000-0000-4000-8000-0000000000c1'
const SECOND_FEATURE_ID = '00000000-0000-4000-8000-0000000000f2'
const MESSAGE = /This row is missing information the app needs/

/**
 * A class draft whose first feature row lost its id and order. A class's features are a list the
 * author reorders by hand, which is the list that cannot draw a row without an id.
 */
function classDraftData(published: boolean) {
  const loaderData = createEditLoaderData('class', 'ownedDraft').authoringData
  const draft = structuredClone(loaderData.draft!)
  const payload = draft.payload as { features: Record<string, unknown>[] }
  const first = payload.features[0]!
  payload.features = [
    { ...first, id: undefined, order: undefined },
    { ...first, id: SECOND_FEATURE_ID, order: 2, label: 'Arcane Recovery' }
  ]
  return {
    ...loaderData,
    draft: published
      ? draft
      : { ...draft, baseActiveUpdatedAt: null, draftState: 'DRAFT_ONLY' as const },
    response: published ? loaderData.response : null
  }
}

async function openFeatures(published: boolean) {
  const user = userEvent.setup()
  render(
    <TestRouterProvider user={author}>
      <AuthoringLayout data={classDraftData(published)} domain='class' mode='edit' />
    </TestRouterProvider>
  )
  await user.click(await screen.findByRole('button', { name: 'Open Features' }, { timeout: 20000 }))
  await screen.findByRole('region', { name: 'Features' })
  return user
}

async function savedFeatures(user: ReturnType<typeof userEvent.setup>) {
  convexMocks.mutation.mockClear()
  await user.click(screen.getByRole('button', { name: 'More actions' }))
  await user.click(await screen.findByRole('menuitem', { name: 'Save Draft' }))
  await waitFor(() => expect(convexMocks.mutation).toHaveBeenCalled())
  const [, args] = convexMocks.mutation.mock.calls.at(-1)!
  return (args as { payload: { features: Record<string, unknown>[] } }).payload.features
}

async function renameFeature(user: ReturnType<typeof userEvent.setup>, from: string, to: string) {
  await user.click(await screen.findByRole('button', { name: `Open ${from}` }))
  const box = within(await screen.findByRole('region', { name: from }))
  const name = await box.findByRole('textbox', { name: /^name/i }, { timeout: 10000 })
  await user.clear(name)
  await user.type(name, to)
}

beforeEach(() => {
  // A save answers with the stored draft.
  convexMocks.mutation.mockReset().mockImplementation(async (_reference, input) => ({
    ...classDraftData(false).draft,
    ...(input as Record<string, unknown>),
    // The stored subject id the publish call names.
    subjectId: SUBJECT_ID
  }))
  convexMocks.action.mockReset().mockImplementation(async (_reference, input) => ({
    publicId: 'class-published',
    subjectId: (input as { subjectId: string }).subjectId,
    unautomatedEffects: []
  }))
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

describe('a stored draft row without its id or order', () => {
  it('gets both on a never-published record, then takes typing and saves', async () => {
    const user = await openFeatures(false)

    await renameFeature(user, 'Spellcasting', 'Ritual Casting')
    const features = await savedFeatures(user)

    expect(features[0]).toMatchObject({ label: 'Ritual Casting', order: 1 })
    expect(features[0]!.id).toMatch(/^[0-9a-f-]{36}$/)
    expect(features[1]).toMatchObject({ id: SECOND_FEATURE_ID, order: 2 })
    expect(screen.queryByText(MESSAGE)).not.toBeInTheDocument()

    const activate = screen.getByRole('button', { name: 'Activate' })
    await waitFor(() => expect(activate).toBeEnabled())
    convexMocks.mutation.mockClear()
    await user.click(activate)
    await waitFor(() => expect(convexMocks.action).toHaveBeenCalled())
    const [, saved] = convexMocks.mutation.mock.calls.at(-1)!
    expect((saved as { payload: { features: unknown[] } }).payload.features).toEqual(features)
    expect(getFunctionName(convexMocks.action.mock.calls.at(-1)![0])).toBe(
      getFunctionName(api.content.classPublicationActions.publishDraft)
    )
  }, 60000)

  it('is left without an id on a published record, and only that row is closed', async () => {
    const user = await openFeatures(true)

    expect(await screen.findByText(MESSAGE)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Open Spellcasting' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Remove Spellcasting' })).toBeInTheDocument()

    await renameFeature(user, 'Arcane Recovery', 'Arcane Study')
    const features = await savedFeatures(user)

    expect(features[0]!.id).toBeUndefined()
    expect(features[0]).toMatchObject({ label: 'Spellcasting', order: 1 })
    expect(features[1]).toMatchObject({ id: SECOND_FEATURE_ID, label: 'Arcane Study', order: 2 })
  }, 60000)
})

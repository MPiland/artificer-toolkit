import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useRouterState } from '@tanstack/react-router'
import {
  nodeRuntimeNormalizeValuesRequestDtoSchema,
  nodeRuntimeResolveRequestDtoSchema
} from '@artificer-toolkit/schema/api/nodeRuntime'
import { compactNodeRuntimeResponse } from '@artificer-toolkit/schema/api/nodeRuntimeTransport'
import { getFunctionName } from 'convex/server'
import { api } from '@artificer-toolkit/apis/convex/api'
import type { AuthSessionUserDto } from '@artificer-toolkit/schema/api/auth'
import { media } from '#app/css/foundations.css'
import {
  authoredCreateRouteLoaderData,
  createEditLoaderData
} from '#domains/authoredRouteStory.fixtures'
import {
  normalizeFixtureNodeRuntimeValues,
  resolveFixtureNodeRuntime
} from '#test/nodeRuntimeResolver'
import '#test/canvasMeasurements'
import { TestRouterProvider } from '#test/TestRouterProvider'
import { AuthoringLayout } from '../layout/AuthoringLayout'
import { AUTHORING_COMPACT_WORKSPACE_QUERY } from '../layout/authoringWorkspace.constants'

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
const spellDraft = () => createEditLoaderData('spell', 'ownedDraft').authoringData

function Pathname() {
  return (
    <output data-testid='pathname'>
      {useRouterState({ select: (state) => state.location.pathname })}
    </output>
  )
}

async function openFireball(initialPath = '/spells') {
  const user = userEvent.setup()
  render(
    <TestRouterProvider initialPath={initialPath} user={author}>
      <AuthoringLayout data={spellDraft()} domain='spell' mode='edit' />
    </TestRouterProvider>
  )
  const box = await screen.findByRole('group', { name: 'Fireball' }, { timeout: 20_000 })
  const name = within(box).getByRole('textbox', { name: /^name/i })
  const button = (label: string) => screen.getByRole('button', { name: label })
  return { user, box, name, button }
}

/** Saves from the layout's header and answers with the payload the draft mutation was given. */
async function saveDraft(user: ReturnType<typeof userEvent.setup>) {
  convexMocks.mutation.mockClear()
  await user.click(screen.getByRole('button', { name: 'Save Draft' }))
  await waitFor(() => expect(convexMocks.mutation).toHaveBeenCalled(), { timeout: 10_000 })
  const [, args] = convexMocks.mutation.mock.calls.at(-1)!
  return (args as { payload: Record<string, unknown> }).payload
}

const isPublish = (reference: unknown) =>
  getFunctionName(reference as Parameters<typeof getFunctionName>[0]) ===
  getFunctionName(api.content.publication.publishDraft)
const publishedWith = () =>
  convexMocks.mutation.mock.calls.find(([reference]) => isPublish(reference))?.[1]

beforeEach(() => {
  // A save answers with the stored draft, and a publication with what it published.
  convexMocks.mutation.mockReset().mockImplementation(async (reference, input) =>
    isPublish(reference)
      ? {
          publicId: 'spell-published',
          subjectId: (input as { subjectId: string }).subjectId,
          unautomatedEffects: []
        }
      : {
          ...spellDraft().draft,
          ...(input as Record<string, unknown>),
          label: (input as { payload: { label: string } }).payload.label,
          publicId: 'moonbeam1',
          // The stored subject id the publication names.
          subjectId: SUBJECT_ID
        }
  )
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

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('the canvas inside the authoring layout', () => {
  it('takes the place of the form at tablet and desktop widths, under the one header', async () => {
    const { button } = await openFireball()

    expect(screen.queryByLabelText('Authoring steps navigation', { exact: false })).toBeNull()
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    expect(screen.getAllByRole('button', { name: 'Activate' })).toHaveLength(1)
    expect(button('Save Draft')).toBeInTheDocument()
    expect(button('Undo')).toHaveAttribute('aria-disabled', 'true')
  }, 60_000)

  it('offers to reset the form but not a step, having no steps to show', async () => {
    const { user, name } = await openFireball()
    await user.type(name, ' II')

    await user.click(await screen.findByRole('button', { name: 'Reset actions' }))
    expect(await screen.findByRole('menuitem', { name: 'Reset form' })).toBeEnabled()
    expect(screen.queryByRole('menuitem', { name: 'Reset step' })).toBeNull()
  }, 60_000)

  it('shows one box to a screen on a phone, under its own bar, in place of the form', async () => {
    const matchMedia = window.matchMedia
    vi.spyOn(window, 'matchMedia').mockImplementation((query) => ({
      ...matchMedia(query),
      matches: query === media.mobile || query === AUTHORING_COMPACT_WORKSPACE_QUERY
    }))
    render(
      <TestRouterProvider user={author}>
        <AuthoringLayout data={spellDraft()} domain='spell' mode='edit' />
      </TestRouterProvider>
    )

    const box = await screen.findByRole('region', { name: 'Fireball' }, { timeout: 20_000 })
    expect(within(box).getByRole('textbox', { name: /^name/i })).toHaveValue('Fireball')
    // Neither the form's steps and step buttons nor the canvas, and the record named and acted on once.
    expect(screen.queryByRole('button', { name: 'Expand Effects' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Back' })).toBeNull()
    expect(screen.queryByRole('group', { name: 'Fireball' })).toBeNull()
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    expect(screen.getAllByRole('button', { name: 'Activate' })).toHaveLength(1)
    expect(screen.getByText('All changes saved')).toBeVisible()

    await userEvent.setup().click(screen.getByRole('button', { name: 'More actions' }))
    expect((await screen.findAllByRole('menuitem')).map((item) => item.textContent)).toEqual([
      'Redo',
      'Save Draft',
      'Duplicate to edit',
      'Show preview',
      'Reset form',
      'Delete'
    ])
  }, 60_000)

  it('opens from a link that names a step of the form', async () => {
    const { name } = await openFireball('/spells?step=effects')

    expect(name).toHaveValue('Fireball')
    expect(screen.queryByRole('alert')).toBeNull()
  }, 60_000)

  it('keeps its undo history and its open boxes when a draft is saved', async () => {
    const { user, box, name, button } = await openFireball()
    const casting = () => within(box).getByRole('button', { name: /^school and components$/i })
    await user.click(casting())
    await user.clear(name)
    await user.type(name, 'Cinderburst')

    expect((await saveDraft(user)).label).toBe('Cinderburst')
    // The save has been taken in: there is nothing left to save.
    await waitFor(() => expect(button('Save Draft')).toBeDisabled(), { timeout: 10_000 })

    expect(casting()).toHaveAttribute('aria-expanded', 'true')
    expect(button('Undo')).toHaveAttribute('aria-disabled', 'false')
    await user.click(button('Undo'))
    expect(name).toHaveValue('Fireball')
    await waitFor(() => expect(button('Save Draft')).toBeEnabled())
  }, 90_000)

  it('saves a draft without the blanks written to show an empty setting', async () => {
    const { user, name } = await openFireball()
    const effect = () => within(screen.getAllByRole('group', { name: /^Saving Throw/ })[0]!)
    const setting = () => effect().getByRole('button', { name: /^resource use/i })
    await waitFor(() => expect(setting()).toBeInTheDocument(), { timeout: 20_000 })
    const stored = structuredClone(spellDraft().draft!.payload) as {
      effects: Record<string, unknown>[]
      label: string
    }
    await user.click(setting())
    expect(setting()).toHaveAttribute('aria-expanded', 'true')
    await user.type(name, '!')

    const payload = (await saveDraft(user)) as typeof stored

    expect(payload.effects[0]).toEqual(stored.effects[0])
    await waitFor(() => expect(setting()).toHaveAttribute('aria-expanded', 'false'))
  }, 90_000)

  it('has nothing to save after an empty setting was only opened, or opened and closed', async () => {
    const { user, button } = await openFireball()
    const effect = () => within(screen.getAllByRole('group', { name: /^Saving Throw/ })[0]!)
    const setting = () => effect().getByRole('button', { name: /^resource use/i })
    await waitFor(() => expect(setting()).toBeInTheDocument(), { timeout: 20_000 })

    await user.click(setting())
    expect(setting()).toHaveAttribute('aria-expanded', 'true')
    expect(button('Save Draft')).toBeDisabled()

    await user.click(setting())
    expect(setting()).toHaveAttribute('aria-expanded', 'false')
    expect(button('Save Draft')).toBeDisabled()
  }, 90_000)

  it('keeps its blanks out of the draft when the window narrows to a phone', async () => {
    const matchMedia = window.matchMedia
    let isPhone = false
    const told = new Set<EventListener>()
    const listener = (tell: EventListenerOrEventListenerObject | null) =>
      typeof tell === 'function' ? tell : undefined
    vi.spyOn(window, 'matchMedia').mockImplementation((query) =>
      query === media.mobile
        ? {
            ...matchMedia(query),
            get matches() {
              return isPhone
            },
            addEventListener: (_type: string, tell: EventListenerOrEventListenerObject | null) => {
              const heard = listener(tell)
              if (heard) told.add(heard)
            },
            removeEventListener: (
              _type: string,
              tell: EventListenerOrEventListenerObject | null
            ) => {
              const heard = listener(tell)
              if (heard) told.delete(heard)
            }
          }
        : matchMedia(query)
    )
    const { user, name } = await openFireball()
    const effect = () => within(screen.getAllByRole('group', { name: /^Saving Throw/ })[0]!)
    const setting = () => effect().getByRole('button', { name: /^resource use/i })
    await waitFor(() => expect(setting()).toBeInTheDocument(), { timeout: 20_000 })
    const stored = structuredClone(spellDraft().draft!.payload) as {
      effects: Record<string, unknown>[]
      label: string
    }
    await user.click(setting())
    expect(setting()).toHaveAttribute('aria-expanded', 'true')
    await user.type(name, '!')

    isPhone = true
    act(() => told.forEach((tell) => tell(Object.assign(new Event('change'), { matches: true }))))
    await waitFor(() => expect(screen.queryByRole('group', { name: /^Fireball/ })).toBeNull())
    expect(
      await screen.findByRole('region', { name: 'Fireball!' }, { timeout: 20_000 })
    ).toBeVisible()

    convexMocks.mutation.mockClear()
    await user.click(screen.getByRole('button', { name: 'More actions' }))
    await user.click(await screen.findByRole('menuitem', { name: 'Save Draft' }))
    await waitFor(() => expect(convexMocks.mutation).toHaveBeenCalled(), { timeout: 10_000 })
    const { payload } = convexMocks.mutation.mock.calls.at(-1)![1] as { payload: typeof stored }
    expect(payload.label).toBe('Fireball!')
    expect(payload.effects[0]).toEqual(stored.effects[0])
  }, 90_000)

  it('waits for a part on its way from the server, and saves the draft with it', async () => {
    const { user, name } = await openFireball()
    await user.type(name, ' II')
    let arrive = () => {}
    const held = new Promise<void>((resolve) => {
      arrive = resolve
    })
    const normalize = convexMocks.query.getMockImplementation()!
    convexMocks.query.mockImplementation(async (reference, input) => {
      await held
      return normalize(reference, input)
    })
    await user.click(
      await screen.findByRole('button', { name: 'Add to On Save Failure' }, { timeout: 20_000 })
    )
    // With portals off, the list sits on the pane, where jsdom cannot take a mouse press.
    fireEvent.click(
      (await screen.findAllByRole('option', { name: /^condition/i }, { timeout: 20_000 }))[0]!
    )
    await waitFor(() => expect(convexMocks.query).toHaveBeenCalled())

    convexMocks.mutation.mockClear()
    await user.click(screen.getByRole('button', { name: 'Save Draft' }))
    expect(convexMocks.mutation).not.toHaveBeenCalled()
    arrive()

    await waitFor(() => expect(convexMocks.mutation).toHaveBeenCalled(), { timeout: 20_000 })
    const [, args] = convexMocks.mutation.mock.calls.at(-1)!
    const { payload } = args as {
      payload: { effects: { paths: { results: { outcomes: unknown[] }[] }[] }[] }
    }
    expect(payload.effects[0]!.paths[0]!.results[0]!.outcomes).toHaveLength(2)
  }, 60_000)

  it('is never held back from Activate, which leads to what is missing', async () => {
    const { user, name, button } = await openFireball()
    await user.clear(name)
    await user.click(
      within(screen.getAllByRole('group', { name: /^Saving Throw/ })[0]!).getByRole('button', {
        name: /^range/i
      })
    )

    expect(button('Activate')).toBeEnabled()
    await user.click(button('Activate'))

    await waitFor(() => expect(name).toHaveFocus(), { timeout: 10_000 })
    expect(screen.getByText('Name is required.')).toBeInTheDocument()
    expect(convexMocks.mutation).not.toHaveBeenCalled()
  }, 90_000)

  it('activates a complete record from the header', async () => {
    const { user, name, button } = await openFireball()
    await user.type(name, '!')

    await user.click(button('Activate'))

    await waitFor(() => expect(publishedWith()).toBeDefined(), { timeout: 10_000 })
    expect(publishedWith()).toMatchObject({ subjectKind: 'SPELL', subjectId: SUBJECT_ID })
    const [, saved] = convexMocks.mutation.mock.calls.find(([reference]) => !isPublish(reference))!
    expect((saved as { payload: { label: string } }).payload.label).toBe('Fireball!')
  }, 90_000)

  it('goes on to the new record when a first draft is saved', async () => {
    const user = userEvent.setup()
    render(
      <TestRouterProvider initialPath='/races/new' user={author}>
        <AuthoringLayout
          data={authoredCreateRouteLoaderData.authoringData}
          domain='race'
          mode='create'
        />
        <Pathname />
      </TestRouterProvider>
    )
    const name = await screen.findByRole('textbox', { name: /^name/i }, { timeout: 20_000 })
    expect(screen.getByRole('button', { name: 'Undo' })).toHaveAttribute('aria-disabled', 'true')
    await user.type(name, 'Moonborn')

    expect((await saveDraft(user)).label).toBe('Moonborn')

    await waitFor(
      () =>
        expect(screen.getByTestId('pathname')).toHaveTextContent('/races/moonbeam1/moonborn/edit'),
      { timeout: 10_000 }
    )
  }, 90_000)

  it('keeps its open boxes over the first save of a new record', async () => {
    const user = userEvent.setup()
    const layout = (registration: Parameters<typeof AuthoringLayout>[0]) => (
      <TestRouterProvider initialPath='/races/new' user={author}>
        <AuthoringLayout key={registration.mode} {...registration} />
      </TestRouterProvider>
    )
    const view = render(
      layout({ data: authoredCreateRouteLoaderData.authoringData, domain: 'race', mode: 'create' })
    )
    const name = () => screen.findByRole('textbox', { name: /^name/i }, { timeout: 20_000 })
    await user.type(await name(), 'Moonborn')
    const setting = () =>
      within(screen.getAllByRole('group')[0]!).getByRole('button', { name: /^basic info/i })
    const image = () => screen.queryByRole('button', { name: /add an image/i })
    // The picture is with the basics, which are closed until asked for.
    expect(image()).toBeNull()
    await user.click(setting())
    expect(setting()).toHaveAttribute('aria-expanded', 'true')
    // A record that was never saved has nothing to attach a picture to yet.
    expect(image()).toBeDisabled()
    const payload = await saveDraft(user)

    // The record's own address draws the layout again, over the draft as it was stored.
    const stored = createEditLoaderData('race', 'ownedDraft').authoringData
    view.rerender(
      layout({
        data: {
          ...stored,
          draft: { ...stored.draft!, label: 'Moonborn', payload, subjectId: String(payload.id) },
          response: null,
          subjectId: String(payload.id)
        },
        domain: 'race',
        mode: 'edit'
      })
    )

    expect(await name()).toHaveValue('Moonborn')
    expect(setting()).toHaveAttribute('aria-expanded', 'true')
    expect(image()).toBeEnabled()
  }, 120_000)

  it('shows a locked record to read, with nothing on it to add, remove, move or change', async () => {
    const user = userEvent.setup()
    render(
      <TestRouterProvider initialPath='/spells' user={author}>
        <AuthoringLayout
          data={createEditLoaderData('spell', 'masterLocked').authoringData}
          domain='spell'
          mode='edit'
        />
      </TestRouterProvider>
    )
    const box = await screen.findByRole('group', { name: 'Fireball' }, { timeout: 20_000 })

    // The layout's own banner and its way to an editable copy stay.
    expect(screen.getByText(/locked for direct editing/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /duplicate/i })).toBeEnabled()
    expect(screen.queryByRole('button', { name: 'Save Draft' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Activate' })).toBeNull()

    const canvas = within(box.closest<HTMLElement>('.react-flow')!)
    for (const name of [/^remove /i, /^duplicate /i, /^move /i, 'Undo', 'Redo'])
      expect(canvas.queryAllByRole('button', { name })).toEqual([])
    // A reader is shown what the record has: no place for a picture it lacks, no unset setting.
    expect(canvas.queryAllByRole('button', { name: /^add /i })).toEqual([])
    expect(canvas.queryByText('Nothing set')).toBeNull()
    expect(within(box).queryByText('Classes')).toBeInTheDocument()
    expect(
      canvas.queryAllByRole('combobox').filter((field) => !field.hasAttribute('disabled'))
    ).toEqual([])

    // What it holds can still be opened and read, and typing changes nothing.
    const name = within(box).getByRole('textbox', { name: /^name/i })
    await user.type(name, ' Two')
    expect(name).toHaveValue('Fireball')
    const setting = within(box).getByRole('button', { name: 'School and components' })
    await user.click(setting)
    expect(setting).toHaveAttribute('aria-expanded', 'true')
    expect(canvas.queryAllByRole('button', { name: /^(add|remove) /i })).toEqual([])
  }, 120_000)

  it('says on a phone that a record is locked, and offers its copy where Activate would be', async () => {
    const matchMedia = window.matchMedia
    vi.spyOn(window, 'matchMedia').mockImplementation((query) => ({
      ...matchMedia(query),
      matches: query === media.mobile || query === AUTHORING_COMPACT_WORKSPACE_QUERY
    }))
    const user = userEvent.setup()
    render(
      <TestRouterProvider initialPath='/spells' user={author}>
        <AuthoringLayout
          data={createEditLoaderData('spell', 'masterLocked').authoringData}
          domain='spell'
          mode='edit'
        />
      </TestRouterProvider>
    )
    const box = await screen.findByRole('region', { name: 'Fireball' }, { timeout: 20_000 })

    // The bar says it, so no notice takes the room over the record.
    expect(screen.getByText('Locked spell')).toBeVisible()
    expect(screen.queryByText(/locked for direct editing/i)).toBeNull()
    expect(screen.queryByRole('button', { name: 'Activate' })).toBeNull()
    expect(screen.getAllByRole('button', { name: 'Duplicate to edit' })).toHaveLength(1)

    // The same on a box further in.
    await user.click(within(box).getByRole('button', { name: /^Open Saving Throw/ }))
    await screen.findByRole('region', { name: /^Saving Throw/ })
    expect(screen.getByText('Locked spell')).toBeVisible()
    expect(screen.getAllByRole('button', { name: 'Duplicate to edit' })).toHaveLength(1)

    // The copy is offered once: the list of the other actions leaves it out.
    await user.click(screen.getByRole('button', { name: 'More actions' }))
    expect((await screen.findAllByRole('menuitem')).map((item) => item.textContent)).toEqual([
      'Show preview'
    ])
    await user.keyboard('{Escape}')

    // While the copy is being made the button says so, and a second press asks for no second copy.
    convexMocks.mutation.mockReset().mockImplementation(() => new Promise(() => undefined))
    const copy = screen.getByRole('button', { name: 'Duplicate to edit' })
    await user.click(copy)
    await waitFor(() => expect(convexMocks.mutation).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(copy).toHaveAttribute('data-loading', 'true'))
    fireEvent.click(copy)
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)))
    expect(convexMocks.mutation).toHaveBeenCalledTimes(1)
  }, 120_000)

  it('offers no copy of a locked record that may not be copied', async () => {
    const matchMedia = window.matchMedia
    vi.spyOn(window, 'matchMedia').mockImplementation((query) => ({
      ...matchMedia(query),
      matches: query === media.mobile || query === AUTHORING_COMPACT_WORKSPACE_QUERY
    }))
    const locked = createEditLoaderData('spell', 'masterLocked').authoringData
    render(
      <TestRouterProvider initialPath='/spells' user={author}>
        <AuthoringLayout
          data={{
            ...locked,
            response: {
              ...locked.response!,
              permissions: { ...locked.response!.permissions!, canCopy: false }
            }
          }}
          domain='spell'
          mode='edit'
        />
      </TestRouterProvider>
    )
    await screen.findByRole('region', { name: 'Fireball' }, { timeout: 20_000 })

    expect(screen.getByText('Locked spell')).toBeVisible()
    expect(screen.queryByRole('button', { name: /duplicate/i })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Activate' })).toBeNull()
  }, 60_000)

  it('says so while its tools load, and offers a retry when they do not', async () => {
    const user = userEvent.setup()
    const failure = new Error('Resolution failed.')
    const waiting: (() => void)[] = []
    convexMocks.nodeRuntimeResolve.mockImplementation(
      () => new Promise((_, reject) => waiting.push(() => reject(failure)))
    )
    render(
      <TestRouterProvider initialPath='/spells' user={author}>
        <AuthoringLayout data={spellDraft()} domain='spell' mode='edit' />
      </TestRouterProvider>
    )

    expect(await screen.findByText('Loading authoring tools…')).toBeInTheDocument()
    convexMocks.nodeRuntimeResolve.mockRejectedValue(failure)
    waiting.forEach((fail) => fail())
    const alert = await screen.findByRole(
      'alert',
      { name: 'Could not load authoring tools' },
      { timeout: 10_000 }
    )
    expect(screen.queryByText('Loading authoring tools…')).toBeNull()
    // The record is still the one that was opened.
    expect(screen.getByRole('heading', { level: 1, name: 'Fireball' })).toBeInTheDocument()

    convexMocks.nodeRuntimeResolve.mockImplementation(async (queryKey: unknown[]) =>
      compactNodeRuntimeResponse(
        await resolveFixtureNodeRuntime(nodeRuntimeResolveRequestDtoSchema.parse(queryKey[2]))
      )
    )
    await user.click(within(alert).getByRole('button', { name: 'Retry' }))

    expect(
      await screen.findByRole('group', { name: 'Fireball' }, { timeout: 20_000 })
    ).toBeInTheDocument()
    expect(screen.queryByText('Could not load authoring tools')).toBeNull()
  }, 120_000)

  it('keeps the preview beside the canvas, and the picture of a stored record on its box', async () => {
    const { user, box } = await openFireball()
    // The preview the form has stays beside the canvas.
    expect(screen.getByRole('complementary', { name: 'Authoring preview' })).toBeInTheDocument()
    // A record whose basics are not a group of their own shows it on the box itself.
    expect(within(box).getByRole('button', { name: /add an image/i })).toBeEnabled()
    await user.click(within(box).getByRole('button', { name: 'School and components' }))
    expect(screen.getAllByRole('button', { name: /add an image/i })).toHaveLength(1)
  }, 90_000)
})

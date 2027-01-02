import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { notifications } from '@mantine/notifications'
import {
  nodeRuntimeNormalizeValuesRequestDtoSchema,
  nodeRuntimeResolveRequestDtoSchema
} from '@artificer-toolkit/schema/api/nodeRuntime'
import { compactNodeRuntimeResponse } from '@artificer-toolkit/schema/api/nodeRuntimeTransport'
import { srdBaselineContent } from '@artificer-toolkit/source-data/srd/index.js'
import { featureDtoSchema } from '@artificer-toolkit/schema/features/feature'
import { defensesFeature } from '@artificer-toolkit/source-data/srd/defenseGrants.js'
import { srdSystemRecord } from '@artificer-toolkit/source-data/srd/vocabulary.js'
import { getFunctionName } from 'convex/server'
import { api } from '@artificer-toolkit/apis/convex/api'
import type { AuthSessionUserDto } from '@artificer-toolkit/schema/api/auth'
import {
  authoredCreateRouteLoaderData,
  authoredEditRouteLoaderData,
  authoredRouteStoryDrafts,
  authoredRouteStoryRecords,
  authoredRouteStorySystem
} from '#domains/authoredRouteStory.fixtures'
import {
  normalizeFixtureNodeRuntimeValues,
  resolveFixtureNodeRuntime
} from '#test/nodeRuntimeResolver'
import '#test/phoneWidth'
import { TestRouterProvider } from '#test/TestRouterProvider'
import { playedFeatureLabels, playedVehicleFeature } from '#test/playedVehicleFeature'
import { AuthoringLayout, AuthoringLayoutContent } from '../layout/AuthoringLayout'
import { AuthoringFormProvider } from '../layout/AuthoringFormProvider'
import { useAuthoringActions } from '../layout/AuthoringFormContext'
import type { AuthoredFormDomain } from '../factories/authoredFormFactories.types'

const convexMocks = vi.hoisted(() => ({
  mutation: vi.fn(),
  nodeRuntimeResolve: vi.fn(),
  query: vi.fn(),
  useContentCatalogue: vi.fn()
}))

/** Renders of each resolved input control, keyed by its label. */
const fieldRenders = vi.hoisted(() => new Map<string, number>())

// Counts renders of the real field control without changing what it renders.
vi.mock('../rendering/ResolvedInputControl', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../rendering/ResolvedInputControl')>()
  return {
    ResolvedInputControl: (props: Parameters<typeof actual.ResolvedInputControl>[0]) => {
      fieldRenders.set(props.node.label, (fieldRenders.get(props.node.label) ?? 0) + 1)
      return <actual.ResolvedInputControl {...props} />
    }
  }
})

vi.mock('convex/react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('convex/react')>()),
  useAction: () => vi.fn(),
  useConvex: () => convexMocks,
  useConvexAuth: () => ({ isAuthenticated: true, isLoading: false }),
  useMutation: () => vi.fn(),
  useQuery: () => ({ assetId: null, revision: 0 })
}))

vi.mock('#app/data/contentSnapshots/useContentCatalogue', () => ({
  useContentCatalogue: convexMocks.useContentCatalogue
}))

vi.mock('#app/query/createAppQueryClient', async (importOriginal) => {
  const actual = await importOriginal<typeof import('#app/query/createAppQueryClient')>()
  return {
    ...actual,
    createAppQueryClient: () => {
      const client = actual.createAppQueryClient()
      client.setQueryDefaults(['convexQuery'], {
        queryFn: () => {
          throw new Error('Unexpected native query in authored layout fixture.')
        }
      })
      client.setQueryDefaults(['convexQuery', getFunctionName(api.authoring.nodeRuntime.resolve)], {
        queryFn: ({ queryKey }) => convexMocks.nodeRuntimeResolve(queryKey)
      })
      return client
    }
  }
})

const DOMAINS = [
  'background',
  'class',
  'creature',
  'equipment',
  'feat',
  'race',
  'spell',
  'vehicle'
] satisfies AuthoredFormDomain[]

const nativeRaceCatalogueItems = [
  {
    activeUpdatedAt: '2026-01-01T00:00:00.000Z',
    category: 'BASE',
    description: 'Elves are magical people of otherworldly grace.',
    id: '00000000-0000-4000-8000-000000000001',
    label: 'Elf',
    permissions: { canCopy: true, canDelete: false, canEdit: false, canView: true },
    provenance: { kind: 'MASTER', ownerUserId: null },
    publicId: 'elf',
    status: 'ACTIVE',
    systemId: authoredRouteStorySystem.id
  },
  {
    activeUpdatedAt: '2026-01-01T00:00:00.000Z',
    category: 'BASE',
    description: 'Owned base race.',
    id: authoredRouteStoryRecords.race.id,
    label: 'Owned base race',
    permissions: { canCopy: true, canDelete: false, canEdit: false, canView: true },
    provenance: { kind: 'OWNED', ownerUserId: 'story-user' },
    publicId: 'current-race',
    status: 'ACTIVE',
    systemId: authoredRouteStorySystem.id
  },
  {
    activeUpdatedAt: '2026-01-01T00:00:00.000Z',
    category: 'SUBRACE',
    description: 'Not a parent.',
    id: '00000000-0000-4000-8000-000000000002',
    label: 'Wood Elf',
    permissions: { canCopy: true, canDelete: false, canEdit: false, canView: true },
    provenance: { kind: 'MASTER', ownerUserId: null },
    publicId: 'wood-elf',
    status: 'ACTIVE',
    systemId: authoredRouteStorySystem.id
  }
]

beforeEach(() => {
  fieldRenders.clear()
  convexMocks.mutation.mockReset().mockResolvedValue(authoredRouteStoryDrafts.race)
  convexMocks.nodeRuntimeResolve.mockReset().mockImplementation(resolveNodeRuntimeQuery)
  convexMocks.query.mockReset().mockImplementation(resolveNormalization)
  convexMocks.useContentCatalogue
    .mockReset()
    .mockImplementation((_subjectKind, { enabled = true } = {}) => ({
      items: enabled ? nativeRaceCatalogueItems : undefined,
      isError: false,
      isPending: false
    }))
})

// The notification list is shared and shows a few at a time, so one test's saves must not queue ahead of the next test's.
afterEach(() => {
  notifications.clean()
})

describe('non-character authored domain layout coverage', () => {
  it.each(DOMAINS)('renders the %s create authoring route data', async (domain) => {
    const user = userEvent.setup()
    useFixtureNodeRuntimeResolver()

    render(<TestRouterProvider>{renderCreateLayout(domain)}</TestRouterProvider>)

    expect(await screen.findByRole('heading', { name: 'How do you want to begin?' })).toHaveFocus()
    expect(screen.getByTestId('authoring-form-canvas')).toBeInTheDocument()
    expect(screen.queryByLabelText('Authoring preview')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^back$/i })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: /^cancel$/i })).toHaveAttribute('href')

    await user.click(screen.getByRole('button', { name: /Start from scratch/i }))
    expect(await screen.findByRole('textbox', { name: /name/i })).toBeInTheDocument()
  })

  it('keeps every effect editor field on its Details page, with Kind first', async () => {
    const user = userEvent.setup()
    useFixtureNodeRuntimeResolver()
    render(
      <TestRouterProvider user={createAdvancedAuthoringUser()}>
        {renderEditLayout('spell')}
      </TestRouterProvider>
    )
    const rail = async () => screen.findByLabelText('Authoring steps navigation', { exact: false })
    const open = async (name: string) => {
      const items = await within(await rail()).findAllByText(name, {}, { timeout: 10000 })
      await user.click(items.at(-1)!)
    }
    const canvas = () => within(screen.getByTestId('authoring-form-canvas'))
    const expectFields = async (labels: readonly string[]) => {
      for (const label of labels) {
        expect(await canvas().findAllByText(label, {}, { timeout: 10000 }), label).not.toHaveLength(
          0
        )
      }
    }

    await open('Effects')
    const effects = await canvas().findAllByRole('button', { name: 'Saving Throw' })
    await user.click(effects.at(-1)!)
    await expectFields(['Kind', 'Trigger', 'Action Cost', 'Targeting'])
    const [kind, trigger] = ['Kind', 'Trigger'].map(
      (label) => canvas().getAllByText(label, { selector: 'label' })[0]!
    )
    expect(kind!.compareDocumentPosition(trigger!)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)

    const paths = await canvas().findAllByText('On Save Failure', {}, { timeout: 10000 })
    await user.click(paths.at(-1)!)
    await expectFields([
      'Outcome Path',
      'Selection Model',
      'Restrictions',
      'Usage Limit',
      'Range Override',
      'Targeting Override',
      'Chosen Item',
      'Limits and requirements'
    ])
    // An outcome row opens in a drawer, so it must not look already opened on the page.
    const damage = canvas().getAllByRole('button', { name: /Damage/ })[0]!
    expect(damage).toHaveTextContent('Edit')
    expect(damage).not.toHaveTextContent('Close')
    await user.click(damage)
    const drawer = within(await screen.findByRole('dialog', { name: /edit damage/i }))
    for (const label of ['Damage Type', 'Damage Dice']) {
      expect(await drawer.findAllByText(label), label).not.toHaveLength(0)
    }
    const pages = within(await rail())
    expect(pages.queryAllByText('Range and targets')).toHaveLength(0)
    expect(pages.queryAllByText('Special cases')).toHaveLength(0)
  }, 30_000)

  it('shows Back after advancing from the first create step', async () => {
    const user = userEvent.setup()
    useFixtureNodeRuntimeResolver()

    render(<TestRouterProvider>{renderCreateLayout('race')}</TestRouterProvider>)

    await user.click(await screen.findByRole('button', { name: /Start from scratch/i }))
    await user.type(await screen.findByRole('textbox', { name: /name/i }), 'Test Race')
    await user.click(screen.getByRole('button', { name: /^next$/i }))

    expect(screen.getByRole('button', { name: /^back$/i })).toBeEnabled()
    expect(screen.getByRole('heading', { level: 1, name: 'Test Race' })).toBeInTheDocument()
  })

  it('keeps starting-point UI state clean until an inline copy is confirmed', async () => {
    const user = userEvent.setup()
    useFixtureNodeRuntimeResolver()
    render(<TestRouterProvider>{renderCreateLayout('race')}</TestRouterProvider>)

    expect(await screen.findByText('Not saved yet')).toBeInTheDocument()
    await user.click(await screen.findByRole('button', { name: /Use an existing race/i }))

    const picker = await screen.findByRole('combobox', { name: /Search races/i })
    expect(picker).toBeInTheDocument()
    expect(screen.getByText(/nothing is copied until you confirm/i)).toBeInTheDocument()
    expect(convexMocks.mutation).not.toHaveBeenCalled()
    expect(convexMocks.useContentCatalogue).toHaveBeenLastCalledWith('RACE', {
      enabled: true,
      systemId: authoredRouteStorySystem.id
    })
    await user.click(picker)
    await user.type(picker, 'Elf')
    await user.click(await screen.findByRole('option', { name: 'Elf', hidden: true }))
    expect(screen.getAllByText('Elf').length).toBeGreaterThanOrEqual(2)
    expect(screen.getByText('SRD')).toBeInTheDocument()
    expect(screen.getByText(/Elves are magical people/i)).toBeInTheDocument()
    expect(screen.getByText('Not saved yet')).toBeInTheDocument()
    expect(convexMocks.mutation).not.toHaveBeenCalled()

    const createCopy = screen.getByRole('button', { name: /Create copy/i })
    expect(createCopy).toBeEnabled()
    await user.click(createCopy)
    await waitFor(() => expect(convexMocks.mutation).toHaveBeenCalledOnce())
    expect(convexMocks.mutation).toHaveBeenCalledWith(expect.anything(), {
      subjectKind: 'RACE',
      subjectId: nativeRaceCatalogueItems[0].id
    })

    expect(screen.queryByText('Could not duplicate that race yet.')).not.toBeInTheDocument()
    expect(screen.queryByText('Unsaved changes')).not.toBeInTheDocument()
  })

  it('loads native Race parents only for a subrace and excludes subrace parents', async () => {
    const user = userEvent.setup()
    useFixtureNodeRuntimeResolver()

    render(<TestRouterProvider>{renderCreateLayout('race')}</TestRouterProvider>)
    await user.click(await screen.findByRole('button', { name: /Start from scratch/i }))
    expect(convexMocks.useContentCatalogue).toHaveBeenLastCalledWith('RACE', {
      enabled: false,
      systemId: authoredRouteStorySystem.id
    })

    await user.click(screen.getByRole('combobox', { name: 'Type' }))
    await user.click(await screen.findByRole('option', { name: 'Subrace', hidden: true }))

    expect(convexMocks.useContentCatalogue).toHaveBeenLastCalledWith('RACE', {
      enabled: true,
      systemId: authoredRouteStorySystem.id
    })
    const parent = screen.getByRole('combobox', { name: 'Parent race' })
    await user.click(parent)
    expect(await screen.findByRole('option', { name: 'Elf', hidden: true })).toBeInTheDocument()
    expect(
      screen.getByRole('option', { name: 'Owned base race', hidden: true })
    ).toBeInTheDocument()
    expect(screen.queryByRole('option', { name: 'Wood Elf', hidden: true })).not.toBeInTheDocument()
  })

  it('updates the live preview title from the current form name', async () => {
    const user = userEvent.setup()
    useFixtureNodeRuntimeResolver()

    render(<TestRouterProvider>{renderCreateLayout('equipment')}</TestRouterProvider>)

    await user.click(await screen.findByRole('button', { name: /Start from scratch/i }))
    expect(screen.queryByLabelText('Authoring preview')).not.toBeInTheDocument()

    await user.type(await screen.findByRole('textbox', { name: /name/i }), 'Moon Blade')

    const preview = await screen.findByLabelText('Authoring preview')
    expect(await within(preview).findByText('Moon Blade')).toBeInTheDocument()
    expect(
      within(preview).getByText('Add a description to preview its reader copy.')
    ).toBeInTheDocument()
  })

  it('updates the Advanced workspace title from the current form name', async () => {
    useFixtureNodeRuntimeResolver()

    render(
      <TestRouterProvider user={createAdvancedAuthoringUser()}>
        {renderCreateLayout('equipment')}
      </TestRouterProvider>
    )

    await userEvent.setup().type(await screen.findByRole('textbox', { name: 'Name' }), 'Moon Blade')

    expect(screen.getByRole('heading', { level: 1, name: 'Moon Blade' })).toBeInTheDocument()
  })

  it('re-renders only the typed field per keystroke and its siblings once per pause (AC 10.2)', async () => {
    useFixtureNodeRuntimeResolver()

    render(
      <TestRouterProvider user={createAdvancedAuthoringUser()}>
        {renderCreateLayout('equipment')}
      </TestRouterProvider>
    )

    const name = await screen.findByRole('textbox', { name: 'Name' })
    await waitFor(() => expect(fieldRenders.size).toBeGreaterThan(1))
    const siblingLabels = [...fieldRenders.keys()].filter((label) => label !== 'Name')
    // TanStack Form builds every field's derived meta (its errors array) on the form's first
    // change, so each field renders once then; later keystrokes keep sibling meta identity.
    fireEvent.change(name, { target: { value: 'M' } })
    await settleFieldRenders()
    fieldRenders.clear()

    // One synchronous change per keystroke: the burst ends well inside one debounce pause.
    const typed = 'Moon Blade'
    for (let length = 2; length <= typed.length; length += 1) {
      fireEvent.change(name, { target: { value: typed.slice(0, length) } })
    }

    expect(name).toHaveValue(typed)
    expect(fieldRenders.get('Name')).toBeGreaterThanOrEqual(typed.length - 1)
    expect(siblingLabels.filter((label) => fieldRenders.has(label))).toEqual([])

    await settleFieldRenders()

    expect(siblingLabels.length).toBeGreaterThan(0)
    expect(
      siblingLabels.filter((label) => (fieldRenders.get(label) ?? 0) > 1),
      'siblings rendered more than once after the pause'
    ).toEqual([])
  }, 20_000)

  it('rejects a blank name when saving or activating instead of defaulting to "Untitled"', async () => {
    const user = userEvent.setup()
    useFixtureNodeRuntimeResolver()

    render(
      <TestRouterProvider user={createAdvancedAuthoringUser()}>
        {renderCreateLayout('equipment')}
      </TestRouterProvider>
    )

    const name = await screen.findByRole('textbox', { name: 'Name' })
    expect(name).toHaveValue('')

    await user.type(name, '   ')
    await saveDraft(user)
    expect((await screen.findAllByText(/Name is required./)).length).toBeGreaterThan(0)
    expect(convexMocks.mutation).not.toHaveBeenCalled()

    // The builder leaves Activate in reach and says what is missing when it is pressed.
    await user.click(screen.getByRole('button', { name: /^activate$/i }))
    expect(await screen.findByText(/^Not activated\..*starting with Name\./)).toBeInTheDocument()
    expect(convexMocks.mutation).not.toHaveBeenCalled()
  })

  it('creates an item only after a System is chosen and a label is given (RELIABILITY-8 journey)', async () => {
    const user = userEvent.setup()
    useFixtureNodeRuntimeResolver()
    const advancedUser = createAdvancedAuthoringUser()
    const { authoringData } = authoredCreateRouteLoaderData
    const createLayout = (system: typeof authoredRouteStorySystem | null) => (
      <TestRouterProvider user={advancedUser}>
        <AuthoringLayout data={{ ...authoringData, system }} domain='equipment' mode='create' />
      </TestRouterProvider>
    )

    // No System on the route: an explicit choice, never the first System in the list.
    const { rerender } = render(createLayout(null))
    const systemChoice = await screen.findByRole('combobox', { name: /Choose the system/ })
    expect(systemChoice).toHaveValue('')
    expect(screen.queryByRole('textbox', { name: 'Name' })).not.toBeInTheDocument()
    expect(convexMocks.mutation).not.toHaveBeenCalled()

    // The route now carries the chosen System: a blank label is a field error, not "Untitled".
    rerender(createLayout(authoredRouteStorySystem))
    const name = await screen.findByRole('textbox', { name: 'Name' })
    await user.type(name, '   ')
    await saveDraft(user)
    expect((await screen.findAllByText(/Name is required./)).length).toBeGreaterThan(0)
    expect(convexMocks.mutation).not.toHaveBeenCalled()

    await user.clear(name)
    await user.type(name, 'Moon Blade')
    await saveDraft(user)
    await waitFor(() => expect(convexMocks.mutation).toHaveBeenCalledOnce())
    expect(convexMocks.mutation.mock.calls[0]?.[1]).toMatchObject({
      payload: { label: 'Moon Blade', systemId: authoredRouteStorySystem.id }
    })
  }, 20_000)

  it('uses natural equipment language in the guided start choice', async () => {
    useFixtureNodeRuntimeResolver()

    render(<TestRouterProvider>{renderCreateLayout('equipment')}</TestRouterProvider>)

    expect(await screen.findByText(/Create a new item,/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Use an existing item/i })).toBeInTheDocument()
    expect(screen.queryByText(/new equipment/i)).not.toBeInTheDocument()
  })

  it('guides a new spell through grouped questions on the canonical form', async () => {
    const user = userEvent.setup()
    useFixtureNodeRuntimeResolver()

    render(<TestRouterProvider>{renderCreateLayout('spell')}</TestRouterProvider>)

    expect(screen.queryByRole('button', { name: /^activate$/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^back$/i })).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Authoring preview')).not.toBeInTheDocument()

    expect(await screen.findByRole('heading', { name: 'How do you want to begin?' })).toHaveFocus()
    await user.click(screen.getByRole('button', { name: /Start from scratch/i }))
    const basicsHeading = await screen.findByRole('heading', { name: 'Start with the basics' })
    expect(basicsHeading).toHaveFocus()
    expect(screen.getByRole('combobox', { name: 'Level' })).toHaveValue('')

    await user.type(screen.getByRole('textbox', { name: 'Spell name' }), 'Ember Thread')
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled()
    await chooseSpellSchool(user)
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled()
    await chooseSpellLevel(user)
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled()
    expect(screen.getByRole('combobox', { name: 'Casting time' })).toHaveValue('')
    await chooseSpellCastingTime(user)
    expect(screen.getByRole('button', { name: 'Next' })).toBeEnabled()
    expect(screen.getByRole('heading', { level: 1, name: 'Ember Thread' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Next' }))
    expect(await screen.findByRole('heading', { name: 'What does the spell do?' })).toHaveFocus()
    expect(screen.queryByLabelText('Authoring preview')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled()

    const damageOutcome = screen.getByRole('button', { name: /Damage/ })
    await user.click(damageOutcome)
    expect(damageOutcome).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Next' })).toBeEnabled()
    expect(screen.queryByLabelText('Authoring preview')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Next' }))
    expect(await screen.findByLabelText('Authoring preview')).toBeInTheDocument()

    const mechanicsHeading = await screen.findByRole('heading', {
      name: 'Describe the mechanics'
    })
    expect(mechanicsHeading).toHaveFocus()
    expect(screen.getByRole('textbox', { name: 'Damage dice' })).toHaveValue('1d6')
    expect(screen.getByRole('textbox', { name: 'Range (feet)' })).toHaveValue('60')

    await user.clear(screen.getByRole('textbox', { name: 'Damage dice' }))
    await user.type(screen.getByRole('textbox', { name: 'Damage dice' }), 'not dice')
    expect(screen.getByText('Enter dice such as 1d6.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled()
    await user.clear(screen.getByRole('textbox', { name: 'Damage dice' }))
    await user.type(screen.getByRole('textbox', { name: 'Damage dice' }), '1d6')

    await user.click(screen.getByRole('button', { name: 'Next' }))
    expect(await screen.findByRole('heading', { name: 'Review your spell' })).toHaveFocus()
    expect(screen.getByText(/one creature within 60 feet/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^activate$/i })).toBeInTheDocument()
  })

  it('saves only what the chosen casting time states after the unit changes (D243)', async () => {
    const user = userEvent.setup()
    useFixtureNodeRuntimeResolver()
    const chooseCastingTime = async (unit: string) => {
      await user.click(screen.getByRole('combobox', { name: 'Casting time' }))
      await user.click(await screen.findByRole('option', { name: unit }))
    }
    const savedCastingTime = async (saves: number) => {
      await user.click(screen.getByRole('button', { name: 'Save Draft' }))
      await waitFor(() => expect(convexMocks.mutation).toHaveBeenCalledTimes(saves))
      const input: { payload: { castingTime: unknown } } =
        convexMocks.mutation.mock.calls[saves - 1]?.[1]
      return input.payload.castingTime
    }

    render(<TestRouterProvider>{renderCreateLayout('spell')}</TestRouterProvider>)

    await user.click(await screen.findByRole('button', { name: /Start from scratch/i }))
    await user.type(await screen.findByRole('textbox', { name: 'Spell name' }), 'Ember Thread')
    await chooseSpellSchool(user)
    await chooseSpellLevel(user)

    await chooseCastingTime('Minutes')
    await user.type(screen.getByRole('textbox', { name: 'How many minutes' }), '10')
    await chooseCastingTime('Reaction')
    expect(await savedCastingTime(1)).toEqual({ unit: 'REACTION' })

    await user.type(
      screen.getByRole('textbox', { name: 'When it can be cast' }),
      'which you take when you are hit'
    )
    await chooseCastingTime('Hours')
    await user.type(screen.getByRole('textbox', { name: 'How many hours' }), '8')
    expect(await savedCastingTime(2)).toEqual({ unit: 'HOUR', amount: 8 })

    await chooseCastingTime('Action')
    expect(await savedCastingTime(3)).toEqual({ unit: 'ACTION' })
  }, 20_000)

  it('shows Guided while the Advanced form model is still resolving', async () => {
    let releaseModel: () => void = () => undefined
    const pendingModel = new Promise<void>((resolve) => {
      releaseModel = resolve
    })

    convexMocks.nodeRuntimeResolve.mockImplementation(async (queryKey) => {
      await pendingModel
      return resolveNodeRuntimeQuery(queryKey)
    })

    render(<TestRouterProvider>{renderCreateLayout('spell')}</TestRouterProvider>)

    try {
      expect(
        await screen.findByRole('heading', { name: 'How do you want to begin?' }, { timeout: 500 })
      ).toBeInTheDocument()
    } finally {
      releaseModel()
    }
  })

  it('shows progress while an Advanced form model is still resolving', async () => {
    let releaseModel: () => void = () => undefined
    const pendingModel = new Promise<void>((resolve) => {
      releaseModel = resolve
    })

    convexMocks.nodeRuntimeResolve.mockImplementation(async (queryKey) => {
      await pendingModel
      return resolveNodeRuntimeQuery(queryKey)
    })

    render(
      <TestRouterProvider user={createAdvancedAuthoringUser()}>
        {renderCreateLayout('equipment')}
      </TestRouterProvider>
    )

    try {
      expect(await screen.findByRole('status')).toHaveTextContent('Loading authoring tools…')
      // The record is named and the guided steps offered before the builder is drawn.
      expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Use guided authoring' })).toBeInTheDocument()
    } finally {
      releaseModel()
    }

    expect(await screen.findByRole('textbox', { name: 'Name' })).toBeInTheDocument()
    // A record without a name is called by its kind, said once.
    const title = screen.getByRole('heading', { level: 1 })
    expect(title).toHaveTextContent('Equipment')
    expect(within(title.parentElement!).getAllByText('Equipment')).toHaveLength(1)
  })

  it('recovers an authoring resolution failure without losing unsaved form values', async () => {
    const user = userEvent.setup()
    convexMocks.nodeRuntimeResolve.mockRejectedValue(new Error('Native resolution failed.'))

    render(<TestRouterProvider>{renderCreateLayout('spell')}</TestRouterProvider>)

    await user.click(await screen.findByRole('button', { name: /Start from scratch/i }))
    await user.type(await screen.findByRole('textbox', { name: 'Spell name' }), 'Unsaved spell')
    await user.click(screen.getByRole('button', { name: /switch to advanced/i }))

    const alert = await screen.findByRole(
      'alert',
      { name: 'Could not load authoring tools' },
      { timeout: 3000 }
    )
    expect(alert).toHaveTextContent('Could not load authoring tools')
    expect(screen.queryByText('Loading authoring tools…')).not.toBeInTheDocument()
    // The record is still named and the way back to the guided steps still offered.
    expect(screen.getByRole('heading', { level: 1, name: 'Unsaved spell' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Use guided authoring' })).toBeInTheDocument()

    useFixtureNodeRuntimeResolver()
    await user.click(within(alert).getByRole('button', { name: 'Retry' }))

    expect(await screen.findByRole('textbox', { name: 'Name' })).toHaveValue('Unsaved spell')
    // The builder's own bar names it once the builder is drawn.
    expect(screen.getAllByRole('heading', { level: 1, name: 'Unsaved spell' })).toHaveLength(1)
    expect(screen.queryByText('Could not load authoring tools')).not.toBeInTheDocument()
  })

  it('preserves a guided spell when switching through Advanced', async () => {
    const user = userEvent.setup()
    useFixtureNodeRuntimeResolver()

    render(<TestRouterProvider>{renderCreateLayout('spell')}</TestRouterProvider>)

    await user.click(await screen.findByRole('button', { name: /switch to advanced/i }))
    await useGuidedAuthoring(user)
    expect(await screen.findByRole('heading', { name: 'How do you want to begin?' })).toHaveFocus()
    await user.click(screen.getByRole('button', { name: /Start from scratch/i }))
    expect(await screen.findByRole('heading', { name: 'Start with the basics' })).toHaveFocus()

    await user.type(screen.getByRole('textbox', { name: 'Spell name' }), 'Ember Thread')
    await chooseSpellSchool(user)
    await chooseSpellLevel(user)
    await chooseSpellCastingTime(user)
    await user.click(screen.getByRole('button', { name: 'Next' }))
    await user.click(await screen.findByRole('button', { name: /Damage/ }))
    await user.click(screen.getByRole('button', { name: 'Next' }))
    await user.click(screen.getByRole('button', { name: /switch to advanced/i }))
    await useGuidedAuthoring(user)

    expect(await screen.findByRole('heading', { name: 'Review your spell' })).toHaveFocus()
    expect(screen.getAllByText('Ember Thread').length).toBeGreaterThan(0)
    expect(screen.getAllByText('1d6').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Fire').length).toBeGreaterThan(0)
  }, 20_000)

  it('returns Guided to its initial question when the canonical form is reset', async () => {
    const user = userEvent.setup()
    useFixtureNodeRuntimeResolver()

    render(<TestRouterProvider>{renderCreateSpellWithResetTrigger()}</TestRouterProvider>)

    await user.click(await screen.findByRole('button', { name: /Start from scratch/i }))
    await user.type(await screen.findByRole('textbox', { name: 'Spell name' }), 'Ember Thread')
    await chooseSpellSchool(user)
    await chooseSpellLevel(user)
    await chooseSpellCastingTime(user)
    await user.click(screen.getByRole('button', { name: 'Next' }))
    await user.click(await screen.findByRole('button', { name: /Damage/ }))
    await user.click(screen.getByRole('button', { name: 'Test reset form' }))

    expect(await screen.findByRole('heading', { name: 'Start with the basics' })).toHaveFocus()
    expect(screen.queryByDisplayValue('Ember Thread')).not.toBeInTheDocument()
    expect(screen.getAllByText('Untitled Spell').length).toBeGreaterThan(0)
  })

  it.each(DOMAINS)('renders the %s edit authoring route data', async (domain) => {
    const user = userEvent.setup()
    useFixtureNodeRuntimeResolver()

    render(<TestRouterProvider>{renderEditLayout(domain)}</TestRouterProvider>)

    expect(
      await screen.findByDisplayValue(authoredRouteStoryRecords[domain].label)
    ).toBeInTheDocument()
    // Where the picture is one of the record's basic fields, it is behind their row.
    const basics = screen.queryByRole('button', { name: 'Basic Info' })
    if (basics) await user.click(basics)
    expect(
      await screen.findByRole('button', { name: /(?:add|change)(?: an)? image/i })
    ).toBeInTheDocument()
    expect(screen.getByTestId('authoring-form-canvas')).toBeInTheDocument()
    // On a phone the record's bar holds what the action bar held.
    expect(screen.getByRole('button', { name: 'Activate' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'More actions' })).toBeInTheDocument()
  })

  it('marks an unchanged submitted draft as saved without reloading the editor', async () => {
    const user = userEvent.setup()
    useFixtureNodeRuntimeResolver()
    render(<TestRouterProvider>{renderEditLayout('spell')}</TestRouterProvider>)

    const name = await screen.findByRole('textbox', { name: /name/i })
    await user.clear(name)
    await user.type(name, 'Saved without reload')
    expect(screen.getByText('Unsaved changes')).toBeInTheDocument()

    await saveDraft(user)

    expect(await screen.findByText('All changes saved')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'More actions' }))
    expect(await screen.findByRole('menuitem', { name: 'Save Draft' })).toBeDisabled()
    expect(name).toHaveValue('Saved without reload')
  }, 20_000)

  it('guards populated Spell material values before deselecting Material', async () => {
    const user = userEvent.setup()
    useFixtureNodeRuntimeResolver()

    render(<TestRouterProvider>{renderEditLayout('spell')}</TestRouterProvider>)

    await user.click(await screen.findByRole('button', { name: 'School and components' }))
    const components = await screen.findByRole('combobox', { name: /components/i })
    expect(screen.getAllByText('a tiny ball of bat guano and sulfur').length).toBeGreaterThan(0)

    await user.click(components)
    await user.keyboard('{Backspace}')
    const confirmation = await screen.findByRole('dialog', { name: /clear these values/i })
    expect(screen.getByText('Material Description')).toBeInTheDocument()

    await user.click(within(confirmation).getByRole('button', { name: /^cancel$/i }))
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: /clear these values/i })).not.toBeInTheDocument()
    })
    expect(screen.getAllByText('a tiny ball of bat guano and sulfur').length).toBeGreaterThan(0)

    await user.click(components)
    await user.keyboard('{Backspace}')
    await user.click(
      within(await screen.findByRole('dialog', { name: /clear these values/i })).getByRole(
        'button',
        { name: /clear and continue/i }
      )
    )

    await waitFor(() => {
      expect(screen.queryByRole('button', { name: /remove material/i })).not.toBeInTheDocument()
      expect(screen.queryByText('Material Description')).not.toBeInTheDocument()
    })
  }, 15_000)

  it('clears an empty Spell material branch without prompting', async () => {
    const user = userEvent.setup()
    useFixtureNodeRuntimeResolver()
    const spell = authoredEditRouteLoaderData.spell.authoringData.response.item
    if (!spell) throw new Error('Expected the owned Spell fixture.')

    render(
      <TestRouterProvider>
        <AuthoringLayout
          data={{
            ...authoredEditRouteLoaderData.spell.authoringData,
            response: {
              ...authoredEditRouteLoaderData.spell.authoringData.response,
              item: { ...spell, materialDescription: '' }
            }
          }}
          domain='spell'
          mode='edit'
        />
      </TestRouterProvider>
    )

    await user.click(await screen.findByRole('button', { name: 'School and components' }))
    const components = await screen.findByRole('combobox', { name: /components/i })
    expect(await screen.findByText('Material Description')).toBeInTheDocument()

    await user.click(components)
    await user.keyboard('{Backspace}')

    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: /clear these values/i })).not.toBeInTheDocument()
      expect(screen.queryByText('Material Description')).not.toBeInTheDocument()
    })
  })

  it('preserves the Spell branch when normalization fails', async () => {
    const user = userEvent.setup()
    useFixtureNodeRuntimeResolver()
    convexMocks.query.mockRejectedValue(new Error('Native normalization failed.'))

    render(<TestRouterProvider>{renderEditLayout('spell')}</TestRouterProvider>)

    await user.click(await screen.findByRole('button', { name: 'School and components' }))
    const components = await screen.findByRole('combobox', { name: /components/i })
    await user.click(components)
    await user.keyboard('{Backspace}')

    expect(await screen.findByText('This change could not be verified. Try again.')).toBeVisible()
    expect(screen.getAllByText('a tiny ball of bat guano and sulfur').length).toBeGreaterThan(0)
  })

  it('submits a Creature loadout hand slot and natural armor bonus from the editor', async () => {
    const user = userEvent.setup()
    useFixtureNodeRuntimeResolver()
    const { authoringData } = authoredEditRouteLoaderData.creature
    const creature = authoringData.response.item
    if (!creature) throw new Error('Expected the owned Creature fixture.')
    const loadoutEntry = {
      id: '00000000-0000-4000-8000-0000000000a1',
      equipmentId: srdBaselineContent.subjects.equipment[0]!.id,
      quantity: 1,
      useState: 'MAIN_HAND' as const,
      attuned: false,
      actionFeatureIds: []
    }

    render(
      <TestRouterProvider>
        <AuthoringLayout
          data={{
            ...authoringData,
            response: {
              ...authoringData.response,
              item: { ...creature, equipmentLoadout: [loadoutEntry] }
            }
          }}
          domain='creature'
          mode='edit'
        />
      </TestRouterProvider>
    )

    await user.click(await screen.findByRole('button', { name: 'Stats' }))
    const naturalArmor = await screen.findByRole('textbox', { name: /natural armor bonus/i })
    await user.clear(naturalArmor)
    await user.type(naturalArmor, '3')

    await user.click(await screen.findByRole('button', { name: 'Open Equipment Loadout' }))
    await user.click(await screen.findByRole('button', { name: /^Open .+, Main hand$/ }))
    const useState = await screen.findByRole('combobox', { name: /use state/i })
    await user.click(useState)
    for (const label of ['Main hand', 'Off hand', 'Carried', 'Worn'])
      expect(await screen.findByRole('option', { name: label })).toBeInTheDocument()
    await user.click(screen.getByRole('option', { name: 'Off hand' }))
    await waitFor(() =>
      expect(screen.getByRole('combobox', { name: /use state/i })).toHaveValue('Off hand')
    )

    await saveDraft(user)

    await waitFor(() => expect(convexMocks.mutation).toHaveBeenCalled())
    expect(convexMocks.mutation.mock.calls.at(-1)?.[1]).toMatchObject({
      payload: {
        naturalArmorBonus: 3,
        equipmentLoadout: [{ ...loadoutEntry, useState: 'OFF_HAND' }]
      }
    })
  }, 20_000)

  it('submits a Creature sense entry added in the editor', async () => {
    const user = userEvent.setup()
    useFixtureNodeRuntimeResolver()
    const { authoringData } = authoredEditRouteLoaderData.creature
    const creature = authoringData.response.item
    if (!creature) throw new Error('Expected the owned Creature fixture.')

    render(
      <TestRouterProvider>
        <AuthoringLayout
          data={{
            ...authoringData,
            response: { ...authoringData.response, item: { ...creature, senses: [] } }
          }}
          domain='creature'
          mode='edit'
        />
      </TestRouterProvider>
    )

    await user.click(await screen.findByRole('button', { name: /add sense/i }))
    // The new sense opens as its own screen.
    await screen.findByRole('region', { name: 'Sense 1' })
    await user.click(await screen.findByRole('combobox', { name: /^sense/i }))
    await user.click(await screen.findByRole('option', { name: 'Darkvision' }))
    await saveDraft(user)

    await waitFor(() => expect(convexMocks.mutation).toHaveBeenCalled())
    // The range is not guessed: the author fills it in before activating.
    expect(convexMocks.mutation.mock.calls.at(-1)?.[1]).not.toHaveProperty('payload.senses.0.range')
    expect(convexMocks.mutation.mock.calls.at(-1)?.[1]).toMatchObject({
      payload: {
        senses: [
          {
            senseDefinitionId: '00000000-0000-0000-000a-000100000000'
          }
        ]
      }
    })
  }, 20_000)

  it('fills in the XP of its challenge rating, and asks for it where the rating has a choice', async () => {
    const { authoringData } = authoredEditRouteLoaderData.creature
    const creature = authoringData.response.item
    if (!creature) throw new Error('Expected the owned Creature fixture.')
    const user = userEvent.setup()
    useFixtureNodeRuntimeResolver()
    const openStats = async (code: string) => {
      const challengeRatingId = srdSystemRecord.challengeRatings.find(
        (rating) => rating.code === code
      )!.id
      const view = render(
        <TestRouterProvider>
          <AuthoringLayout
            data={{
              ...authoringData,
              response: {
                ...authoringData.response,
                item: { ...creature, challengeRatingId, xp: undefined }
              }
            }}
            domain='creature'
            mode='edit'
          />
        </TestRouterProvider>
      )
      await user.click(await screen.findByRole('button', { name: 'Stats' }))
      return view
    }

    const decided = await openStats('CR_5')
    const filledIn = await screen.findByRole('textbox', { name: 'XP' })
    expect(filledIn).toHaveValue('1,800')
    await user.clear(filledIn)
    expect(filledIn).toHaveValue('')
    await user.type(filledIn, '18005')
    expect(filledIn).toHaveValue('18,005')
    await user.clear(filledIn)
    await user.tab()
    expect(filledIn).toHaveValue('1,800')
    decided.unmount()

    await openStats('CR_0')
    const choice = await screen.findByRole('combobox', { name: /^XP/ })
    expect(choice).toHaveValue('')
    await user.click(choice)
    await user.click(await screen.findByRole('option', { name: '10' }))
    expect(choice).toHaveValue('10')
    await user.clear(choice)
    await user.type(choice, '25')
    expect(choice).toHaveValue('25')
  }, 20_000)

  it('asks before a new challenge rating clears the XP its author chose', async () => {
    const user = userEvent.setup()
    useFixtureNodeRuntimeResolver()
    const { authoringData } = authoredEditRouteLoaderData.creature
    const creature = authoringData.response.item
    if (!creature) throw new Error('Expected the owned Creature fixture.')
    const [unrated, rated] = ['CR_0', 'CR_5'].map((code) =>
      srdSystemRecord.challengeRatings.find((rating) => rating.code === code)!
    )
    render(
      <TestRouterProvider>
        <AuthoringLayout
          data={{
            ...authoringData,
            response: {
              ...authoringData.response,
              item: { ...creature, challengeRatingId: unrated!.id, xp: 10 }
            }
          }}
          domain='creature'
          mode='edit'
        />
      </TestRouterProvider>
    )
    await user.click(await screen.findByRole('button', { name: 'Stats' }))
    const rating = await screen.findByRole('combobox', { name: /^challenge rating/i })
    const chooseRated = async () => {
      await user.click(rating)
      await user.click(await screen.findByRole('option', { name: rated!.label }))
      return screen.findByRole('dialog', { name: 'Clear these values?' })
    }

    const refused = await chooseRated()
    expect(refused).toHaveTextContent('Changing Challenge Rating will clear XP.')
    await user.click(within(refused).getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(refused).not.toBeInTheDocument())
    expect(rating).toHaveValue(unrated!.label)
    expect(screen.getByRole('combobox', { name: /^XP/ })).toHaveValue('10')

    await user.click(
      within(await chooseRated()).getByRole('button', { name: 'Clear and continue' })
    )
    await waitFor(() => expect(screen.getByRole('textbox', { name: 'XP' })).toHaveValue('1,800'))
    expect(rating).toHaveValue(rated!.label)

    await saveDraft(user)
    await waitFor(() => expect(convexMocks.mutation).toHaveBeenCalled())
    const saved = convexMocks.mutation.mock.calls.at(-1)?.[1]
    expect(saved).toHaveProperty('payload.challengeRatingId', rated!.id)
    expect(saved).toHaveProperty('payload.xp', undefined)
  }, 20_000)

  it('restricts a creature immunity to attacks without an attack trait', async () => {
    const user = userEvent.setup()
    useFixtureNodeRuntimeResolver()
    const { authoringData } = authoredEditRouteLoaderData.creature
    const creature = authoringData.response.item
    if (!creature) throw new Error('Expected the owned Creature fixture.')
    const { id: bludgeoning } = srdSystemRecord.damageTypes.find(
      ({ code }) => code === 'BLUDGEONING'
    )!
    const hide = featureDtoSchema.parse({
      ...defensesFeature(creature.id, 1, {
        damageDefenses: [{ kind: 'IMMUNITY', damageTypeIds: [bludgeoning] }]
      }),
      label: 'Moonstone Hide'
    })
    render(
      <TestRouterProvider>
        <AuthoringLayout
          data={{
            ...authoringData,
            response: {
              ...authoringData.response,
              item: { ...creature, features: [hide] }
            }
          }}
          domain='creature'
          mode='edit'
        />
      </TestRouterProvider>
    )
    // Each edit resolves the form again before the next control shows.
    const press = async (name: string | RegExp) =>
      user.click(await screen.findByRole('button', { name }, { timeout: 5_000 }))
    const choose = async (field: RegExp, option: string) => {
      await user.click(await screen.findByRole('combobox', { name: field }, { timeout: 5_000 }))
      await user.click(await screen.findByRole('option', { name: option }))
    }
    await press('Open Features')
    await press('Open Moonstone Hide')
    await press('Open Grants')
    await press(/^Open .*Immunity/i)
    await press('Add restrictions')
    await press('Open Option 1')
    await press(/^Open Context/)
    await choose(/^Context/, 'Creature')
    await press('Add requirement')
    await choose(/^Match/, 'Must Not Match')
    await choose(/^Property/, 'Attack Trait')
    await choose(/^Which ones/, 'Only these')
    await choose(/^Attack Traits/, 'Magical')
    await saveDraft(user)
    await waitFor(() => expect(convexMocks.mutation).toHaveBeenCalled())
    expect(convexMocks.mutation.mock.calls.at(-1)?.[1]).toHaveProperty(
      'payload.features.0.grants.modifiers.0.restrictions.groups.0.contexts',
      [
        expect.objectContaining({
          subject: 'CREATURE',
          conditions: [
            expect.objectContaining({
              kind: 'PREDICATE',
              constraint: 'EXCLUDE',
              predicateCode: 'SOURCE_TRAIT',
              authoringModeKind: 'SELECTED',
              traits: ['MAGICAL']
            })
          ]
        })
      ]
    )
  }, 60_000)

  it('restates the order of the rows that stay after a row is removed', async () => {
    const user = userEvent.setup()
    useFixtureNodeRuntimeResolver()
    const { authoringData } = authoredEditRouteLoaderData.creature
    const creature = authoringData.response.item
    if (!creature) throw new Error('Expected the owned Creature fixture.')
    const details = [1, 2, 3].map((order) => ({
      id: `detail-${order}`,
      order,
      label: `Detail ${order}`,
      description: `Description ${order}`
    }))
    render(
      <TestRouterProvider>
        <AuthoringLayout
          data={{
            ...authoringData,
            response: { ...authoringData.response, item: { ...creature, details } }
          }}
          domain='creature'
          mode='edit'
        />
      </TestRouterProvider>
    )

    await user.click(await screen.findByRole('button', { name: 'Open Extra Text' }))
    const [removeFirst] = await screen.findAllByRole('button', { name: /^Remove Detail \d$/ })
    await user.click(removeFirst!)
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: /^remove/i })
    )
    await saveDraft(user)

    await waitFor(() => expect(convexMocks.mutation).toHaveBeenCalled())
    expect(convexMocks.mutation.mock.calls.at(-1)?.[1]).toMatchObject({
      payload: {
        details: [
          { id: 'detail-2', order: 1 },
          { id: 'detail-3', order: 2 }
        ]
      }
    })
  }, 20_000)

  it('offers nothing a Vehicle feature does in play, and saves what one already holds (D250)', async () => {
    const user = userEvent.setup()
    useFixtureNodeRuntimeResolver()
    const { authoringData } = authoredEditRouteLoaderData.vehicle
    const vehicle = authoringData.response.item
    if (!vehicle) throw new Error('Expected the owned Vehicle fixture.')
    render(
      <TestRouterProvider user={createAdvancedAuthoringUser()}>
        <AuthoringLayout
          data={{
            ...authoringData,
            response: {
              ...authoringData.response,
              item: { ...vehicle, features: [playedVehicleFeature] }
            }
          }}
          domain='vehicle'
          mode='edit'
        />
      </TestRouterProvider>
    )

    await user.click(await screen.findByRole('button', { name: 'Open Features' }))
    await user.click(
      await screen.findByRole('button', { name: `Open ${playedVehicleFeature.label}` })
    )
    const feature = within(await screen.findByRole('region', { name: playedVehicleFeature.label }))
    const name = await feature.findByRole('textbox', { name: /^name/i })
    for (const label of playedFeatureLabels)
      expect(screen.queryAllByText(label), label).toHaveLength(0)
    await user.clear(name)
    await user.type(name, 'Healing Figurehead')
    await saveDraft(user)

    await waitFor(() => expect(convexMocks.mutation).toHaveBeenCalled())
    expect(convexMocks.mutation.mock.calls.at(-1)?.[1]).toMatchObject({
      payload: { features: [{ ...playedVehicleFeature, label: 'Healing Figurehead' }] }
    })
  }, 20_000)

  it('renders a freshly added Creature sense editor while the root model has no scope for it', async () => {
    const user = userEvent.setup()
    const { authoringData } = authoredEditRouteLoaderData.creature
    const creature = authoringData.response.item
    if (!creature) throw new Error('Expected the owned Creature fixture.')
    convexMocks.nodeRuntimeResolve.mockImplementation((queryKey: readonly unknown[]) => {
      const { values } = nodeRuntimeResolveRequestDtoSchema.parse(queryKey[2])
      // The root request that includes the new sense never settles, so the root model keeps no
      // scope for the added row.
      if (Array.isArray(values.senses) && values.senses.length > 0)
        return new Promise(() => undefined)
      return resolveNodeRuntimeQuery(queryKey)
    })

    render(
      <TestRouterProvider>
        <AuthoringLayout
          data={{
            ...authoringData,
            response: { ...authoringData.response, item: { ...creature, senses: [] } }
          }}
          domain='creature'
          mode='edit'
        />
      </TestRouterProvider>
    )

    await user.click(await screen.findByRole('link', { name: /^stats/i }))
    await user.click(await screen.findByRole('button', { name: /add sense/i }))
    await user.click(await screen.findByRole('button', { name: /^sense 1/i }))

    expect(
      await screen.findByRole('combobox', { name: /^sense/i }, { timeout: 5000 })
    ).toBeInTheDocument()
  }, 20_000)

  it('loads native Spell copy sources after selection', async () => {
    const user = userEvent.setup()
    useFixtureNodeRuntimeResolver()

    render(<TestRouterProvider>{renderCreateLayout('spell')}</TestRouterProvider>)

    await user.click(await screen.findByRole('button', { name: /Use an existing spell/i }))

    expect(convexMocks.useContentCatalogue).toHaveBeenCalledWith('SPELL', {
      enabled: true,
      systemId: authoredRouteStorySystem.id
    })
  })
})

/** On a phone the draft is saved from the bar's list of more actions. */
async function saveDraft(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: 'More actions' }))
  await user.click(await screen.findByRole('menuitem', { name: 'Save Draft' }))
}

/** On a phone the way back to the guided steps is in the same list. */
async function useGuidedAuthoring(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByRole('button', { name: 'More actions' }))
  await user.click(await screen.findByRole('menuitem', { name: 'Use guided authoring' }))
}

async function chooseSpellLevel(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('combobox', { name: 'Level' }))
  await user.click(await screen.findByRole('option', { name: 'Cantrip' }))
}

async function chooseSpellCastingTime(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('combobox', { name: 'Casting time' }))
  await user.click(await screen.findByRole('option', { name: 'Action' }))
}

async function chooseSpellSchool(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('combobox', { name: /School of magic/ }))
  await user.click(await screen.findByRole('option', { name: 'Evocation' }))
}

/** Waits for in-flight resolutions and a quiet debounce window, so a load spike cannot split a pause. */
async function settleFieldRenders() {
  const countRenders = () => [...fieldRenders.values()].reduce((total, count) => total + count, 0)
  let renders: number
  do {
    renders = countRenders()
    await act(async () => {
      await Promise.allSettled(
        convexMocks.nodeRuntimeResolve.mock.results.map((result) => result.value)
      )
      await new Promise((resolve) => setTimeout(resolve, 500))
    })
  } while (countRenders() !== renders)
}

function useFixtureNodeRuntimeResolver() {
  convexMocks.nodeRuntimeResolve.mockImplementation(resolveNodeRuntimeQuery)
}

async function resolveNodeRuntimeQuery(queryKey: readonly unknown[]) {
  return compactNodeRuntimeResponse(
    await resolveFixtureNodeRuntime(nodeRuntimeResolveRequestDtoSchema.parse(queryKey[2]))
  )
}

function resolveNormalization(reference: Parameters<typeof getFunctionName>[0], input: unknown) {
  if (getFunctionName(reference) !== getFunctionName(api.authoring.nodeRuntime.normalizeValues)) {
    throw new Error('Expected native node-runtime normalization.')
  }
  return normalizeFixtureNodeRuntimeValues(nodeRuntimeNormalizeValuesRequestDtoSchema.parse(input))
}

function renderCreateLayout(domain: AuthoredFormDomain) {
  switch (domain) {
    case 'background':
      return (
        <AuthoringLayout
          data={authoredCreateRouteLoaderData.authoringData}
          domain='background'
          mode='create'
        />
      )
    case 'class':
      return (
        <AuthoringLayout
          data={authoredCreateRouteLoaderData.authoringData}
          domain='class'
          mode='create'
        />
      )
    case 'creature':
      return (
        <AuthoringLayout
          data={authoredCreateRouteLoaderData.authoringData}
          domain='creature'
          mode='create'
        />
      )
    case 'equipment':
      return (
        <AuthoringLayout
          data={authoredCreateRouteLoaderData.authoringData}
          domain='equipment'
          mode='create'
        />
      )
    case 'feat':
      return (
        <AuthoringLayout
          data={authoredCreateRouteLoaderData.authoringData}
          domain='feat'
          mode='create'
        />
      )
    case 'race':
      return (
        <AuthoringLayout
          data={authoredCreateRouteLoaderData.authoringData}
          domain='race'
          mode='create'
        />
      )
    case 'spell':
      return (
        <AuthoringLayout
          data={authoredCreateRouteLoaderData.authoringData}
          domain='spell'
          mode='create'
        />
      )
    case 'vehicle':
      return (
        <AuthoringLayout
          data={authoredCreateRouteLoaderData.authoringData}
          domain='vehicle'
          mode='create'
        />
      )
  }
}

function createAdvancedAuthoringUser(): AuthSessionUserDto {
  return {
    userId: '13c13d4a-1a19-4cdc-8dc8-a9cac3492b1e',
    role: 'user',
    email: 'author@example.invalid',
    username: 'advanced_author',
    registrationCompleted: true,
    authoringExperience: 'advanced'
  }
}

function renderEditLayout(domain: AuthoredFormDomain) {
  switch (domain) {
    case 'background':
      return (
        <AuthoringLayout
          data={authoredEditRouteLoaderData.background.authoringData}
          domain='background'
          mode='edit'
        />
      )
    case 'class':
      return (
        <AuthoringLayout
          data={authoredEditRouteLoaderData.class.authoringData}
          domain='class'
          mode='edit'
        />
      )
    case 'creature':
      return (
        <AuthoringLayout
          data={authoredEditRouteLoaderData.creature.authoringData}
          domain='creature'
          mode='edit'
        />
      )
    case 'equipment':
      return (
        <AuthoringLayout
          data={authoredEditRouteLoaderData.equipment.authoringData}
          domain='equipment'
          mode='edit'
        />
      )
    case 'feat':
      return (
        <AuthoringLayout
          data={authoredEditRouteLoaderData.feat.authoringData}
          domain='feat'
          mode='edit'
        />
      )
    case 'race':
      return (
        <AuthoringLayout
          data={authoredEditRouteLoaderData.race.authoringData}
          domain='race'
          mode='edit'
        />
      )
    case 'spell':
      return (
        <AuthoringLayout
          data={authoredEditRouteLoaderData.spell.authoringData}
          domain='spell'
          mode='edit'
        />
      )
    case 'vehicle':
      return (
        <AuthoringLayout
          data={authoredEditRouteLoaderData.vehicle.authoringData}
          domain='vehicle'
          mode='edit'
        />
      )
  }
}

function renderCreateSpellWithResetTrigger() {
  return (
    <AuthoringFormProvider
      data={authoredCreateRouteLoaderData.authoringData}
      domain='spell'
      mode='create'
    >
      <SpellResetHarness />
    </AuthoringFormProvider>
  )
}

function SpellResetHarness() {
  const { resetForm } = useAuthoringActions()

  return (
    <>
      <button type='button' onClick={() => void resetForm()}>
        Test reset form
      </button>
      <AuthoringLayoutContent />
    </>
  )
}

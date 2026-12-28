import { render, screen, waitFor, within } from '@testing-library/react'
import { MantineProvider } from '@mantine/core'
import userEvent, { type UserEvent } from '@testing-library/user-event'
import { QueryClient, QueryClientProvider, queryOptions } from '@tanstack/react-query'
import { useMemo, type ComponentProps } from 'react'
import { useSelector } from '@tanstack/react-form'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { NodeRuntimeResolveRequestDto } from '@artificer-toolkit/schema/api/nodeRuntime'
import { compactNodeRuntimeResponse } from '@artificer-toolkit/schema/api/nodeRuntimeTransport'
import { proficiencyGrantDtoSchema } from '@artificer-toolkit/schema/grants/proficiency'
import { srdSystemRecord } from '@artificer-toolkit/source-data/srd/vocabulary.js'
import type { GuidedAuthoringFrame } from '#forms/guided/GuidedAuthoringFrame'
import { useAppForm } from '#forms/app-form/AppForm'
import { createInitialSession } from '#forms/layout/authoringSessionState'
import {
  normalizeFixtureNodeRuntimeValues,
  resolveFixtureNodeRuntime
} from '#test/nodeRuntimeResolver'
import { ownedBackgroundFixture } from '../background.fixtures'
import { GuidedBackgroundAuthoring } from './GuidedBackgroundAuthoring'

const mocks = vi.hoisted(() => ({ equipmentOptions: vi.fn(), nodeRuntime: vi.fn() }))

vi.mock('#app/data/equipment/options', () => ({ getEquipmentOptions: mocks.equipmentOptions }))
vi.mock('#app/data/nodeRuntime/queries', () => ({ getNodeRuntimeResolve: mocks.nodeRuntime }))
vi.mock('#forms/AuthoringArtworkControl', () => ({ AuthoringArtworkControl: () => null }))
vi.mock('#forms/guided/GuidedAuthoringFrame', () => ({
  GuidedAuthoringFrame: ({
    children,
    onNext,
    canContinue
  }: ComponentProps<typeof GuidedAuthoringFrame>) => (
    <>
      {children}
      {onNext ? (
        <button disabled={!canContinue} onClick={onNext}>
          Next
        </button>
      ) : null}
    </>
  )
}))

const [fixtureSet] = ownedBackgroundFixture.startingEquipment?.sets ?? []
const selectedItem = {
  id: 'longsword-item',
  order: 1,
  startingEquipmentKind: 'EQUIPMENT',
  selectionKind: 'GRANTED',
  authoringModeKind: 'SELECTED',
  equipmentIds: ['longsword-id'],
  quantity: 3
}
const withItem = {
  ...fixtureSet,
  groups: [
    {
      ...fixtureSet.groups[0],
      options: [{ ...fixtureSet.groups[0].options[0], items: [selectedItem] }]
    }
  ]
}

function Harness({ extraSet, draft }: { extraSet: boolean; draft?: object }) {
  const defaultValues = useMemo<object>(
    () => ({
      ...ownedBackgroundFixture,
      startingEquipment: {
        ...ownedBackgroundFixture.startingEquipment,
        sets: extraSet ? [withItem, { ...withItem, id: 'second-set', order: 2 }] : [withItem]
      },
      ...draft
    }),
    [draft, extraSet]
  )
  const form = useAppForm({ defaultValues, onSubmit: async () => undefined })
  const values = useSelector(form.store, (state) => state.values)
  const session = useMemo(
    () =>
      createInitialSession({
        domain: 'background',
        mode: 'create',
        data: { system: { id: srdSystemRecord.id }, systems: [{ id: srdSystemRecord.id }] }
      }).authoredSession,
    []
  )
  if (!session) throw new Error('Expected background authoring session.')
  return (
    <form.AppForm>
      <GuidedBackgroundAuthoring
        form={form}
        onAdvanced={undefined}
        onStateChange={vi.fn()}
        session={session}
        system={srdSystemRecord}
      />
      <output data-testid='values'>{JSON.stringify(values)}</output>
    </form.AppForm>
  )
}

function savedValues() {
  return JSON.parse(screen.getByTestId('values').textContent ?? '{}')
}

async function openStep(step: 1 | 2, { extraSet = false, draft }: Partial<HarnessProps> = {}) {
  const user = userEvent.setup()
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={client}>
      <MantineProvider env='test'>
        <Harness draft={draft} extraSet={extraSet} />
      </MantineProvider>
    </QueryClientProvider>
  )
  for (let next = 0; next < step; next += 1) {
    await user.click(screen.getByRole('button', { name: 'Next' }))
  }
  return user
}

type HarnessProps = ComponentProps<typeof Harness>

async function pick(user: UserEvent, field: string, option: string) {
  const input = screen.getByRole('combobox', { name: field })
  await waitFor(() => expect(input).toBeEnabled())
  await user.click(input)
  await user.click(await screen.findByRole('option', { name: option }))
  await user.keyboard('{Escape}')
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.equipmentOptions.mockImplementation((systemId) =>
    queryOptions({
      queryKey: ['equipment', systemId ?? null],
      enabled: Boolean(systemId),
      queryFn: async () => [
        { label: 'Longsword', value: 'longsword-id' },
        { label: 'Rope', value: 'rope-id' },
        { label: 'Lantern', value: 'lantern-id' }
      ]
    })
  )
  mocks.nodeRuntime.mockImplementation((request: NodeRuntimeResolveRequestDto, enabled: boolean) =>
    queryOptions({
      queryKey: ['nodeRuntime', request],
      enabled,
      queryFn: async () => compactNodeRuntimeResponse(await resolveFixtureNodeRuntime(request))
    })
  )
})

describe('GuidedBackgroundAuthoring proficiencies', () => {
  it('saves picked skills, a tool and a language as real grants', async () => {
    const user = await openStep(1)

    await pick(user, 'Skills', 'Stealth')
    await pick(user, 'Skills', 'Perception')
    await pick(user, 'Tools', "Thieves' Tools")
    await pick(user, 'Languages', 'Elvish')

    const { proficiencies } = savedValues()
    expect(proficiencies).toEqual([
      expect.objectContaining({
        proficiencyKind: 'SKILL',
        authoringModeKind: 'SELECTED',
        selectionKind: 'GRANTED',
        level: 'FULL',
        skillIds: [expect.any(String), expect.any(String)]
      }),
      expect.objectContaining({
        proficiencyKind: 'EQUIPMENT',
        category: 'TOOL',
        equipmentIds: [expect.any(String)]
      }),
      expect.objectContaining({ proficiencyKind: 'LANGUAGE', languageIds: [expect.any(String)] })
    ])
    for (const grant of proficiencies) proficiencyGrantDtoSchema.parse(grant)

    const ingress = await normalizeFixtureNodeRuntimeValues({
      mapId: 'background',
      values: savedValues()
    })
    expect(ingress.values).toHaveProperty('proficiencies', proficiencies)
  })

  it('offers only tools in the Tools list', async () => {
    const user = await openStep(1)
    const input = screen.getByRole('combobox', { name: 'Tools' })
    await waitFor(() => expect(input).toBeEnabled())
    await user.click(input)

    expect(await screen.findByRole('option', { name: "Thieves' Tools" })).toBeInTheDocument()
    expect(screen.queryByRole('option', { name: 'Longsword' })).not.toBeInTheDocument()
  })

  it('removes a picked skill, and the grant with the last one', async () => {
    const user = await openStep(1)
    await pick(user, 'Skills', 'Stealth')
    await pick(user, 'Skills', 'Perception')

    await pick(user, 'Skills', 'Stealth')
    expect(savedValues().proficiencies[0].skillIds).toHaveLength(1)

    await pick(user, 'Skills', 'Perception')
    expect(savedValues().proficiencies).toEqual([])
  })

  it('lets the player choose a number of skills', async () => {
    const user = await openStep(1)
    const count = screen.getByRole('textbox', { name: 'Skills the player picks' })

    await user.type(count, '2')
    const [grant] = savedValues().proficiencies
    expect(grant).toMatchObject({
      proficiencyKind: 'SKILL',
      authoringModeKind: 'ALL',
      selectionKind: 'CHOSEN',
      selectionDuplicatePolicy: 'UNIQUE',
      count: 2
    })
    proficiencyGrantDtoSchema.parse(grant)

    await user.clear(count)
    expect(savedValues().proficiencies).toEqual([])
  })

  it('keeps grants Guided cannot show and says so', async () => {
    const base = {
      grantKind: 'PROFICIENCY_GRANT',
      selectionKind: 'GRANTED',
      scalingKind: 'NONE',
      authoringModeKind: 'SELECTED'
    }
    const advanced = [
      {
        ...base,
        id: 'half-skill',
        order: 1,
        level: 'HALF',
        rounding: 'DOWN',
        proficiencyKind: 'SKILL',
        skillIds: ['skill-a']
      },
      {
        ...base,
        id: 'weapon',
        order: 2,
        level: 'FULL',
        proficiencyKind: 'EQUIPMENT',
        category: 'WEAPON',
        equipmentIds: ['longsword-id']
      }
    ]
    const user = await openStep(1, { draft: { proficiencies: advanced } })

    await pick(user, 'Skills', 'Stealth')

    expect(savedValues().proficiencies).toEqual([
      ...advanced,
      expect.objectContaining({ level: 'FULL', proficiencyKind: 'SKILL', order: 3 })
    ])
    expect(screen.getByText(/More proficiencies are set in Advanced/)).toBeInTheDocument()
  })

  it('adds, edits and removes description notes', async () => {
    const user = await openStep(1, {
      draft: { details: [{ id: 'first', label: 'Guild contact', description: '', order: 1 }] }
    })

    await user.click(screen.getByRole('button', { name: 'Add note' }))
    const second = screen.getByRole('group', { name: 'Note 2' })
    await user.type(within(second).getByRole('textbox', { name: 'Note name' }), 'Old debt')
    expect(savedValues().details.map((detail: { label: string }) => detail.label)).toEqual([
      'Guild contact',
      'Old debt'
    ])

    await user.click(screen.getByRole('button', { name: 'Remove note 1' }))
    expect(savedValues().details).toEqual([expect.objectContaining({ label: 'Old debt' })])
    expect(screen.queryByText(/More proficiencies/)).not.toBeInTheDocument()
  })
})

describe('GuidedBackgroundAuthoring starting gear', () => {
  it('shows the draft starting item and quantity', async () => {
    await openStep(2)

    await waitFor(() =>
      expect(screen.getByRole('combobox', { name: 'Starting item' })).toHaveValue('Longsword')
    )
    expect(screen.getByRole('textbox', { name: 'Quantity' })).toHaveValue('3')
    expect(screen.queryByText(/Additional starting-equipment choices/)).not.toBeInTheDocument()
  })

  it('flags additional starting-equipment choices as preserved', async () => {
    await openStep(2, { extraSet: true })

    expect(await screen.findByText(/Additional starting-equipment choices/)).toBeInTheDocument()
  })

  it('saves several items with quantities and removes one', async () => {
    const user = await openStep(2, { extraSet: true })
    const secondSet = savedValues().startingEquipment.sets[1]
    const items = () => savedValues().startingEquipment.sets[0].groups[0].options[0].items

    await pick(user, 'Add another item', 'Rope')
    await pick(user, 'Add another item', 'Lantern')
    const rope = screen.getByRole('group', { name: 'Starting item 2' })
    const quantity = within(rope).getByRole('textbox', { name: 'Quantity' })
    await user.clear(quantity)
    await user.type(quantity, '4')

    expect(items()).toEqual([
      expect.objectContaining({ equipmentIds: ['longsword-id'], quantity: 3 }),
      expect.objectContaining({ equipmentIds: ['rope-id'], quantity: 4 }),
      expect.objectContaining({ equipmentIds: ['lantern-id'], quantity: 1 })
    ])

    await user.click(screen.getByRole('button', { name: 'Remove item 1' }))
    expect(items().map((item: { equipmentIds: string[] }) => item.equipmentIds[0])).toEqual([
      'rope-id',
      'lantern-id'
    ])
    expect(savedValues().startingEquipment.sets[1]).toEqual(secondSet)
  })

  it('adds the first item to empty starting equipment', async () => {
    const user = await openStep(2, {
      draft: { startingEquipment: { id: 'equipment', sets: [] } }
    })

    await pick(user, 'Starting item', 'Rope')

    expect(savedValues().startingEquipment.sets[0].groups[0].options[0].items).toEqual([
      expect.objectContaining({ equipmentIds: ['rope-id'], quantity: 1 })
    ])
  })
})

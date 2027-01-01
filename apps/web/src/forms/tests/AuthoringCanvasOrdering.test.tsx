import type { ReactNode } from 'react'
import { act, cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireball } from '@artificer-toolkit/source-data/srd/spells/fireball.js'
import { holdPerson } from '@artificer-toolkit/source-data/srd/spells/hold-person.js'
import { barbarian } from '@artificer-toolkit/source-data/srd/classes/barbarian.js'
import { AuthoringCanvasHarness, fixtureNodeRuntimeClient } from '#test/AuthoringCanvasHarness'
import '#test/canvasMeasurements'
import { TestRouterProvider } from '#test/TestRouterProvider'

type Sortable = { id: string; index: number; initialIndex: number }
type DragEnd = { canceled: boolean; operation: { source: Sortable; target: Sortable } }

// The drag library is the platform here: each provider's drop is replayed by hand.
const drops = vi.hoisted(() => new Map<string, (event: DragEnd) => void>())
vi.mock('@dnd-kit/react', () => ({
  DragDropProvider: ({
    children,
    onDragEnd
  }: {
    children: ReactNode
    onDragEnd: (event: DragEnd) => void
  }) => {
    drops.set('list', onDragEnd)
    return children
  }
}))
/** Every element the drag library was handed as one that moves. */
const movable = vi.hoisted(() => new Set<Element>())
vi.mock('@dnd-kit/react/sortable', () => ({
  isSortable: () => true,
  useSortable: () => ({
    handleRef: vi.fn(),
    isDragging: false,
    ref: (element: Element | null) => void (element && movable.add(element))
  })
}))
vi.mock('convex/react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('convex/react')>()),
  useConvex: () => heldClient
}))

/** Answers as the fixture does, once `held.until` lets it. */
const held: { until?: Promise<void> } = {}
const heldClient: typeof fixtureNodeRuntimeClient = {
  query: async (reference, input) => {
    await held.until
    return fixtureNodeRuntimeClient.query(reference, input)
  }
}

afterEach(() => {
  cleanup()
  movable.clear()
})

const features = barbarian.features!
const labels = features.map((feature) => feature.label)
/** The last feature dragged to the front. */
const dragged = [labels.at(-1)!, ...labels.slice(0, -1)]

describe('arranging a list on the canvas', () => {
  it("drags an effect's connector row and keeps each order equal to its position", async () => {
    const [damage] = fireball.effects!
    const effects = [damage!, { ...holdPerson.effects![0]!, order: 2 }]
    const saved = vi.fn()
    render(
      <TestRouterProvider>
        <AuthoringCanvasHarness
          initialValues={{ ...fireball, effects } as unknown as Record<string, unknown>}
          onSave={saved}
        />
      </TestRouterProvider>
    )
    const root = await screen.findByRole('group', { name: fireball.label })
    await vi.waitFor(() =>
      expect(within(root).getAllByRole('button', { name: /^Reorder / })).toHaveLength(2)
    )

    act(() =>
      drops.get('list')!({
        canceled: false,
        operation: {
          source: { id: effects[1]!.id!, index: 0, initialIndex: 1 },
          target: { id: effects[0]!.id!, index: 0, initialIndex: 0 }
        }
      })
    )
    await userEvent.click(screen.getByRole('button', { name: 'Activate' }))

    await vi.waitFor(() => expect(saved).toHaveBeenCalled(), { timeout: 20_000 })
    const published = saved.mock.lastCall![0].effects as { id: string; order: number }[]
    expect(published.map((effect) => effect.id)).toEqual([effects[1]!.id, effects[0]!.id])
    expect(published.map((effect) => effect.order)).toEqual([1, 2])
  }, 60_000)

  it("keeps a feature's row open through a drag", async () => {
    render(
      <TestRouterProvider>
        <AuthoringCanvasHarness
          initialValues={barbarian as unknown as Record<string, unknown>}
          mapId='class'
          rootKindLabel='Class'
          onSave={vi.fn()}
        />
      </TestRouterProvider>
    )
    // The class's features are a list box of their own, a row each.
    const root = await screen.findByRole(
      'group',
      { name: /^Features, detail of / },
      { timeout: 20_000 }
    )
    const rowOf = (label: string) =>
      within(root).getByRole('button', {
        name: (name) => name.endsWith(`· ${label}`) && /^(Show|Hide) /.test(name)
      })
    const first = features[0]!
    const last = features.length - 1
    await vi.waitFor(() => expect(rowOf(first.label)).toBeInTheDocument())
    // The feature list's own drop, taken before the open row mounts lists of its own.
    const drop = drops.get('list')!
    await userEvent.click(rowOf(first.label))
    expect(rowOf(first.label)).toHaveAttribute('aria-expanded', 'true')
    // The handle only moves its row: a press on it shows and hides nothing.
    const handles = within(root).getAllByRole('button', { name: /^Reorder / })
    await userEvent.click(handles[0]!)
    await userEvent.click(handles.at(-1)!)
    expect(rowOf(first.label)).toHaveAttribute('aria-expanded', 'true')
    expect(rowOf(features[last]!.label)).toHaveAttribute('aria-expanded', 'false')

    act(() =>
      drop({
        canceled: false,
        operation: {
          source: { id: features[last]!.id, index: 0, initialIndex: last },
          target: { id: features[0]!.id, index: 0, initialIndex: 0 }
        }
      })
    )

    await vi.waitFor(() =>
      expect(
        within(root)
          .getAllByRole('button', { name: /^Reorder / })[0]!
          .getAttribute('aria-label')
      ).toContain(features[last]!.label)
    )
    expect(rowOf(first.label)).toHaveAttribute('aria-expanded', 'true')
    expect(rowOf(features[last]!.label)).toHaveAttribute('aria-expanded', 'false')
  }, 60_000)

  it("keeps a box's fields open with their part when parts are reordered", async () => {
    const [damage] = fireball.effects!
    const effects = [
      { ...damage!, label: 'Blast' },
      { ...holdPerson.effects![0]!, label: 'Grip', order: 2 }
    ]
    render(
      <TestRouterProvider>
        <AuthoringCanvasHarness
          initialValues={{ ...fireball, effects } as unknown as Record<string, unknown>}
          onSave={vi.fn()}
        />
      </TestRouterProvider>
    )
    const root = await screen.findByRole('group', { name: fireball.label })
    await vi.waitFor(() =>
      expect(within(root).getAllByRole('button', { name: /^Reorder / })).toHaveLength(2)
    )
    // Each effect's box goes by the name its connector row does.
    const [first, second] = within(root)
      .getAllByRole('button', { name: /^Reorder / })
      .map((handle) => handle.getAttribute('aria-label')!.replace('Reorder ', ''))
    const box = (title: string) =>
      screen.getByRole('group', { name: (name) => name.startsWith(`${title},`) })
    const group = (title: string) => within(box(title)).getByRole('button', { name: /^range/i })
    await within(box(first!)).findByRole('button', { name: /^range/i })
    await userEvent.click(group(first!))

    act(() =>
      drops.get('list')!({
        canceled: false,
        operation: {
          source: { id: effects[1]!.id!, index: 0, initialIndex: 1 },
          target: { id: effects[0]!.id!, index: 0, initialIndex: 0 }
        }
      })
    )

    expect(group(first!)).toHaveAttribute('aria-expanded', 'true')
    expect(group(second!)).toHaveAttribute('aria-expanded', 'false')
  }, 60_000)

  it('takes away a setting that was only looked at, wherever its part was moved to', async () => {
    const [damage] = fireball.effects!
    const effects = [
      { ...damage!, label: 'Blast' },
      { ...holdPerson.effects![0]!, label: 'Grip', order: 2 }
    ]
    const saved = vi.fn()
    render(
      <TestRouterProvider>
        <AuthoringCanvasHarness
          initialValues={{ ...fireball, effects } as unknown as Record<string, unknown>}
          onSave={saved}
        />
      </TestRouterProvider>
    )
    const root = await screen.findByRole('group', { name: fireball.label })
    await vi.waitFor(() =>
      expect(within(root).getAllByRole('button', { name: /^Reorder / })).toHaveLength(2)
    )
    const [first] = within(root)
      .getAllByRole('button', { name: /^Reorder / })
      .map((handle) => handle.getAttribute('aria-label')!.replace('Reorder ', ''))
    const setting = () =>
      within(screen.getByRole('group', { name: (name) => name.startsWith(`${first},`) })).getByRole(
        'button',
        { name: /^resource use/i }
      )
    await vi.waitFor(() => expect(setting()).toBeInTheDocument())
    await userEvent.click(setting())
    expect(setting()).toHaveAttribute('aria-expanded', 'true')

    act(() =>
      drops.get('list')!({
        canceled: false,
        operation: {
          source: { id: effects[1]!.id!, index: 0, initialIndex: 1 },
          target: { id: effects[0]!.id!, index: 0, initialIndex: 0 }
        }
      })
    )
    expect(setting()).toHaveAttribute('aria-expanded', 'true')
    await userEvent.click(setting())
    await userEvent.click(screen.getByRole('button', { name: 'Activate' }))

    await vi.waitFor(() => expect(saved).toHaveBeenCalled(), { timeout: 20_000 })
    const published = saved.mock.lastCall![0].effects as { invocation: { resourceUse?: unknown } }[]
    expect(published.map((effect) => effect.invocation.resourceUse ?? null)).toEqual([null, null])
  }, 60_000)

  it('lets nothing be removed or moved while a new part is on its way', async () => {
    const [damage] = fireball.effects!
    const effects = [
      { ...holdPerson.effects![0]!, label: 'Grip', order: 1 },
      { ...damage!, label: 'Blast', order: 2 }
    ]
    const saved = vi.fn()
    render(
      <TestRouterProvider>
        <AuthoringCanvasHarness
          initialValues={{ ...fireball, effects } as unknown as Record<string, unknown>}
          onSave={saved}
        />
      </TestRouterProvider>
    )
    const root = await screen.findByRole('group', { name: fireball.label })
    await vi.waitFor(() =>
      expect(within(root).getAllByRole('button', { name: /^Reorder / })).toHaveLength(2)
    )
    const second = within(root)
      .getAllByRole('button', { name: /^Reorder / })[1]!
      .getAttribute('aria-label')!
      .replace('Reorder ', '')
    const box = within(screen.getByRole('group', { name: (name) => name.startsWith(`${second},`) }))
    let release = () => {}
    held.until = new Promise((resolve) => {
      release = resolve
    })
    await userEvent.click(
      await box.findByRole('button', { name: 'Add to On Save Failure' }, { timeout: 20_000 })
    )
    const [condition] = await screen.findAllByRole(
      'option',
      { name: /^condition/i },
      { timeout: 20_000 }
    )
    await userEvent.click(condition!)

    // The part was asked for the second effect: the first may not be taken from before it.
    await userEvent.click(within(root).getAllByRole('button', { name: /^Remove / })[0]!)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    act(() =>
      drops.get('list')!({
        canceled: false,
        operation: {
          source: { id: effects[1]!.id!, index: 0, initialIndex: 1 },
          target: { id: effects[0]!.id!, index: 0, initialIndex: 0 }
        }
      })
    )
    release()
    held.until = undefined

    const added = await screen.findByRole(
      'group',
      { name: /^condition.*, under On Save Failure$/i },
      { timeout: 20_000 }
    )
    await userEvent.click(
      await within(added).findByRole('combobox', { name: /^condition/i }, { timeout: 20_000 })
    )
    await userEvent.click(
      await screen.findByRole('option', { name: /^prone/i }, { timeout: 20_000 })
    )
    // Two outcomes of one result are asked how they resolve.
    await userEvent.click(
      await within(screen.getByRole('group', { name: /^Shared settings: / })).findByRole(
        'combobox',
        { name: /^outcome type/i },
        { timeout: 20_000 }
      )
    )
    await userEvent.click(
      await screen.findByRole('option', { name: /^Resolve In Order/ }, { timeout: 20_000 })
    )
    await userEvent.click(screen.getByRole('button', { name: 'Activate' }))
    await vi.waitFor(() => expect(saved).toHaveBeenCalled(), { timeout: 20_000 })
    const published = saved.mock.lastCall![0].effects as { id: string }[]
    expect(published.map((effect) => effect.id)).toEqual(effects.map((effect) => effect.id))
    const conditions = (effect: unknown) =>
      JSON.stringify(effect).match(/"effectKind":"CONDITION"/g)?.length ?? 0
    expect(published.map(conditions)).toEqual([conditions(effects[0]), 1])
  }, 90_000)

  it('hands the drag library rows that lie side by side in their list', async () => {
    const effects = [fireball.effects![0]!, { ...holdPerson.effects![0]!, order: 2 }]
    render(
      <TestRouterProvider>
        <AuthoringCanvasHarness
          initialValues={{ ...fireball, effects } as unknown as Record<string, unknown>}
          onSave={vi.fn()}
        />
      </TestRouterProvider>
    )
    const root = await screen.findByRole('group', { name: fireball.label })
    await vi.waitFor(() =>
      expect(within(root).getAllByRole('button', { name: /^Reorder / })).toHaveLength(2)
    )

    // The library moves a row among its siblings while it is dragged: a row wrapped in an item of
    // its own would be moved out of it, and the list would no longer follow the record.
    const rows = [...movable].filter((element) => root.contains(element))
    expect(rows).toHaveLength(2)
    expect(rows[0]!.parentElement).toBe(rows[1]!.parentElement)
    expect(rows[0]!.parentElement).toHaveRole('list')
  }, 60_000)

  it('adds, opens, closes, removes and undoes by the keyboard alone, and reaches the handle that reorders', async () => {
    const [damage] = fireball.effects!
    const effects = [
      { ...damage!, label: 'Blast' },
      { ...holdPerson.effects![0]!, label: 'Grip', order: 2 }
    ]
    render(
      <TestRouterProvider>
        <AuthoringCanvasHarness
          initialValues={{ ...fireball, effects } as unknown as Record<string, unknown>}
          onSave={vi.fn()}
        />
      </TestRouterProvider>
    )
    const user = userEvent.setup()
    const root = await screen.findByRole('group', { name: fireball.label })
    const handles = () => within(root).getAllByRole('button', { name: /^Reorder / })
    await vi.waitFor(() => expect(handles()).toHaveLength(2))
    const first = handles()[0]!.getAttribute('aria-label')!.replace('Reorder ', '')
    const box = () =>
      within(screen.getByRole('group', { name: (name) => name.startsWith(`${first},`) }))
    const conditions = () =>
      screen.queryAllByRole('group', { name: /^condition.*, under On Save Failure$/i })

    // Add: Escape gives the focus back to the + it was opened from.
    const plus = await box().findByRole(
      'button',
      { name: 'Add to On Save Failure' },
      { timeout: 20_000 }
    )
    plus.focus()
    await user.keyboard('{Enter}')
    await screen.findAllByRole('option', { name: /^condition/i }, { timeout: 20_000 })
    await user.keyboard('{Escape}')
    await vi.waitFor(() => expect(screen.queryByRole('option')).not.toBeInTheDocument())
    expect(plus).toHaveFocus()
    await user.keyboard('{Enter}')
    await screen.findAllByRole('option', { name: /^condition/i }, { timeout: 20_000 })
    await user.keyboard('condition{ArrowDown}{Enter}')
    await vi.waitFor(() => expect(conditions()).toHaveLength(1), { timeout: 20_000 })

    // Open and close a setting: the focus stays on its row.
    const setting = box().getByRole('button', { name: /^resource use/i })
    setting.focus()
    await user.keyboard('{Enter}')
    expect(setting).toHaveAttribute('aria-expanded', 'true')
    await user.keyboard('{Enter}')
    expect(setting).toHaveAttribute('aria-expanded', 'false')
    expect(setting).toHaveFocus()

    // Remove: cancelling gives the focus back to the button that asked.
    const remove = () => within(conditions()[0]!).getByRole('button', { name: /^Remove / })
    remove().focus()
    await user.keyboard('{Enter}')
    const cancel = within(await screen.findByRole('dialog')).getByRole('button', { name: 'Cancel' })
    cancel.focus()
    await user.keyboard('{Enter}')
    await vi.waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    await vi.waitFor(() => expect(remove()).toHaveFocus())
    await user.keyboard('{Enter}')
    within(await screen.findByRole('dialog'))
      .getByRole('button', { name: 'Remove' })
      .focus()
    await user.keyboard('{Enter}')
    await vi.waitFor(() => expect(conditions()).toHaveLength(0))

    // Undo, with the focus on no field.
    await user.keyboard('{Control>}z{/Control}')
    await vi.waitFor(() => expect(conditions()).toHaveLength(1))

    // Reorder: the handle is a stop of its own that says how the keys move its row.
    const handle = handles()[1]!
    handle.focus()
    expect(handle).toHaveFocus()
    expect(document.getElementById(handle.getAttribute('aria-describedby')!)).toHaveTextContent(
      /arrow keys/i
    )
  }, 120_000)

  it("drags a feature's row and keeps each order equal to its position", async () => {
    const saved = vi.fn()
    render(
      <TestRouterProvider>
        <AuthoringCanvasHarness
          initialValues={barbarian as unknown as Record<string, unknown>}
          mapId='class'
          rootKindLabel='Class'
          onSave={saved}
        />
      </TestRouterProvider>
    )

    // The list the class exists to hold is open from the start, in a box of its own.
    const root = await screen.findByRole(
      'group',
      { name: /^Features, detail of / },
      { timeout: 20_000 }
    )
    await within(root).findByRole('button', { name: 'Add feature' })
    expect(screen.queryByRole('button', { name: /^Add Features/ })).not.toBeInTheDocument()
    const handles = () =>
      within(root)
        .getAllByRole('button', { name: /^Reorder / })
        .map((handle) => handle.getAttribute('aria-label')!.replace(/Level \d+ · /, ''))
    await vi.waitFor(() => expect(handles()).toEqual(labels.map((label) => `Reorder ${label}`)))

    const last = features.length - 1
    act(() =>
      drops.get('list')!({
        canceled: false,
        operation: {
          source: { id: features[last]!.id, index: 0, initialIndex: last },
          target: { id: features[0]!.id, index: 0, initialIndex: 0 }
        }
      })
    )

    await vi.waitFor(() => expect(handles()).toEqual(dragged.map((label) => `Reorder ${label}`)))
    await userEvent.click(screen.getByRole('button', { name: 'Activate' }))
    await vi.waitFor(() => expect(saved).toHaveBeenCalled(), { timeout: 20_000 })
    const published = saved.mock.lastCall![0].features as { label: string; order: number }[]
    expect(published.map((feature) => feature.label)).toEqual(dragged)
    expect(published.map((feature) => feature.order)).toEqual(
      published.map((_, index) => index + 1)
    )
  }, 60_000)
})

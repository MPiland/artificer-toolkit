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
vi.mock('@dnd-kit/react/sortable', () => ({
  isSortable: () => true,
  useSortable: () => ({ handleRef: vi.fn(), isDragging: false, ref: vi.fn() })
}))
vi.mock('convex/react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('convex/react')>()),
  useConvex: () => fixtureNodeRuntimeClient
}))

afterEach(cleanup)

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

import type { ReactNode } from 'react'
import { act, cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireball } from '@artificer-toolkit/source-data/srd/spells/fireball.js'
import { holdPerson } from '@artificer-toolkit/source-data/srd/spells/hold-person.js'
import { barbarian } from '@artificer-toolkit/source-data/srd/classes/barbarian.js'
import { AuthoringCanvasHarness, fixtureNodeRuntimeClient } from '#test/AuthoringCanvasHarness'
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

// React Flow keeps a node hidden until it has been measured.
Object.defineProperties(HTMLElement.prototype, {
  offsetWidth: { configurable: true, get: () => 288 },
  offsetHeight: { configurable: true, get: () => 160 }
})
globalThis.ResizeObserver = class implements ResizeObserver {
  constructor(private readonly callback: ResizeObserverCallback) {}
  observe(target: Element) {
    const contentRect = target.getBoundingClientRect()
    queueMicrotask(() => this.callback([{ contentRect, target } as ResizeObserverEntry], this))
  }
  unobserve() {}
  disconnect() {}
}
globalThis.DOMMatrixReadOnly = class {
  m22 = 1
} as unknown as typeof DOMMatrixReadOnly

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

    const root = await screen.findByRole('group', { name: barbarian.label })
    // The list the box exists to hold is on it from the start, behind nothing.
    await within(root).findByRole('button', { name: 'Add feature' })
    expect(within(root).queryByRole('button', { name: /^Add Features/ })).not.toBeInTheDocument()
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

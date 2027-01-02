import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type { ComponentProps } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireball } from '@artificer-toolkit/source-data/srd/spells/fireball.js'
import { AuthoringCanvasHarness, fixtureNodeRuntimeClient } from '#test/AuthoringCanvasHarness'
import '#test/canvasMeasurements'
import { TestRouterProvider } from '#test/TestRouterProvider'

vi.mock('convex/react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('convex/react')>()),
  useConvex: () => fixtureNodeRuntimeClient
}))

/** The title of each box, every time its contents are drawn. */
const drawn = vi.hoisted((): string[] => [])
vi.mock('../canvas/AuthoringCanvasBoxBody', async (importOriginal) => {
  const { AuthoringCanvasBoxBody } =
    await importOriginal<typeof import('../canvas/AuthoringCanvasBoxBody')>()
  return {
    AuthoringCanvasBoxBody: (props: ComponentProps<typeof AuthoringCanvasBoxBody>) => {
      drawn.push(props.data.title)
      return <AuthoringCanvasBoxBody {...props} />
    }
  }
})

afterEach(cleanup)

describe('what selecting a box draws again', () => {
  it('draws only the box that was selected and the one that no longer is', async () => {
    render(
      <TestRouterProvider>
        <AuthoringCanvasHarness initialValues={fireball as unknown as Record<string, unknown>} />
      </TestRouterProvider>
    )
    const root = await screen.findByRole('group', { name: 'Fireball' }, { timeout: 20_000 })
    const [effect] = await screen.findAllByRole(
      'group',
      { name: /^Saving Throw/ },
      { timeout: 20_000 }
    )
    expect(document.querySelectorAll('[data-canvas-node]').length).toBeGreaterThan(3)
    // A box is selected by whatever in it takes the focus.
    act(() => within(effect!).getAllByRole('button')[0]!.focus())
    await waitFor(() => expect(effect).toHaveAttribute('data-selected', 'true'))
    // Whatever the first selection settled has been drawn by now.
    await new Promise((resolve) => setTimeout(resolve, 500))
    drawn.length = 0

    act(() => within(root).getByRole('textbox', { name: /^name/i }).focus())

    await waitFor(() => expect(root).toHaveAttribute('data-selected', 'true'))
    await new Promise((resolve) => setTimeout(resolve, 500))
    expect(effect).not.toHaveAttribute('data-selected')
    expect([...drawn].sort()).toEqual(['Fireball', 'Saving Throw'])
  }, 60_000)

  it('draws no other box again when the list of what a row can hold is opened', async () => {
    render(
      <TestRouterProvider>
        <AuthoringCanvasHarness initialValues={fireball as unknown as Record<string, unknown>} />
      </TestRouterProvider>
    )
    const root = await screen.findByRole('group', { name: 'Fireball' }, { timeout: 20_000 })
    await screen.findAllByRole('group', { name: /^Saving Throw/ }, { timeout: 20_000 })
    expect(document.querySelectorAll('[data-canvas-node]').length).toBeGreaterThan(3)
    const add = within(root).getByRole('button', { name: 'Add effect' })
    // The box is selected before the list is opened, so only the opening is counted.
    act(() => add.focus())
    await waitFor(() => expect(root).toHaveAttribute('data-selected', 'true'))
    await new Promise((resolve) => setTimeout(resolve, 500))
    drawn.length = 0

    fireEvent.click(add)

    expect(await screen.findByRole('listbox')).toBeInTheDocument()
    expect(add).toHaveAttribute('aria-expanded', 'true')
    await new Promise((resolve) => setTimeout(resolve, 500))
    expect(drawn.filter((title) => title !== 'Fireball')).toEqual([])
  }, 60_000)
})

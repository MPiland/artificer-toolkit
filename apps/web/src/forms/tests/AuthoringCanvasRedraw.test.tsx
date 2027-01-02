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

/** The key of each resolve request, every time one is described. */
const asked = vi.hoisted((): string[] => [])
vi.mock('#app/data/nodeRuntime/queries', async (importOriginal) => {
  const queries = await importOriginal<typeof import('#app/data/nodeRuntime/queries')>()
  return {
    ...queries,
    getNodeRuntimeResolve: (...input: Parameters<typeof queries.getNodeRuntimeResolve>) => {
      const options = queries.getNodeRuntimeResolve(...input)
      asked.push(JSON.stringify(options.queryKey))
      return options
    }
  }
})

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

  it('asks for what a row can hold once, however often its list is opened', async () => {
    render(
      <TestRouterProvider>
        <AuthoringCanvasHarness initialValues={fireball as unknown as Record<string, unknown>} />
      </TestRouterProvider>
    )
    const root = await screen.findByRole('group', { name: 'Fireball' }, { timeout: 20_000 })
    const add = within(root).getByRole('button', { name: 'Add effect' })
    await new Promise((resolve) => setTimeout(resolve, 500))
    const described = asked.length

    fireEvent.click(add)
    expect(await screen.findByRole('option', { name: /^Saving Throw/ })).toBeInTheDocument()
    // The list did describe its request, whether or not the canvas had asked the same before.
    expect(asked.length).toBeGreaterThan(described)
    const known = new Set(asked)
    fireEvent.click(add)
    await waitFor(() => expect(screen.queryByRole('listbox')).not.toBeInTheDocument())
    fireEvent.click(add)
    expect(await screen.findByRole('option', { name: /^Saving Throw/ })).toBeInTheDocument()

    expect(asked.filter((key) => !known.has(key))).toEqual([])
  }, 60_000)
})

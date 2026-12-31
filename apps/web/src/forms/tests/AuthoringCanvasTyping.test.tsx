import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireball } from '@artificer-toolkit/source-data/srd/spells/fireball.js'
import { AuthoringCanvasHarness, fixtureNodeRuntimeClient } from '#test/AuthoringCanvasHarness'
import '#test/canvasMeasurements'
import { TestRouterProvider } from '#test/TestRouterProvider'

vi.mock('convex/react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('convex/react')>()),
  useConvex: () => fixtureNodeRuntimeClient
}))

afterEach(cleanup)

type FormValues = Record<string, unknown>

// The tree is drawn a keystroke behind the fields. Each test acts in the same turn as it types,
// before the tree has been drawn again.
describe('acting on the canvas right after typing', () => {
  async function open(label: string) {
    const saved: FormValues[] = []
    render(
      <TestRouterProvider>
        <AuthoringCanvasHarness
          initialValues={{ ...fireball, label }}
          onSave={(value) => saved.push(value)}
        />
      </TestRouterProvider>
    )
    const root = await screen.findByRole('group', { name: label || 'Spell' }, { timeout: 20_000 })
    return { name: within(root).getByRole('textbox', { name: /^name/i }), saved }
  }
  const activate = () => screen.getByRole('button', { name: 'Activate' })

  it('activates with a name typed in the same turn', async () => {
    const { name, saved } = await open('')

    act(() => {
      fireEvent.change(name, { target: { value: 'Firebolt' } })
      fireEvent.click(activate())
    })

    await waitFor(() => expect(saved).toHaveLength(1), { timeout: 20_000 })
    expect(saved[0]).toMatchObject({ label: 'Firebolt' })
    expect(screen.queryByText(/^Not activated/)).toBeNull()
  }, 60_000)

  it('refuses to activate without the name cleared in the same turn', async () => {
    const { name, saved } = await open('Fireball')

    act(() => {
      fireEvent.change(name, { target: { value: '' } })
      fireEvent.click(activate())
    })

    expect(
      await screen.findByText(
        /^Not activated\. Fill in the highlighted fields, starting with Name/,
        {},
        { timeout: 20_000 }
      )
    ).toBeVisible()
    expect(saved).toHaveLength(0)
  }, 60_000)

  it('adds a part beside a name typed in the same turn', async () => {
    const { name, saved } = await open('Fireball')
    const user = userEvent.setup()

    act(() => {
      fireEvent.change(name, { target: { value: 'Firebolt' } })
      fireEvent.click(screen.getByRole('button', { name: 'Add effect' }))
    })
    await user.click(await screen.findByRole('option', { name: /^Ranged Spell Attack/ }))
    await screen.findByRole('group', { name: /^Ranged Spell Attack/ }, { timeout: 20_000 })
    await user.click(activate())

    // The new attack has fields still to fill in, so the values are read from what is asked for.
    await screen.findByText(/^Not activated/, {}, { timeout: 20_000 })
    expect(saved).toHaveLength(0)
    expect(await screen.findByRole('group', { name: 'Firebolt' })).toBeVisible()
    expect(
      screen.getAllByRole('group', { name: /^(Saving Throw|Ranged Spell Attack)/ })
    ).toHaveLength(2)
  }, 90_000)
})

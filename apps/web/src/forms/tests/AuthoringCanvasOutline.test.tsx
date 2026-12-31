import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireball } from '@artificer-toolkit/source-data/srd/spells/fireball.js'
import { media } from '#app/css/foundations.css'
import { AuthoringCanvasHarness, fixtureNodeRuntimeClient } from '#test/AuthoringCanvasHarness'
import '#test/canvasMeasurements'
import { TestRouterProvider } from '#test/TestRouterProvider'

vi.mock('convex/react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('convex/react')>()),
  useConvex: () => fixtureNodeRuntimeClient
}))

// The platform is a phone: the screen answers the app's own phone query.
beforeEach(() => {
  const matchMedia = window.matchMedia
  vi.spyOn(window, 'matchMedia').mockImplementation((query) => ({
    ...matchMedia(query),
    matches: query === media.mobile
  }))
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

async function openOnPhone(initialValues: Record<string, unknown>) {
  render(
    <TestRouterProvider>
      <AuthoringCanvasHarness initialValues={initialValues} />
    </TestRouterProvider>
  )
  const outline = await screen.findByRole('list', { name: 'Spell parts' }, { timeout: 20_000 })
  const titles = () =>
    within(outline)
      .getAllByRole('button')
      .map((row) => row.textContent)
  return { user: userEvent.setup(), outline, titles }
}

describe('the canvas on a phone', () => {
  it('lists every part once, each under the part it belongs to, with what the canvas says of it', async () => {
    const { outline, titles } = await openOnPhone({ ...fireball })

    await waitFor(() => expect(titles()).toHaveLength(6), { timeout: 20_000 })
    expect(titles()).toEqual([
      'Fireball',
      'Saving Throw',
      'Damage',
      'Scaling8d6 at level 3',
      'Damage',
      'Scaling8d6 at level 3'
    ])
    const indents = within(outline)
      .getAllByRole('listitem')
      .map((item) => item.style.paddingInlineStart)
    expect(indents).toEqual(['0rem', '0.875rem', '1.75rem', '2.625rem', '1.75rem', '2.625rem'])
    // No box is drawn beside the list.
    expect(screen.queryByRole('group', { name: 'Fireball' })).toBeNull()
  })

  it("opens a part's sheet with the fields and rows of its box, and closes it with Done", async () => {
    const { user, outline } = await openOnPhone({ ...fireball })
    const [damage] = await within(outline).findAllByRole(
      'button',
      { name: 'Damage' },
      { timeout: 20_000 }
    )

    await user.click(damage!)
    const sheet = await screen.findByRole('dialog', { name: 'Damage' })

    expect(within(sheet).getByRole('combobox', { name: /^damage type/i })).toHaveValue('Fire')
    expect(within(sheet).getByRole('button', { name: 'Range Override' })).toHaveAttribute(
      'aria-expanded',
      'false'
    )
    expect(within(sheet).getByText('8d6 at level 3')).toBeVisible()
    for (const name of ['Duplicate', 'Copy', 'Remove', 'Done'])
      expect(within(sheet).getByRole('button', { name })).toBeEnabled()

    await user.click(within(sheet).getByRole('button', { name: 'Done' }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Damage' })).toBeNull())
  })

  it('lists a part duplicated from its sheet, and takes it away again on undo', async () => {
    const { user, outline, titles } = await openOnPhone({ ...fireball })
    const [damage] = await within(outline).findAllByRole(
      'button',
      { name: 'Damage' },
      { timeout: 20_000 }
    )
    const before = titles()

    await user.click(damage!)
    const sheet = await screen.findByRole('dialog', { name: 'Damage' })
    await user.click(within(sheet).getByRole('button', { name: 'Duplicate' }))

    await waitFor(() => expect(titles().filter((title) => title === 'Damage')).toHaveLength(3), {
      timeout: 20_000
    })
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Done' }))
    await user.click(screen.getByRole('button', { name: /^Undo/ }))
    await waitFor(() => expect(titles()).toEqual(before), { timeout: 20_000 })
  })

  it('answers a failed Activate by opening the sheet of the first empty field', async () => {
    const { user } = await openOnPhone({ ...fireball, label: '' })

    await user.click(screen.getByRole('button', { name: 'Activate' }))

    const sheet = await screen.findByRole('dialog', {}, { timeout: 20_000 })
    const name = within(sheet).getByRole('textbox', { name: /^name/i })
    await waitFor(() => expect(name).toHaveFocus())
    expect(name).toBeInvalid()
  })
})

import { MantineProvider } from '@mantine/core'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireball } from '@artificer-toolkit/source-data/srd/spells/fireball.js'
import { media } from '#app/css/foundations.css'
import { AuthoringCanvasHarness, fixtureNodeRuntimeClient } from '#test/AuthoringCanvasHarness'
import '#test/canvasMeasurements'
import { AuthoringCanvasOutline } from '../canvas/AuthoringCanvasOutline'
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
      .filter((row) => row.hasAttribute('aria-haspopup'))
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

  it('sets every level in from the one over it, however deep, and leaves its name room', () => {
    render(
      <MantineProvider>
        <AuthoringCanvasOutline
          label='Parts'
          openId={undefined}
          spot={undefined}
          onClose={() => undefined}
          onSheet={() => undefined}
          parts={Array.from({ length: 14 }, (_, depth) => ({
            key: String(depth),
            depth,
            title: `Part ${depth}`,
            onOpen: () => undefined
          }))}
        />
      </MantineProvider>
    )
    const indents = screen
      .getAllByRole('listitem')
      .map((item) => Number.parseFloat(item.style.paddingInlineStart))

    for (const [index, indent] of indents.entries())
      if (index > 0) expect(indent, `level ${index}`).toBeGreaterThan(indents[index - 1]!)
    // A 390 px screen is 24.375rem wide: the deepest part keeps well over half of it.
    expect(indents.at(-1)).toBeLessThanOrEqual(8)
  })

  it('opens a sheet without opening the help beside its title', async () => {
    const { user, outline } = await openOnPhone({ ...fireball })
    const [scaling] = await within(outline).findAllByRole(
      'button',
      { name: /^Scaling/ },
      { timeout: 20_000 }
    )

    await user.click(scaling!)
    const sheet = await screen.findByRole('dialog', { name: 'Scaling' })

    // The sheet has taken the focus, and no help was given it or opened.
    await waitFor(() => expect(sheet).toContainElement(document.activeElement as HTMLElement))
    const helps = within(sheet).getAllByRole('button', { name: /^About / })
    expect(helps[0]).toHaveAccessibleName('About Scaling')
    for (const help of helps) {
      expect(help).not.toHaveFocus()
      expect(help).toHaveAttribute('aria-expanded', 'false')
    }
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

  it('hides and shows what a part leads to from the caret on its row, apart from its sheet', async () => {
    const { user, outline, titles } = await openOnPhone({ ...fireball })
    await waitFor(() => expect(titles()).toHaveLength(6), { timeout: 20_000 })

    await user.click(
      within(outline).getByRole('button', { name: 'Hide what Saving Throw leads to' })
    )

    await waitFor(() => expect(titles()).toEqual(['Fireball', 'Saving Throw']))
    expect(screen.queryByRole('dialog')).toBeNull()
    const caret = within(outline).getByRole('button', { name: 'Show what Saving Throw leads to' })
    expect(caret).toHaveAttribute('aria-expanded', 'false')

    await user.click(caret)
    await waitFor(() => expect(titles()).toHaveLength(6))
  })

  it('reaches an empty field in a closed branch on a failed Activate', async () => {
    const unset: Record<string, unknown> = JSON.parse(
      JSON.stringify(fireball).replace(/"damageTypeId":"[^"]+"/, '"damageTypeId":""')
    )
    const { user, outline, titles } = await openOnPhone(unset)
    await user.click(
      await within(outline).findByRole(
        'button',
        { name: 'Hide what Saving Throw leads to' },
        { timeout: 20_000 }
      )
    )
    await waitFor(() => expect(titles()).toHaveLength(2))

    await user.click(screen.getByRole('button', { name: 'Activate' }))

    const sheet = await screen.findByRole('dialog', { name: 'Damage' }, { timeout: 20_000 })
    const type = within(sheet).getByRole('combobox', { name: /^damage type/i })
    await waitFor(() => expect(type).toHaveFocus())
    expect(type).toBeInvalid()
  })

  it('opens what a row leads to from the row, and comes back to the sheet it left', async () => {
    const { user, outline } = await openOnPhone({ ...fireball })
    await user.click(
      await within(outline).findByRole('button', { name: 'Fireball' }, { timeout: 20_000 })
    )
    const sheet = await screen.findByRole('dialog', { name: 'Fireball' })

    await user.click(within(sheet).getByRole('button', { name: 'Open Saving Throw' }))
    const child = await screen.findByRole('dialog', { name: 'Saving Throw' })

    await user.click(within(child).getByRole('button', { name: 'Close' }))
    expect(await screen.findByRole('dialog', { name: 'Fireball' })).toBeVisible()
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Done' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  it('opens the list of parts to add as a sheet under the name of the row', async () => {
    const { user, outline } = await openOnPhone({ ...fireball })
    await user.click(
      await within(outline).findByRole('button', { name: 'Fireball' }, { timeout: 20_000 })
    )
    const sheet = await screen.findByRole('dialog', { name: 'Fireball' })

    await user.click(within(sheet).getByRole('button', { name: 'Add effect' }))

    const add = await screen.findByRole('dialog', { name: 'Add to Effect' })
    expect(within(add).getByRole('textbox', { name: /^Search parts/ })).toBeVisible()
    await user.click(await within(add).findByRole('option', { name: /^Ranged Spell Attack/ }))
    expect(
      await screen.findByRole('dialog', { name: 'Ranged Spell Attack' }, { timeout: 20_000 })
    ).toBeVisible()
  })

  it('shows the parts in the list when a row leads to several, at the first of them', async () => {
    const { user, outline, titles } = await openOnPhone({ ...fireball })
    const [damage] = await within(outline).findAllByRole(
      'button',
      { name: 'Damage' },
      { timeout: 20_000 }
    )
    await user.click(damage!)
    await user.click(
      within(await screen.findByRole('dialog', { name: 'Damage' })).getByRole('button', {
        name: 'Duplicate'
      })
    )
    await waitFor(() => expect(titles().filter((title) => title === 'Damage')).toHaveLength(3), {
      timeout: 20_000
    })
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Done' }))
    await user.click(within(outline).getByRole('button', { name: 'Saving Throw' }))
    const sheet = await screen.findByRole('dialog', { name: 'Saving Throw' })

    // The two that are alike now share one part, whose row leads to both.
    await user.click(within(sheet).getAllByRole('button', { name: /^Open / })[0]!)
    const shared = await screen.findByRole('dialog', { name: /^Shared settings/ })
    await user.click(within(shared).getByRole('button', { name: 'Open Applies to' }))

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    await waitFor(() =>
      expect(within(outline).getAllByRole('button', { name: 'Damage' })[0]).toHaveFocus()
    )
  })
})

import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useRouter } from '@tanstack/react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { drow } from '@artificer-toolkit/source-data/srd/creatures/drow.js'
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

type History = ReturnType<typeof useRouter>['history']

async function openOnPhone(harness: Parameters<typeof AuthoringCanvasHarness>[0]) {
  const browser: { history?: History } = {}
  function Browser() {
    browser.history = useRouter().history
    return null
  }
  render(
    <TestRouterProvider>
      <Browser />
      <AuthoringCanvasHarness {...harness} />
    </TestRouterProvider>
  )
  const user = userEvent.setup()
  /** The one box on screen, once it is the box of that name. */
  const shown = (name: string) => screen.findByRole('region', { name }, { timeout: 20_000 })
  /** Goes through the row of that name, and waits for the screen of the box it leads to. */
  const goInto = async (row: string, name = row) => {
    await user.click(
      await screen.findByRole('button', { name: `Open ${row}` }, { timeout: 20_000 })
    )
    const box = await shown(name)
    await waitFor(() => expect(within(box).getByRole('heading', { name })).toHaveFocus())
    return box
  }
  const path = () =>
    within(screen.getByRole('navigation', { name: 'Path' }))
      .getAllByRole('button')
      .map((step) => step.textContent || step.getAttribute('aria-label'))
  const history = () => browser.history!
  const depth = () => history().location.state.__authoringCanvasDepth ?? 0
  return { user, shown, goInto, path, history, depth }
}

const DROW_PATH = [
  'Drow',
  'Features',
  'Hand Crossbow',
  'Ranged Weapon Attack',
  'Follow-up Save',
  'On Failure',
  'Failed by 5 or more',
  'Unconscious'
]

describe('the canvas on a phone', () => {
  it("shows the record's own box as the whole screen, with the fields and rows of its box", async () => {
    const { shown } = await openOnPhone({ initialValues: { ...fireball } })
    const box = await shown('Fireball')

    expect(screen.getByRole('heading', { level: 1, name: 'Fireball' })).toBeVisible()
    // The bar names the record once; its own box does not say it again.
    expect(within(box).queryByRole('heading')).toBeNull()
    expect(within(box).getByRole('textbox', { name: /^name/i })).toHaveValue('Fireball')
    expect(within(box).getByRole('button', { name: 'Open Saving Throw' })).toBeVisible()
    expect(within(box).getByRole('button', { name: 'Add effect' })).toBeVisible()
    // One box, no canvas beside it and no way back from the first screen.
    expect(document.querySelectorAll('[data-canvas-node]')).toHaveLength(1)
    expect(screen.queryByRole('group', { name: 'Fireball' })).toBeNull()
    expect(screen.queryByRole('navigation', { name: 'Path' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Undo' })).toBeVisible()
    expect(screen.getByRole('button', { name: 'Activate' })).toBeVisible()
  }, 60_000)

  it('goes seven boxes deep and back: by the back arrow, the browser and a step of the path', async () => {
    const { user, shown, goInto, path, history, depth } = await openOnPhone({
      initialValues: structuredClone(drow) as unknown as Record<string, unknown>,
      mapId: 'creature',
      rootKindLabel: 'Creature'
    })
    const root = await shown('Drow')
    const scroller = root.parentElement!
    scroller.scrollTop = 240
    fireEvent.scroll(scroller)

    await goInto('Features')
    expect(scroller.scrollTop).toBe(0)
    await goInto('Hand Crossbow')
    const attack = await goInto('Ranged Weapon Attack')
    // A row that leads to several boxes lists them under it, each gone to by itself.
    const onHit = within(attack).getByRole('button', { name: 'On Hit' })
    if (onHit.getAttribute('aria-expanded') === 'false') await user.click(onHit)
    expect(
      within(await within(attack).findByRole('list', { name: 'On Hit' }))
        .getAllByRole('button')
        .map((part) => part.getAttribute('aria-label'))
    ).toEqual(['Open Damage', 'Open Follow-up Save'])
    await goInto('Follow-up Save')
    await goInto('On Failure')
    const failed = await goInto('Failed by 5 or more')
    const outcomes = within(failed).getByRole('button', { name: 'Outcomes' })
    if (outcomes.getAttribute('aria-expanded') === 'false') await user.click(outcomes)
    const unconscious = await goInto('Unconscious')

    expect(path()).toEqual([`Back to ${DROW_PATH[6]}`, ...DROW_PATH.slice(0, 7)])
    expect(within(unconscious).getByRole('button', { name: 'Open Rouse' })).toBeVisible()
    expect(document.querySelectorAll('[data-canvas-node]')).toHaveLength(1)
    await waitFor(() => expect(depth()).toBe(7))

    await user.click(screen.getByRole('button', { name: 'Back to Failed by 5 or more' }))
    const back = await shown('Failed by 5 or more')
    await waitFor(() =>
      expect(within(back).getByRole('button', { name: 'Open Unconscious' })).toHaveFocus()
    )
    await waitFor(() => expect(depth()).toBe(6))

    history().back()
    const onFailure = await shown('On Failure')
    await waitFor(() =>
      expect(
        within(onFailure).getByRole('button', { name: 'Open Failed by 5 or more' })
      ).toHaveFocus()
    )
    expect(depth()).toBe(5)

    await user.click(
      within(screen.getByRole('navigation', { name: 'Path' })).getByRole('button', {
        name: 'Features'
      })
    )
    const features = await shown('Features')
    await waitFor(() =>
      expect(within(features).getByRole('button', { name: 'Open Hand Crossbow' })).toHaveFocus()
    )
    await waitFor(() => expect(depth()).toBe(1))

    // The last step back is still the record, at the place it was left.
    const { pathname } = history().location
    history().back()
    await shown('Drow')
    expect(history().location.pathname).toBe(pathname)
    expect(depth()).toBe(0)
    expect(scroller.scrollTop).toBe(240)
    expect(screen.queryByRole('navigation', { name: 'Path' })).toBeNull()
  }, 180_000)

  it('cuts a path that does not fit to its last step, and lists every step to go to', async () => {
    // The platform has no layout: every path is wider than its line.
    vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockReturnValue(600)
    const { user, shown, goInto, path } = await openOnPhone({ initialValues: { ...fireball } })
    await shown('Fireball')
    await goInto('Saving Throw')
    await goInto('On Save Failure', 'Damage')

    expect(path()).toEqual(['Back to Saving Throw', 'All 3 steps of the path', 'Saving Throw'])

    await user.click(screen.getByRole('button', { name: 'All 3 steps of the path' }))
    const steps = await screen.findAllByRole('menuitem')
    expect(steps.map((step) => step.textContent)).toEqual(['Fireball', 'Saving Throw', 'Damage'])
    expect(steps.map((step) => step.getAttribute('aria-current'))).toEqual([null, null, 'step'])

    await user.click(steps[0]!)
    await shown('Fireball')
  }, 90_000)

  it('answers a failed Activate from deep in another branch with the screen of the empty field', async () => {
    const unset: Record<string, unknown> = JSON.parse(
      JSON.stringify(fireball).replace(/"damageTypeId":"[^"]+"/, '"damageTypeId":""')
    )
    const { user, shown, goInto, path } = await openOnPhone({ initialValues: unset })
    await shown('Fireball')
    await goInto('Saving Throw')
    const left = await goInto('On Save Success', 'Damage')

    await user.click(screen.getByRole('button', { name: 'Activate' }))

    const type = await screen.findByRole('combobox', { name: /^damage type/i })
    await waitFor(() => expect(type).toHaveFocus(), { timeout: 20_000 })
    expect(type).toBeInvalid()
    // The list of what is wrong waits to be opened, and does not lie over the field.
    expect(screen.getByRole('button', { name: '1 problem to fix' })).toHaveAttribute(
      'aria-expanded',
      'false'
    )
    const box = screen.getByRole('region', { name: 'Damage' })
    expect(box.dataset.canvasNode).not.toBe(left.dataset.canvasNode)
    expect(path()).toEqual(['Back to Saving Throw', 'Fireball', 'Saving Throw'])
  }, 90_000)

  it('opens the screen of a field from the list of what is still needed', async () => {
    const { user, goInto } = await openOnPhone({
      initialValues: { ...fireball, label: '' }
    })
    await goInto('Saving Throw')

    await user.click(screen.getByRole('button', { name: /still needed/ }))
    await user.click(await screen.findByRole('button', { name: /Name$/ }))

    const name = await screen.findByRole('textbox', { name: /^name/i })
    await waitFor(() => expect(name).toHaveFocus())
    expect(screen.getByRole('button', { name: /still needed/ })).toHaveAttribute(
      'aria-expanded',
      'false'
    )
    expect(screen.queryByRole('navigation', { name: 'Path' })).toBeNull()
  }, 90_000)

  it('goes back one step when the box on screen is removed, or an undo takes it away', async () => {
    const { user, shown, goInto, depth } = await openOnPhone({ initialValues: { ...fireball } })
    const root = await shown('Fireball')

    // An added part is gone into; undoing the addition leaves no box to stand on.
    await user.click(within(root).getByRole('button', { name: 'Add effect' }))
    const add = await screen.findByRole('dialog', { name: 'Add to Effect' })
    await user.click(await within(add).findByRole('option', { name: /^Ranged Spell Attack/ }))
    await shown('Ranged Spell Attack')
    await waitFor(() => expect(depth()).toBe(1))
    await user.click(screen.getByRole('button', { name: 'Undo' }))
    await shown('Fireball')
    await waitFor(() => expect(depth()).toBe(0))

    await goInto('Saving Throw')
    await goInto('On Save Failure', 'Damage')
    await user.click(screen.getByRole('button', { name: 'Remove Damage' }))
    await user.click(
      within(await screen.findByRole('dialog', { name: 'Remove Damage?' })).getByRole('button', {
        name: 'Remove'
      })
    )

    await shown('Saving Throw')
    await waitFor(() => expect(depth()).toBe(1))
  }, 120_000)
  it('goes back a screen by the browser with unsaved changes, without being asked to leave', async () => {
    const { user, shown, goInto, history, depth } = await openOnPhone({
      initialValues: { ...fireball }
    })
    const root = await shown('Fireball')
    await user.type(within(root).getByRole('textbox', { name: /^name/i }), ' II')
    await goInto('Saving Throw')
    await waitFor(() => expect(depth()).toBe(1))

    history().back()

    const back = await shown('Fireball II')
    expect(within(back).getByRole('textbox', { name: /^name/i })).toHaveValue('Fireball II')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(depth()).toBe(0)
  }, 90_000)
})

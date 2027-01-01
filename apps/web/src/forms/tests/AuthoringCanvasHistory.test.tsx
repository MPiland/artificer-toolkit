import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireball } from '@artificer-toolkit/source-data/srd/spells/fireball.js'
import { AuthoringCanvasHarness, fixtureNodeRuntimeClient } from '#test/AuthoringCanvasHarness'
import { isTextEntry } from '../canvas/useCanvasHistory'
import '#test/canvasMeasurements'
import { TestRouterProvider } from '#test/TestRouterProvider'

vi.mock('convex/react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('convex/react')>()),
  useConvex: () => fixtureNodeRuntimeClient
}))

afterEach(cleanup)

type FormValues = Record<string, unknown>

async function openFireball() {
  const saved: FormValues[] = []
  render(
    <TestRouterProvider>
      <AuthoringCanvasHarness
        initialValues={fireball as unknown as FormValues}
        onSave={(value) => saved.push(value)}
      />
    </TestRouterProvider>
  )
  const user = userEvent.setup()
  await screen.findByRole('group', { name: 'Fireball' }, { timeout: 20_000 })
  const save = async () => {
    const count = saved.length
    await user.click(screen.getByRole('button', { name: 'Activate' }))
    await waitFor(() => expect(saved.length).toBe(count + 1), { timeout: 10_000 })
    return saved.at(-1) as typeof fireball
  }
  const button = (name: string) => screen.getByRole('button', { name })
  return { user, save, button }
}

describe('undo and redo on the canvas', () => {
  it('has nothing to undo until the author changes something', async () => {
    const { button } = await openFireball()

    expect(button('Undo')).toHaveAttribute('aria-disabled', 'true')
    expect(button('Redo')).toHaveAttribute('aria-disabled', 'true')
  }, 60_000)

  it('takes back a run of typing as one step and puts it back again', async () => {
    const { user, save, button } = await openFireball()
    const name = within(screen.getByRole('group', { name: 'Fireball' })).getByRole('textbox', {
      name: /^name/i
    })
    await user.clear(name)
    await user.type(name, 'Cinderburst')

    await user.click(button('Undo'))

    expect(name).toHaveValue('Fireball')
    expect(button('Undo')).toHaveAttribute('aria-disabled', 'true')
    await user.click(button('Redo'))
    expect(name).toHaveValue('Cinderburst')
    expect(button('Redo')).toHaveAttribute('aria-disabled', 'true')
    expect((await save()).label).toBe('Cinderburst')
  }, 60_000)

  it('keeps the focus on Undo and on Redo when each has nothing left to do', async () => {
    const { user, button } = await openFireball()
    const name = within(screen.getByRole('group', { name: 'Fireball' })).getByRole('textbox', {
      name: /^name/i
    })
    await user.clear(name)
    await user.type(name, 'Cinderburst')

    // A browser takes the focus off a button that is disabled under it, and the next Tab would
    // start again from the top of the page: the button stays a stop, and says it does nothing.
    button('Undo').focus()
    await user.keyboard('{Enter}')
    expect(name).toHaveValue('Fireball')
    expect(button('Undo')).toHaveFocus()
    expect(button('Undo')).not.toBeDisabled()
    expect(button('Undo')).toHaveAttribute('aria-disabled', 'true')
    await user.keyboard('{Enter}')
    expect(name).toHaveValue('Fireball')

    button('Redo').focus()
    await user.keyboard('{Enter}')
    expect(name).toHaveValue('Cinderburst')
    expect(button('Redo')).toHaveFocus()
    expect(button('Redo')).not.toBeDisabled()
    expect(button('Redo')).toHaveAttribute('aria-disabled', 'true')
  }, 60_000)

  it('moves the view to a stop the keyboard reaches outside it, and not under a pointer', async () => {
    await openFireball()
    const pane = document.querySelector<HTMLElement>('.react-flow')!
    const view = () => {
      const moved = /translate\((-?[\d.]+)px, ?(-?[\d.]+)px\)/.exec(
        document.querySelector<HTMLElement>('.react-flow__viewport')!.style.transform
      )!
      return [Number(moved[1]), Number(moved[2])]
    }
    const [first, second] = within(
      screen.getAllByRole('group', { name: /^Damage, under / })[0]!
    ).getAllByRole('button')
    // jsdom lays nothing out: the view and the two stops are given places, 264 to the right of
    // the view's margin and 164 below it.
    vi.spyOn(pane, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 1000, 600))
    for (const stop of [first!, second!])
      vi.spyOn(stop, 'getBoundingClientRect').mockReturnValue(new DOMRect(1200, 700, 40, 40))
    // The tree is first fitted to the view.
    await waitFor(() => expect(view()).not.toEqual([0, 0]))
    const [x, y] = view()

    fireEvent.pointerDown(first!)
    first!.focus()
    await new Promise((resolve) => setTimeout(resolve, 200))
    expect(view()).toEqual([x, y])

    fireEvent.keyDown(first!, { key: 'Tab' })
    second!.focus()
    await waitFor(() => expect(view()).toEqual([x! - 264, y! - 164]))
  }, 60_000)
  it('follows a stop that entering its box moved out of the view', async () => {
    await openFireball()
    const pane = document.querySelector<HTMLElement>('.react-flow')!
    const view = () => {
      const moved = /translate\((-?[\d.]+)px, ?(-?[\d.]+)px\)/.exec(
        document.querySelector<HTMLElement>('.react-flow__viewport')!.style.transform
      )!
      return [Number(moved[1]), Number(moved[2])]
    }
    const [from, to] = screen
      .getAllByRole('group', { name: /^Damage, under / })
      .map((box) => within(box).getAllByRole('button')[0]!)
    vi.spyOn(pane, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 1000, 600))
    vi.spyOn(from!, 'getBoundingClientRect').mockReturnValue(new DOMRect(100, 100, 40, 40))
    // The stop is in view as the focus reaches it, and the tree then moves it 164 below the margin.
    let hasMoved = false
    vi.spyOn(to!, 'getBoundingClientRect').mockImplementation(() =>
      hasMoved ? new DOMRect(100, 700, 40, 40) : new DOMRect(100, 100, 40, 40)
    )
    await waitFor(() => expect(view()).not.toEqual([0, 0]))
    fireEvent.keyDown(document.body, { key: 'Tab' })
    from!.focus()
    await new Promise((resolve) => setTimeout(resolve, 200))
    const [x, y] = view()

    fireEvent.keyDown(from!, { key: 'Tab' })
    to!.focus()
    hasMoved = true

    await waitFor(() => expect(view()).toEqual([x, y! - 164]))
  }, 60_000)

  it('leaves Ctrl+Z to the field being typed in', async () => {
    const { user, button } = await openFireball()
    const name = within(screen.getByRole('group', { name: 'Fireball' })).getByRole('textbox', {
      name: /^name/i
    })
    await user.clear(name)
    await user.type(name, 'Cinderburst')

    await user.keyboard('{Control>}z{/Control}')

    // The canvas did not step back: its own undo is still there to use.
    expect(name).toHaveValue('Cinderburst')
    expect(button('Undo')).toHaveAttribute('aria-disabled', 'false')
  }, 60_000)

  it('puts a removed box back where it was, by the keyboard, and removes it again', async () => {
    const { user, save, button } = await openFireball()
    const failed = await screen.findByRole(
      'group',
      { name: 'Damage, under On Save Failure' },
      { timeout: 20_000 }
    )
    await user.click(within(failed).getByRole('button', { name: /^remove/i }))
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Remove' })
    )
    await waitFor(() =>
      expect(screen.queryByRole('group', { name: 'Damage, under On Save Failure' })).toBeNull()
    )

    await user.keyboard('{Control>}z{/Control}')

    await screen.findByRole('group', { name: 'Damage, under On Save Failure' })
    expect((await save()).effects).toEqual(fireball.effects)

    await user.keyboard('{Control>}{Shift>}z{/Shift}{/Control}')
    await waitFor(() =>
      expect(screen.queryByRole('group', { name: 'Damage, under On Save Failure' })).toBeNull()
    )
    await user.click(button('Undo'))
    await screen.findByRole('group', { name: 'Damage, under On Save Failure' })
    await user.keyboard('{Control>}y{/Control}')
    await waitFor(() =>
      expect(screen.queryByRole('group', { name: 'Damage, under On Save Failure' })).toBeNull()
    )
    expect((await save()).effects?.[0]?.paths).toHaveLength(1)
  }, 120_000)
})

describe('a setting that was only looked at', () => {
  // One keystroke is the change beside it: under act every keystroke draws the whole tree at once.
  it('is not brought back by undoing something else', async () => {
    const { user, save, button } = await openFireball()
    const effect = () => within(screen.getAllByRole('group', { name: /^Saving Throw/ })[0]!)
    const setting = () => effect().getByRole('button', { name: /^resource use/i })
    await waitFor(() => expect(setting()).toBeInTheDocument(), { timeout: 20_000 })
    await user.click(setting())
    expect(setting()).toHaveAttribute('aria-expanded', 'true')
    const name = within(screen.getByRole('group', { name: 'Fireball' })).getByRole('textbox', {
      name: /^name/i
    })
    await user.type(name, 's')
    await user.click(setting())

    await user.click(button('Undo'))

    expect(name).toHaveValue('Fireball')
    expect(setting()).toHaveAttribute('aria-expanded', 'false')
    const [saved] = (await save()).effects!
    expect((saved!.invocation as { resourceUse?: unknown }).resourceUse ?? null).toBeNull()
  }, 60_000)

  it('stays open, with its fields, when a change made beside it is undone', async () => {
    const { user, button } = await openFireball()
    const effect = () => within(screen.getAllByRole('group', { name: /^Saving Throw/ })[0]!)
    const setting = () => effect().getByRole('button', { name: /^resource use/i })
    await waitFor(() => expect(setting()).toBeInTheDocument(), { timeout: 20_000 })
    await user.click(setting())
    const name = within(screen.getByRole('group', { name: 'Fireball' })).getByRole('textbox', {
      name: /^name/i
    })
    await user.type(name, 's')

    await user.click(button('Undo'))

    expect(name).toHaveValue('Fireball')
    expect(setting()).toHaveAttribute('aria-expanded', 'true')
  }, 60_000)
})

describe('what has an undo of its own', () => {
  const element = (html: string) => {
    document.body.innerHTML = html
    return document.body.firstElementChild
  }

  it('is a field the author types text into', () => {
    expect(isTextEntry(element('<input type="text" />'))).toBe(true)
    expect(isTextEntry(element('<textarea></textarea>'))).toBe(true)
    expect(isTextEntry(element('<div contenteditable="true"></div>'))).toBe(true)
  })

  it('is not a switch, a choice or a searched list, whose changes are steps of the canvas', () => {
    expect(isTextEntry(element('<input type="checkbox" role="switch" />'))).toBe(false)
    expect(isTextEntry(element('<input type="radio" />'))).toBe(false)
    expect(isTextEntry(element('<input type="text" readonly />'))).toBe(false)
    // A searchable select: what is typed there only narrows its options.
    expect(isTextEntry(element('<input type="text" aria-haspopup="listbox" />'))).toBe(false)
  })
})

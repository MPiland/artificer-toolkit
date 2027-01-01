import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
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

    expect(button('Undo')).toBeDisabled()
    expect(button('Redo')).toBeDisabled()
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
    expect(button('Undo')).toBeDisabled()
    await user.click(button('Redo'))
    expect(name).toHaveValue('Cinderburst')
    expect(button('Redo')).toBeDisabled()
    expect((await save()).label).toBe('Cinderburst')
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
    expect(button('Undo')).toBeEnabled()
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
    await user.clear(name)
    await user.type(name, 'Cinderburst')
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
    await user.clear(name)
    await user.type(name, 'Cinderburst')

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

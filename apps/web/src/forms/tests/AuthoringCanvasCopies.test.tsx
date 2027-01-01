import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { notifications } from '@mantine/notifications'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireball } from '@artificer-toolkit/source-data/srd/spells/fireball.js'
import { AuthoringCanvasHarness, fixtureNodeRuntimeClient } from '#test/AuthoringCanvasHarness'
import '#test/canvasMeasurements'
import { TestRouterProvider } from '#test/TestRouterProvider'

vi.mock('convex/react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('convex/react')>()),
  useConvex: () => fixtureNodeRuntimeClient
}))

// A notice outlives the canvas that raised it, and would be read as the next test's own.
afterEach(() => {
  cleanup()
  notifications.clean()
})

type FormValues = Record<string, unknown>
type Outcome = { id: string; effectKind: string }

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
  const more = async (box: RegExp | string, item: string) => {
    const group = await screen.findByRole('group', { name: box }, { timeout: 20_000 })
    await user.click(within(group).getByRole('button', { name: /^More for / }))
    await user.click(await screen.findByRole('menuitem', { name: new RegExp(`^${item}`) }))
  }
  // A second effect of one result makes how they are picked a real question.
  const resolveInOrder = async () => {
    const shared = await screen.findByRole('group', { name: /^Shared settings: / })
    await user.click(await within(shared).findByRole('combobox', { name: /^outcome type/i }))
    await user.click(await screen.findByRole('option', { name: /^Resolve In Order/ }))
  }
  return { user, save, more, resolveInOrder }
}

const outcomes = (record: typeof fireball, path: number): Outcome[] => {
  const result = record.effects![0]!.paths![path]!.results![0]!
  return 'outcomes' in result ? result.outcomes : []
}

/** Every id in a value, and the value without them. */
function splitIds(value: unknown) {
  const ids: string[] = []
  const rest: unknown = JSON.parse(
    JSON.stringify(value, (key, item: unknown) => {
      if (key !== 'id') return item
      ids.push(String(item))
      return undefined
    })
  )
  return { ids, rest }
}
function expectFreshCopy(copy: unknown, source: unknown) {
  const copied = splitIds(copy)
  const original = splitIds(source)
  expect(copied.rest).toEqual(original.rest)
  expect(copied.ids).toHaveLength(original.ids.length)
  expect(copied.ids.filter((id) => original.ids.includes(id))).toEqual([])
}

describe('copies of an entry on the canvas', () => {
  it('offers Duplicate and Copy only on a box that is an entry of a list', async () => {
    await openFireball()
    await screen.findByRole('group', { name: 'Damage, under On Save Failure' }, { timeout: 20_000 })

    const withMore = screen
      .getAllByRole('button', { name: /^More for / })
      .map((control) => control.closest('[data-canvas-node]')!.getAttribute('aria-label'))

    expect(withMore).toEqual([
      'Saving Throw, under Fireball',
      'Damage, under On Save Failure',
      'Damage, under On Save Success'
    ])
  }, 60_000)

  it('offers no second entry of a list that takes one for each option', async () => {
    const { user } = await openFireball()
    const subjects = () =>
      [...document.querySelectorAll<HTMLElement>('[data-canvas-node]')].filter((box) =>
        /\.contexts\[\d+\]$/.test(box.dataset.canvasNode ?? '')
      )
    await user.click(
      await within(
        await screen.findByRole(
          'group',
          { name: 'Damage, under On Save Failure' },
          { timeout: 20_000 }
        )
      ).findByRole('button', { name: 'Add restrictions' }, { timeout: 20_000 })
    )
    await waitFor(() => expect(subjects()).toHaveLength(1), { timeout: 20_000 })
    const [subject] = subjects()

    // A copy would be a second entry for the same subject, which its list has no place for.
    await user.click(within(subject!).getByRole('button', { name: /^More for / }))
    expect(await screen.findByRole('menuitem', { name: /^Duplicate/ })).toBeDisabled()
    expect(screen.getByRole('menuitem', { name: /^Copy/ })).toBeEnabled()
    await user.keyboard('{Escape}')

    subject!.focus()
    await user.keyboard('{Control>}d{/Control}')
    await new Promise((resolve) => setTimeout(resolve, 500))
    expect(subjects()).toHaveLength(1)
  }, 60_000)
  it('duplicates an effect right after its original, under new ids, as one step to undo', async () => {
    const { user, save, more, resolveInOrder } = await openFireball()

    await more('Damage, under On Save Failure', 'Duplicate')

    await waitFor(() =>
      expect(
        screen.getAllByRole('group', { name: /^Damage, under (On Save Failure|Shared settings)/ })
      ).toHaveLength(2)
    )
    await user.click(screen.getByRole('button', { name: 'Undo' }))
    expect((await save()).effects).toEqual(fireball.effects)

    await user.click(screen.getByRole('button', { name: 'Redo' }))
    await resolveInOrder()
    const [original, copy, ...rest] = outcomes(await save(), 0)
    const stored = outcomes(fireball, 0)[0]!
    expect(rest).toEqual([])
    expect(original).toEqual(stored)
    expectFreshCopy(copy, stored)
  }, 120_000)

  it('pastes a copied effect where its kind is offered, and nowhere else', async () => {
    const { user, save, more, resolveInOrder } = await openFireball()
    const asked = vi.spyOn(fixtureNodeRuntimeClient, 'query')

    await more('Damage, under On Save Failure', 'Copy')
    await user.click(screen.getByRole('button', { name: 'Add to On Save Success' }))
    await user.click(
      await screen.findByRole('option', { name: /^Paste Damage/ }, { timeout: 20_000 })
    )

    await waitFor(() =>
      expect(
        screen.getAllByRole('group', { name: /^Damage, under (On Save Success|Shared settings)/ })
      ).toHaveLength(2)
    )
    const source = outcomes(fireball, 0)[0]!
    // What the new place does not ask for is cleared as it is for a new part: the copy went through
    // the same step, with what now holds it.
    const [, request] = asked.mock.calls.at(-1)! as unknown as [
      unknown,
      { ancestors: unknown[]; values: unknown }
    ]
    expectFreshCopy(request.values, source)
    expect(JSON.stringify(request.ancestors)).toContain('ON_SAVE_SUCCESS')
    asked.mockRestore()
    await resolveInOrder()
    const pasted = outcomes(await save(), 1)
    expect(pasted).toHaveLength(2)
    expect(pasted[0]).toEqual(outcomes(fireball, 1)[0])
    expectFreshCopy(pasted[1], source)

    // An effect is not an entry of the spell's own list of effects.
    await user.click(screen.getByRole('button', { name: /^Add effect/i }))
    await screen.findByRole('textbox', { name: /^search parts/i })
    await screen.findAllByRole('option')
    expect(screen.queryByRole('option', { name: /^Paste/ })).toBeNull()
  }, 120_000)

  it('duplicates the selected box with Ctrl+D and copies it with Ctrl+C', async () => {
    const { user } = await openFireball()
    const failed = await screen.findByRole(
      'group',
      { name: 'Damage, under On Save Failure' },
      { timeout: 20_000 }
    )
    failed.focus()

    await user.keyboard('{Control>}c{/Control}')
    expect(await screen.findByText('Copied Damage')).toBeInTheDocument()

    await user.keyboard('{Control>}d{/Control}')
    await waitFor(() =>
      expect(
        screen.getAllByRole('group', { name: /^Damage, under (On Save Failure|Shared settings)/ })
      ).toHaveLength(2)
    )
  }, 120_000)

  it('duplicates an entry with everything under it, numbered after its original', async () => {
    const { save, more } = await openFireball()

    await more('Saving Throw, under Fireball', 'Duplicate')

    await waitFor(() =>
      expect(screen.getAllByRole('group', { name: 'Saving Throw, under Fireball' })).toHaveLength(2)
    )
    const [original, copy, ...rest] = (await save()).effects!
    expect(rest).toEqual([])
    expect(original).toEqual(fireball.effects![0])
    expectFreshCopy({ ...copy, order: 1 }, fireball.effects![0])
    expect(copy!.order).toBe(2)
  }, 120_000)
})

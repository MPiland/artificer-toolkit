import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireball } from '@artificer-toolkit/source-data/srd/spells/fireball.js'
import { srdSystemRecord } from '@artificer-toolkit/source-data/srd/vocabulary.js'
import { AuthoringCanvasHarness, fixtureNodeRuntimeClient } from '#test/AuthoringCanvasHarness'
import '#test/canvasMeasurements'
import { TestRouterProvider } from '#test/TestRouterProvider'
import { authoredFormFactories } from '#forms/factories/authoredFormFactories'

/** What the test has the network do to the requests that build a new part. */
const network = vi.hoisted(() => ({
  builds: 0,
  failsBuild: undefined as number | undefined,
  hold: undefined as Promise<void> | undefined
}))

vi.mock('convex/react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('convex/react')>()),
  useConvex: () => ({
    query: async (...args: Parameters<typeof fixtureNodeRuntimeClient.query>) => {
      // A new part is asked for by its own map; a choice is checked against the whole record's.
      const input = args[1]
      const buildsPart =
        typeof input === 'object' && input !== null && 'mapId' in input && input.mapId !== 'spell'
      if (buildsPart) {
        network.builds += 1
        if (network.builds === network.failsBuild) throw new Error('offline')
        await network.hold
      }
      return fixtureNodeRuntimeClient.query(...args)
    }
  })
}))

afterEach(() => {
  cleanup()
  network.builds = 0
  network.failsBuild = undefined
  network.hold = undefined
})

const open = async (initialValues: Record<string, unknown>, title: string) => {
  const user = userEvent.setup()
  render(
    <TestRouterProvider>
      <AuthoringCanvasHarness initialValues={initialValues} />
    </TestRouterProvider>
  )
  await screen.findByRole('group', { name: title }, { timeout: 30_000 })
  return user
}
// With portals off, the lists sit on the pane, where jsdom cannot take a mouse press.
const pickPart = async (name: RegExp) =>
  fireEvent.click((await screen.findAllByRole('option', { name }, { timeout: 20_000 }))[0]!)

describe('adding to the canvas over a network that fails or is slow', () => {
  it('adds nothing when the second of the two requests an effect needs has failed', async () => {
    const user = await open(
      authoredFormFactories.spell.createEmptyValues({ systemId: srdSystemRecord.id }),
      'Spell'
    )
    await user.click(await screen.findByRole('button', { name: /^Add effect/ }))
    await pickPart(/^Saving Throw/)
    const add = await screen.findByRole(
      'button',
      { name: 'Add to On Save Failure' },
      { timeout: 20_000 }
    )

    // The result has no record yet: one request builds it, and a second builds the effect.
    network.failsBuild = network.builds + 2
    await user.click(add)
    await pickPart(/^Damage/)
    await waitFor(() => expect(network.builds).toBe(network.failsBuild), { timeout: 20_000 })
    await waitFor(
      () => expect(screen.getByRole('button', { name: 'Add to On Save Failure' })).toBeEnabled(),
      { timeout: 20_000 }
    )

    // Nothing was written, so the step back is the one before: the saving throw itself.
    await user.click(screen.getByRole('button', { name: 'Undo' }))
    await waitFor(() =>
      expect(screen.queryByRole('group', { name: /^Saving Throw, under/ })).not.toBeInTheDocument()
    )
  }, 120_000)

  it('keeps what is chosen for an effect while it is given a setting of its own', async () => {
    const user = await open({ ...fireball }, 'Fireball')
    const conditions = () =>
      screen.queryAllByRole('group', {
        name: /^(condition|poisoned).*, under On Save Failure$/i
      })
    for (const count of [1, 2]) {
      await user.click(
        await screen.findByRole('button', { name: 'Add to On Save Failure' }, { timeout: 20_000 })
      )
      await pickPart(/^condition/i)
      await waitFor(() => expect(conditions()).toHaveLength(count), { timeout: 20_000 })
    }

    let release = () => {}
    network.hold = new Promise((resolve) => {
      release = resolve
    })
    const builds = network.builds
    const added = within(conditions()[1]!)
    // The new box is drawn from the values at once; its rows follow when its resolution lands.
    await user.click(await added.findByRole('button', { name: /^result settings/i }))
    await user.click(
      within(added.getByRole('group', { name: 'Result settings' })).getByRole('button', {
        name: 'Add Duration'
      })
    )
    await waitFor(() => expect(network.builds).toBe(builds + 1))

    // The record the effect moves to is still on its way when the author goes on.
    await user.click(added.getByRole('combobox', { name: /^condition/i }))
    await user.click(await screen.findByRole('option', { name: /^poisoned/i }, { timeout: 20_000 }))
    const poisoned = () => screen.findByRole('group', { name: /^Poisoned/ }, { timeout: 20_000 })

    await poisoned()
    release()

    await waitFor(
      async () =>
        expect(
          within(await poisoned()).getByRole('button', { name: /^remove duration/i })
        ).toBeInTheDocument(),
      { timeout: 20_000 }
    )
    expect(conditions()).toHaveLength(2)
  }, 120_000)
})

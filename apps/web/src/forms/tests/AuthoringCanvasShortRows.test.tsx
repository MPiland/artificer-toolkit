import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireBolt } from '@artificer-toolkit/source-data/srd/spells/fire-bolt.js'
import { AuthoringCanvasHarness, fixtureNodeRuntimeClient } from '#test/AuthoringCanvasHarness'
import '#test/canvasMeasurements'
import { TestRouterProvider } from '#test/TestRouterProvider'

/** The map of one row of a damage's levels, which is resolved blank to learn the table's columns. */
const LEVEL_ROW_MAP = 'damageLevelScalingEntry'
const LEVEL_HELP = 'The level at which this row takes over.'
const network = vi.hoisted(() => ({ failsLevelRows: false }))

vi.mock('convex/react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('convex/react')>()),
  useConvex: () => fixtureNodeRuntimeClient
}))

// The real resolver answers, except while the test has the network fail the blank row's request.
vi.mock('#test/nodeRuntimeResolver', async (importOriginal) => {
  const actual = await importOriginal<typeof import('#test/nodeRuntimeResolver')>()
  return {
    ...actual,
    resolveFixtureNodeRuntime: (...args: Parameters<typeof actual.resolveFixtureNodeRuntime>) =>
      network.failsLevelRows && args[0].mapId === LEVEL_ROW_MAP
        ? Promise.reject(new Error('offline'))
        : actual.resolveFixtureNodeRuntime(...args).then((resolved) =>
            // The stored map gives its level column a help text, as any authored map may.
            args[0].mapId === LEVEL_ROW_MAP
              ? (JSON.parse(JSON.stringify(resolved), (_key, node) =>
                  node?.kind === 'INPUT' && node.path.join('.') === 'level'
                    ? { ...node, description: LEVEL_HELP }
                    : node
                ) as typeof resolved)
              : resolved
          )
  }
})

afterEach(() => {
  cleanup()
  network.failsLevelRows = false
})

const openFireBolt = async () => {
  const user = userEvent.setup()
  render(
    <TestRouterProvider>
      <AuthoringCanvasHarness initialValues={{ ...fireBolt }} />
    </TestRouterProvider>
  )
  await screen.findByRole('group', { name: fireBolt.label }, { timeout: 30_000 })
  const scaling = async () =>
    within(
      await screen.findByRole('group', { name: /^Scaling, detail of Damage/ }, { timeout: 30_000 })
    )
  return { user, scaling }
}

describe('a table of short rows on the canvas', () => {
  it('shows its stored rows when its columns did not load, with a way to retry', async () => {
    network.failsLevelRows = true
    const { user, scaling } = await openFireBolt()

    const table = await scaling()
    expect(await table.findByDisplayValue('2d10', {}, { timeout: 20_000 })).toBeInTheDocument()
    expect(table.getByDisplayValue('1d10')).toBeInTheDocument()
    const retry = await table.findByRole('button', { name: 'Retry' }, { timeout: 20_000 })

    network.failsLevelRows = false
    await user.click(retry)

    expect(
      await table.findByRole('textbox', { name: 'Damage Dice, level 5' }, { timeout: 20_000 })
    ).toHaveValue('2d10')
    await waitFor(() => expect(table.queryByRole('button', { name: 'Retry' })).toBeNull())
  }, 120_000)

  it('keeps the help of a field that became a column, once, at the column title', async () => {
    const { user, scaling } = await openFireBolt()
    const table = await scaling()
    await table.findByRole('textbox', { name: 'Damage Dice, level 5' }, { timeout: 20_000 })

    const help = table.getAllByRole('button', { name: 'About Level' })
    expect(help).toHaveLength(1)
    await user.click(help[0]!)

    expect(await screen.findByText(LEVEL_HELP)).toBeInTheDocument()
  }, 120_000)
})

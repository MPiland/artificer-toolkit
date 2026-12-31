import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { barbarian } from '@artificer-toolkit/source-data/srd/classes/barbarian.js'
import { AuthoringCanvasHarness, fixtureNodeRuntimeClient } from '#test/AuthoringCanvasHarness'
import '#test/canvasMeasurements'
import { TestRouterProvider } from '#test/TestRouterProvider'

vi.mock('convex/react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('convex/react')>()),
  useConvex: () => fixtureNodeRuntimeClient
}))

afterEach(cleanup)

describe('a refused publication on the canvas, its issues supplied by the test', () => {
  it('opens, selects and explains the restriction that was refused', async () => {
    const restrictions =
      'features[0].effects[0].paths[0].results[0].outcomes[0].grants.modifiers[0].restrictions'
    const refused = {
      code: 'custom',
      message: 'A weapon check needs an attack to check.',
      path: [
        ...['features', 0, 'effects', 0, 'paths', 0, 'results', 0, 'outcomes', 0],
        ...['grants', 'modifiers', 0, 'restrictions', 'groups', 0, 'contexts', 1]
      ]
    }
    // The refused subject has a box of its own, under its restriction's.
    const box = () =>
      document.querySelector<HTMLElement>(
        `[data-canvas-node="${restrictions}.groups[0].contexts[1]"]`
      )
    const canvas = (refusedWith: (typeof refused)[]) => (
      <TestRouterProvider>
        <AuthoringCanvasHarness
          initialValues={barbarian as unknown as Record<string, unknown>}
          mapId='class'
          refusedWith={refusedWith}
          rootKindLabel='Class'
        />
      </TestRouterProvider>
    )
    const { rerender } = render(canvas([]))
    await screen.findByRole('group', { name: barbarian.label }, { timeout: 20_000 })
    // Nothing leads the author there until publication names it.
    expect(box()).toBeNull()

    rerender(canvas([refused]))
    await waitFor(() => expect(box()).toHaveAttribute('data-selected', 'true'), {
      timeout: 20_000
    })
    expect(box()).toHaveTextContent(refused.message)
    expect(screen.getByText(`Not activated. ${refused.message}`)).toHaveRole('status')
    // Every box on the way to it was opened, and no other box is selected.
    expect(document.querySelectorAll('[data-canvas-node][data-selected]')).toHaveLength(1)
  }, 120_000)
})

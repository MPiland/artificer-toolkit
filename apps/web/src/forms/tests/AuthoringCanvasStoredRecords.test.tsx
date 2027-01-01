import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { srdBaselineContent } from '@artificer-toolkit/source-data/srd/index.js'
import { AuthoringCanvasHarness, fixtureNodeRuntimeClient } from '#test/AuthoringCanvasHarness'
import '#test/canvasMeasurements'
import { SRD_MAP_IDS } from '#test/srdMapIds'
import { TestRouterProvider } from '#test/TestRouterProvider'

vi.mock('convex/react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('convex/react')>()),
  useConvex: () => fixtureNodeRuntimeClient
}))

afterEach(cleanup)

type Subject = keyof typeof SRD_MAP_IDS
type Stored = { label: string }

const size = (record: Stored) => JSON.stringify(record).length
/** The record of each kind that stores the most, and so has the most for the canvas to leave alone. */
const fullest = (subject: Subject) =>
  (srdBaselineContent.subjects[subject] as readonly Stored[]).reduce((most, record) =>
    size(record) > size(most) ? record : most
  )

describe('a stored record activated from the canvas as it is', () => {
  it.each(Object.keys(SRD_MAP_IDS) as Subject[])(
    'saves the fullest of the %s as it was stored',
    async (subject) => {
      const stored = fullest(subject)
      const saved = vi.fn()
      render(
        <TestRouterProvider>
          <AuthoringCanvasHarness
            initialValues={structuredClone(stored) as Record<string, unknown>}
            mapId={SRD_MAP_IDS[subject]}
            onSave={saved}
          />
        </TestRouterProvider>
      )
      await screen.findByRole('group', { name: stored.label }, { timeout: 60_000 })

      await userEvent.click(screen.getByRole('button', { name: 'Activate' }))
      await waitFor(() => expect(saved).toHaveBeenCalled(), { timeout: 60_000 })
      expect(saved.mock.lastCall![0]).toEqual(stored)
    },
    240_000
  )
})

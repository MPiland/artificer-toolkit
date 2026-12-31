import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AUTHORED_LIMITS } from '@artificer-toolkit/shared/utils/authoringLimits'
import { srdSystemRecord } from '@artificer-toolkit/source-data/srd/vocabulary.js'
import { AuthoringCanvasHarness, fixtureNodeRuntimeClient } from '#test/AuthoringCanvasHarness'
import '#test/canvasMeasurements'
import { TestRouterProvider } from '#test/TestRouterProvider'
import { resolveFixtureNodeRuntime } from '#test/nodeRuntimeResolver'
import { buildAuthoringCanvasGraph } from '../canvas/authoringCanvasGraph'
import { attachCanvasPart, CanvasListFullError } from '../canvas/authoringCanvasModel'
import { authoredFormFactories } from '../factories/authoredFormFactories'

vi.mock('convex/react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('convex/react')>()),
  useConvex: () => fixtureNodeRuntimeClient
}))

afterEach(cleanup)

const MOST = AUTHORED_LIMITS.nestedCollectionItems
const REASON = `This list holds ${MOST} entries, the most it can. Remove one to add another.`

const featWith = (featureCount: number): Record<string, unknown> => ({
  ...authoredFormFactories.feat.createEmptyValues({ systemId: srdSystemRecord.id }),
  label: 'Limit Feat',
  features: Array.from({ length: featureCount }, (_, index) => ({
    id: crypto.randomUUID(),
    order: index + 1,
    label: `Feature ${index + 1}`
  }))
})

async function openFeatWith(featureCount: number) {
  render(
    <TestRouterProvider>
      <AuthoringCanvasHarness
        initialValues={featWith(featureCount)}
        mapId='feat'
        rootKindLabel='Feat'
      />
    </TestRouterProvider>
  )
  await screen.findByRole('group', { name: 'Limit Feat' }, { timeout: 30_000 })
  return userEvent.setup()
}

describe('a list that holds as many entries as publication accepts', () => {
  it('keeps its + in reach but adds nothing, and says why', async () => {
    const user = await openFeatWith(MOST)
    const add = screen.getByRole('button', { name: 'Add feature' })

    const boxes = screen.getAllByRole('group').length

    expect(add).toHaveAttribute('aria-disabled', 'true')
    expect(add).toHaveAccessibleDescription(REASON)
    await user.click(add)

    expect(screen.queryByRole('textbox', { name: /^search parts/i })).toBeNull()
    expect(screen.getAllByRole('group')).toHaveLength(boxes)
  }, 120_000)

  it('offers the + as usual one entry below the limit', async () => {
    await openFeatWith(MOST - 1)
    const add = screen.getByRole('button', { name: 'Add feature' })

    expect(add).not.toHaveAttribute('aria-disabled')
    expect(add).toBeEnabled()
    expect(add).not.toHaveAccessibleDescription()
  }, 120_000)

  it('refuses a copy or a pasted entry the same way, changing nothing', async () => {
    const values = featWith(MOST)
    const model = await resolveFixtureNodeRuntime({ mapId: 'feat', values })
    const slot = buildAuthoringCanvasGraph({ model, values, rootKindLabel: 'Feat' })
      .flatMap((node) => node.rows)
      .find((row) => row.slot?.fieldName === 'features')!.slot!
    const written: string[] = []
    const write = (field: string) => void written.push(field)

    const attach = () =>
      attachCanvasPart(
        {
          state: { values },
          pushFieldValue: write,
          removeFieldValue: write,
          setFieldValue: write,
          validateField: write
        },
        slot,
        { id: crypto.randomUUID(), label: 'One more' },
        1
      )

    expect(attach).toThrow(CanvasListFullError)
    expect(attach).toThrow(REASON)
    expect(written).toEqual([])
  }, 60_000)
})

import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireball } from '@artificer-toolkit/source-data/srd/spells/fireball.js'
import { AuthoringCanvasHarness, fixtureNodeRuntimeClient } from '#test/AuthoringCanvasHarness'
import { resolveFixtureNodeRuntime } from '#test/nodeRuntimeResolver'
import { TestRouterProvider } from '#test/TestRouterProvider'
import {
  attachCanvasPart,
  buildAuthoringCanvasGraph,
  getCanvasPalette,
  type CanvasForm
} from '../canvas/authoringCanvasGraph'

// The client is read when the hook runs; awaiting the harness inside the factory would deadlock,
// because the harness imports `convex/react` itself.
vi.mock('convex/react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('convex/react')>()),
  useConvex: () => fixtureNodeRuntimeClient
}))

type FormValues = Record<string, unknown>

const values = fireball as unknown as FormValues
const resultBlockId = 'effects[0].paths[0].resultBlock'

// jsdom has no layout; the rich text editor asks for these while it applies typing.
const noRects = () => [] as unknown as DOMRectList
Object.assign(Range.prototype, {
  getClientRects: noRects,
  getBoundingClientRect: () => new DOMRect()
})
Object.assign(Text.prototype, { getClientRects: noRects })
document.elementFromPoint = () => null

afterEach(cleanup)

async function fireballGraph() {
  const model = await resolveFixtureNodeRuntime({ mapId: 'spell', values })
  return buildAuthoringCanvasGraph({ model, values, rootKindLabel: 'Spell' })
}

function unwritableForm(): CanvasForm {
  return {
    state: { values },
    pushFieldValue: vi.fn(),
    removeFieldValue: vi.fn(),
    setFieldValue: vi.fn()
  }
}

describe('Authoring canvas graph', () => {
  it('offers under a part only what the node map lets it hold', async () => {
    const graph = await fireballGraph()
    const labels = (id: string) => getCanvasPalette(graph, id).map((entry) => entry.label)

    expect(graph.map((node) => node.id)).toEqual(
      expect.arrayContaining(['', 'effects[0]', resultBlockId, `${resultBlockId}.outcomes[0]`])
    )
    expect(labels(resultBlockId)).toContain('Outcome')
    expect(labels(resultBlockId)).not.toContain('Effect')
    expect(labels('')).not.toContain('Outcome')
  })

  it('refuses a part on a node that does not accept it, leaving the form alone', async () => {
    const graph = await fireballGraph()
    const outcome = getCanvasPalette(graph, resultBlockId).find(
      (entry) => entry.label === 'Outcome'
    )!
    const form = unwritableForm()

    expect(
      attachCanvasPart(
        form,
        graph.find((node) => node.id === '')!,
        outcome.key
      )
    ).toBeUndefined()
    expect(outcome.targetIds).toEqual([resultBlockId, 'effects[0].paths[1].resultBlock'])
    expect(form.pushFieldValue).not.toHaveBeenCalled()
    expect(form.setFieldValue).not.toHaveBeenCalled()
  })
})

describe('Authoring canvas', () => {
  async function renderCanvas() {
    const saved: FormValues[] = []
    render(
      <TestRouterProvider>
        <AuthoringCanvasHarness initialValues={values} onSave={(value) => saved.push(value)} />
      </TestRouterProvider>
    )
    const user = userEvent.setup()
    await screen.findByRole('button', { name: /^fireball/i }, { timeout: 20_000 })
    const save = async () => {
      await user.click(screen.getByRole('button', { name: 'Save spell' }))
      await waitFor(() => expect(saved.length).toBeGreaterThan(0))
      return saved.at(-1) as typeof fireball
    }
    return { user, save }
  }

  const palette = () => within(screen.getByRole('region', { name: 'Parts palette' }))
  const fields = () => within(screen.getByRole('region', { name: 'Part fields' }))

  it('saves an edit made with the fields of a selected node', async () => {
    const { user, save } = await renderCanvas()

    await user.click(screen.getByRole('button', { name: /^fireball/i }))
    const name = fields().getByRole('textbox', { name: /^name/i })
    await user.clear(name)
    await user.type(name, 'Cinderburst')

    expect((await save()).label).toBe('Cinderburst')
  }, 60_000)

  it('adds and removes a part by keyboard, changing the saved form values', async () => {
    const { user, save } = await renderCanvas()

    palette()
      .getByRole('button', { name: /^outcome\s*on/i })
      .focus()
    await user.keyboard('{Enter}')
    const targets = screen.getAllByRole('button', { name: /^add outcome to/i })
    expect(targets).toHaveLength(2)
    await waitFor(() => expect(targets[0]).toHaveFocus())
    await user.keyboard('{Enter}')

    await user.click(screen.getByRole('button', { name: 'Save spell' }))
    // The new Outcome's required fields are empty, so the form refuses to save it yet.
    expect(await fields().findAllByText(/label is required/i)).not.toHaveLength(0)
    await user.type(fields().getByRole('textbox', { name: /^label/i }), 'Scorch')
    await user.type(fields().getByRole('textbox', { name: /^instructions/i }), 'Scorch marks')
    const added = await save()
    expect(added.effects?.[0]?.paths?.[0]).toHaveProperty('resultBlock.outcomes.length', 2)

    await user.click(await fields().findByRole('button', { name: 'Remove' }))
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Remove' })
    )

    expect((await save()).effects).toEqual(fireball.effects)
  }, 60_000)
})

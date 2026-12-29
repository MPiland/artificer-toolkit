import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireball } from '@artificer-toolkit/source-data/srd/spells/fireball.js'
import { srdSystemRecord } from '@artificer-toolkit/source-data/srd/vocabulary.js'
import { AuthoringCanvasHarness, fixtureNodeRuntimeClient } from '#test/AuthoringCanvasHarness'
import { resolveFixtureNodeRuntime } from '#test/nodeRuntimeResolver'
import { TestRouterProvider } from '#test/TestRouterProvider'
import { authoredFormFactories } from '#forms/factories/authoredFormFactories'
import { buildAuthoringCanvasGraph, CANVAS_ROOT_ID } from '../canvas/authoringCanvasGraph'
import { layoutAuthoringCanvas } from '../canvas/authoringCanvasLayout'
import { summarizeAuthoringValue } from '../canvas/summarizeAuthoringValue'

// The client is read when the hook runs; awaiting the harness inside the factory would deadlock,
// because the harness imports `convex/react` itself.
vi.mock('convex/react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('convex/react')>()),
  useConvex: () => fixtureNodeRuntimeClient
}))

type FormValues = Record<string, unknown>

const values = fireball as unknown as FormValues
const failedSaveId = 'effects[0].paths[0]'

// jsdom has no layout; the rich text editor asks for these while it applies typing.
const noRects = () => [] as unknown as DOMRectList
Object.assign(Range.prototype, {
  getClientRects: noRects,
  getBoundingClientRect: () => new DOMRect()
})
Object.assign(Text.prototype, { getClientRects: noRects })
document.elementFromPoint = () => null

// React Flow keeps a node hidden until it has been measured.
Object.defineProperties(HTMLElement.prototype, {
  offsetWidth: { configurable: true, get: () => 288 },
  offsetHeight: { configurable: true, get: () => 160 }
})
globalThis.ResizeObserver = class implements ResizeObserver {
  constructor(private readonly callback: ResizeObserverCallback) {}
  observe(target: Element) {
    const contentRect = target.getBoundingClientRect()
    queueMicrotask(() => this.callback([{ contentRect, target } as ResizeObserverEntry], this))
  }
  unobserve() {}
  disconnect() {}
}
globalThis.DOMMatrixReadOnly = class {
  m22 = 1
} as unknown as typeof DOMMatrixReadOnly

afterEach(cleanup)

async function fireballGraph() {
  const model = await resolveFixtureNodeRuntime({ mapId: 'spell', values })
  return buildAuthoringCanvasGraph({ model, values, rootKindLabel: 'Spell' })
}

describe('Authoring canvas graph', () => {
  it('draws Fireball as six nodes, keeping what only describes it as fields', async () => {
    const graph = await fireballGraph()

    expect(graph.map(({ parentId, title }) => [title, parentId])).toEqual([
      ['Fireball', undefined],
      ['Saving Throw', CANVAS_ROOT_ID],
      ['On Save Failure', 'effects[0]'],
      ['Damage', failedSaveId],
      ['On Save Success', 'effects[0]'],
      ['Damage', 'effects[0].paths[1]']
    ])
    const fieldLabels = graph[1]!.blocks.flatMap((block) =>
      block.fields.map((field) => field.node.label)
    )
    expect(fieldLabels).toEqual(expect.arrayContaining(['Range', 'Save Ability']))
  })

  it('lets a node hold only what its node map allows', async () => {
    const graph = await fireballGraph()
    const slots = (id: string) =>
      graph.find((node) => node.id === id)!.slots.map((slot) => slot.fieldName)

    expect(slots(CANVAS_ROOT_ID)).toEqual(['effects'])
    expect(slots('effects[0]')).toEqual(['effects[0].paths'])
    expect(slots(failedSaveId)).toEqual([`${failedSaveId}.resultBlock.outcomes`])
    expect(slots(`${failedSaveId}.resultBlock.outcomes[0]`)).toEqual([])
  })

  it('arranges the tree left to right without overlaps', async () => {
    const graph = await fireballGraph()
    const sizes = Object.fromEntries(
      graph.map((node, index) => [node.id, { width: 288, height: 100 + index * 90 }])
    )
    const positions = layoutAuthoringCanvas(graph, sizes)

    for (const node of graph) {
      const { x, y } = positions.get(node.id)!
      if (node.parentId !== undefined) {
        expect(x).toBeGreaterThan(positions.get(node.parentId)!.x + 288)
      }
      for (const other of graph.filter((entry) => entry.depth === node.depth && entry !== node)) {
        const top = positions.get(other.id)!.y
        expect(top >= y + sizes[node.id]!.height || y >= top + sizes[other.id]!.height).toBe(true)
      }
    }
  })

  it('reads grouped values back with the labels of their fields', async () => {
    const model = await resolveFixtureNodeRuntime({ mapId: 'spell', values })
    const summary = (nodeIndex: number, label: string) => {
      const block = buildAuthoringCanvasGraph({ model, values, rootKindLabel: 'Spell' })[
        nodeIndex
      ]!.blocks.find((entry) => entry.fields.some((field) => field.node.label === label))!
      const field = block.fields.find((entry) => entry.node.label === label)!
      return summarizeAuthoringValue(field.node, field.value, field.fieldName, block.scope)
    }

    expect(summary(0, 'Casting Time')).toMatch(/^1 round$/i)
    expect(summary(1, 'Range')).toMatch(/150 feet/i)
  })
})

describe('Authoring canvas', () => {
  async function renderCanvas(initialValues = values, title = 'Fireball') {
    const saved: FormValues[] = []
    render(
      <TestRouterProvider>
        <AuthoringCanvasHarness
          initialValues={initialValues}
          onSave={(value) => saved.push(value)}
        />
      </TestRouterProvider>
    )
    const user = userEvent.setup()
    await screen.findByRole('group', { name: title }, { timeout: 20_000 })
    const pressSave = () => user.click(screen.getByRole('button', { name: 'Save' }))
    const save = async () => {
      const count = saved.length
      await pressSave()
      await waitFor(() => expect(saved.length).toBe(count + 1), { timeout: 10_000 })
      return saved.at(-1) as typeof fireball
    }
    return { user, pressSave, save, saved }
  }

  const node = (name: string) => within(screen.getByRole('group', { name }))

  it('saves an edit made in a field on a node', async () => {
    const { user, save } = await renderCanvas()

    const name = node('Fireball').getByRole('textbox', { name: /^name/i })
    await user.clear(name)
    await user.type(name, 'Cinderburst')

    expect(name).toHaveFocus()
    expect((await save()).label).toBe('Cinderburst')
  }, 60_000)

  it('refuses to save while a node that is not selected misses a required value', async () => {
    const { user, pressSave, saved } = await renderCanvas()
    const name = node('Fireball').getByRole('textbox', { name: /^name/i })
    await user.clear(name)
    await user.click(node('Saving Throw, under Spell').getByRole('button', { name: /^range/i }))

    await pressSave()

    await waitFor(() => expect(name).toHaveFocus())
    expect(screen.getByText('Name is required.')).toBeInTheDocument()
    expect(saved).toHaveLength(0)
  }, 60_000)

  it('adds a searched part by keyboard, makes Save lead to its empty fields, and removes it', async () => {
    const { user, pressSave, save, saved } = await renderCanvas()

    node('On Save Failure, under Saving Throw')
      .getByRole('button', { name: 'Add to On Save Failure' })
      .focus()
    await user.keyboard('{Enter}')
    const search = await screen.findByRole('textbox', { name: /^search parts/i })
    const options = await screen.findAllByRole('option')
    expect(options.length).toBeGreaterThan(5)
    expect(search).toHaveFocus()
    await user.keyboard('condition{ArrowDown}{Enter}')

    const added = await screen.findByRole('group', {
      name: /^condition.*, under On Save Failure$/i
    })
    await waitFor(() => expect(added).toHaveFocus())

    await pressSave()
    const condition = await within(added).findByRole('combobox', { name: /^condition/i })
    await waitFor(() => expect(condition).toHaveFocus())
    expect(saved).toHaveLength(0)
    await user.click(condition)
    await user.click(await screen.findByRole('option', { name: /^prone/i }))
    const withCondition = await save()
    expect(withCondition.effects?.[0]?.paths?.[0]).toHaveProperty('resultBlock.outcomes.length', 2)
    expect(withCondition.effects?.[0]?.paths?.[0]).toHaveProperty(
      'resultBlock.outcomes[1].effectKind',
      'CONDITION'
    )

    await user.click(within(added).getByRole('button', { name: /^remove/i }))
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Remove' })
    )

    expect((await save()).effects).toEqual(fireball.effects)
  }, 60_000)

  it('walks a new spell from its start to its damage, saves it, and marks a result that stops fitting', async () => {
    const blank = authoredFormFactories.spell.createEmptyValues({
      systemId: srdSystemRecord.id
    }) as unknown as FormValues
    const { user, save } = await renderCanvas(blank, 'Spell')
    const addTo = async (title: string) => {
      await user.click(await screen.findByRole('button', { name: `Add to ${title}` }))
      const options = await screen.findAllByRole('option', {}, { timeout: 20_000 })
      return options.map((option) => option.textContent ?? '')
    }
    const pick = async (name: RegExp) =>
      user.click(await screen.findByRole('option', { name }, { timeout: 20_000 }))
    // With portals off, the + list sits on the pane, where jsdom cannot take a mouse press.
    const pickPart = async (name: RegExp) =>
      fireEvent.click(await screen.findByRole('option', { name }, { timeout: 20_000 }))
    const choose = async (title: RegExp, label: RegExp, option: RegExp) => {
      const group = await screen.findByRole('group', { name: title }, { timeout: 20_000 })
      await user.click(
        await within(group).findByRole('combobox', { name: label }, { timeout: 20_000 })
      )
      await pick(option)
    }
    await user.type(node('Spell').getByRole('textbox', { name: /^name/i }), 'Ember Bolt')

    const starts = await addTo('Ember Bolt')
    expect(starts.slice(0, 4)).toEqual([
      expect.stringMatching(/^Saving Throw/),
      expect.stringMatching(/^Melee Spell Attack/),
      expect.stringMatching(/^Ranged Spell Attack/),
      expect.stringMatching(/^Activated/)
    ])
    expect(starts.length).toBeGreaterThan(4)
    await pickPart(/^Ranged Spell Attack/)

    const outcomes = await addTo('Ranged Spell Attack')
    expect(outcomes).toHaveLength(4)
    expect(outcomes.some((text) => text.startsWith('On Save'))).toBe(false)
    await pickPart(/^On Hit/)
    await addTo('On Hit')
    await pickPart(/^Damage/)
    const damage = /^Damage, under On Hit$/
    await choose(damage, /^damage type/i, /^Fire/)
    await choose(damage, /^value kind/i, /^Dice/)
    await choose(damage, /^scaling kind/i, /^None/)
    await user.type(
      await within(screen.getByRole('group', { name: damage })).findByRole('textbox', {
        name: /^dice config/i
      }),
      '1d10'
    )

    const saved = await save()
    // Fireball burns too, so it says which damage type "Fire" is.
    const { damageTypeId: fireDamageTypeId } = fireball.effects![0]!.paths![0]!.resultBlock!
      .outcomes![0] as { damageTypeId: string }
    expect(saved.effects?.[0]).toMatchObject({
      invocation: { triggerCode: 'RANGED_SPELL_ATTACK' },
      paths: [
        {
          pathCode: 'ON_HIT',
          resultBlock: {
            outcomes: [{ effectKind: 'DAMAGE', damageTypeId: fireDamageTypeId, diceConfig: '1d10' }]
          }
        }
      ]
    })

    await choose(/^Ranged Spell Attack, under Ember Bolt$/, /^trigger/i, /^Saving Throw/)
    const confirm = screen.queryByRole('dialog')
    if (confirm) {
      await user.click(within(confirm).getAllByRole('button').at(-1)!)
    }
    const kept = await screen.findByRole(
      'group',
      { name: 'On Hit, under Saving Throw' },
      { timeout: 20_000 }
    )
    expect(await within(kept).findByText('Not offered here')).toBeInTheDocument()
    expect(within(kept).getByRole('combobox', { name: /^outcome path/i })).toHaveValue('On Hit')
  }, 120_000)
})

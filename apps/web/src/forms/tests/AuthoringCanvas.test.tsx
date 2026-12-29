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
  it('draws Fireball as six nodes and a scaling detail per damage, keeping the rest as fields', async () => {
    const graph = await fireballGraph()

    expect(graph.map(({ parentId, title }) => [title, parentId])).toEqual([
      ['Fireball', undefined],
      ['Saving Throw', CANVAS_ROOT_ID],
      ['Damage', 'effects[0]'],
      ['Scaling Kind: Per Level', `${failedSaveId}.resultBlock.outcomes[0]`],
      ['Damage', 'effects[0]'],
      ['Scaling Kind: Per Level', 'effects[0].paths[1].resultBlock.outcomes[0]']
    ])
    // Each damage hangs from the row of its result, and the results have no nodes of their own.
    expect(
      graph.flatMap(({ parentRow, title }) => (title === 'Damage' ? [parentRow] : []))
    ).toEqual(['effects[0].paths:ON_SAVE_FAIL', 'effects[0].paths:ON_SAVE_SUCCESS'])
    const fieldLabels = graph[1]!.blocks.flatMap((block) =>
      block.fields.map((field) => field.node.label)
    )
    expect(fieldLabels).toEqual(expect.arrayContaining(['Range', 'Save Ability']))
  })

  it('lets a row add only what its node map allows', async () => {
    const graph = await fireballGraph()
    const slots = (id: string) =>
      graph
        .find((node) => node.id === id)!
        .rows.flatMap((row) => (row.slot ? [row.slot.fieldName] : []))

    expect(slots(CANVAS_ROOT_ID)).toEqual(['effects'])
    expect(slots('effects[0]')).toEqual([])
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
      // Every line leaves a row on the right, so what it leads to is further right.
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
    const pressSave = () => user.click(screen.getByRole('button', { name: 'Activate' }))
    const save = async () => {
      const count = saved.length
      await pressSave()
      await waitFor(() => expect(saved.length).toBe(count + 1), { timeout: 10_000 })
      return saved.at(-1) as typeof fireball
    }
    return { user, pressSave, save, saved }
  }

  const node = (name: string) => within(screen.getByRole('group', { name }))

  type User = ReturnType<typeof userEvent.setup>
  const findGroup = (name: RegExp | string) =>
    screen.findByRole('group', { name }, { timeout: 20_000 })
  const select = async (user: User, title: RegExp | string, label: RegExp, option: RegExp) => {
    await user.click(
      await within(await findGroup(title)).findByRole(
        'combobox',
        { name: label },
        { timeout: 20_000 }
      )
    )
    await user.click(await screen.findByRole('option', { name: option }, { timeout: 20_000 }))
  }
  const openRow = async (user: User, title: RegExp | string, label: RegExp) =>
    user.click(
      await within(await findGroup(title)).findByRole(
        'button',
        { name: label },
        { timeout: 20_000 }
      )
    )
  const enterAmount = async (user: User, title: RegExp | string) =>
    user.type(await within(await findGroup(title)).findByRole('textbox', { name: /^amount/i }), '1')
  // A new spell starts blank, so the author answers these before it can be activated.
  async function fillSpellBasics(user: User, spell: string) {
    await select(user, spell, /^level/i, /^Cantrip/)
    await openRow(user, spell, /^casting time/i)
    await select(user, spell, /^unit/i, /^Round/)
    await enterAmount(user, spell)
  }
  async function fillEffectBasics(user: User, effect: RegExp) {
    await openRow(user, effect, /^activation/i)
    await select(user, effect, /^activation/i, /^Action/)
    await enterAmount(user, effect)
    await openRow(user, effect, /^range/i)
    await select(user, effect, /^range/i, /^Self/)
  }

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

  it('adds a searched part by keyboard, makes Activate lead to its empty fields, and removes it', async () => {
    const { user, pressSave, save, saved } = await renderCanvas()

    const addToFailure = await screen.findByRole(
      'button',
      { name: 'Add to On Save Failure' },
      { timeout: 20_000 }
    )
    addToFailure.focus()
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

    await select(user, /^Shared settings: /, /^outcome type/i, /^Resolve In Order/)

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

  it('gives a new effect its own setting without moving the effects beside it', async () => {
    const { user } = await renderCanvas()
    const addCondition = async () => {
      await user.click(
        await screen.findByRole('button', { name: 'Add to On Save Failure' }, { timeout: 20_000 })
      )
      const [condition] = await screen.findAllByRole(
        'option',
        { name: /^condition/i },
        { timeout: 20_000 }
      )
      await user.click(condition!)
    }
    const conditions = () =>
      screen.queryAllByRole('group', { name: /^condition.*, under On Save Failure$/i })
    const sharedTitle = () =>
      screen.getByRole('group', { name: /^Shared settings: /i }).getAttribute('aria-label')!

    await addCondition()
    await waitFor(() => expect(conditions()).toHaveLength(1))
    await addCondition()
    await waitFor(() => expect(conditions()).toHaveLength(2))
    expect(sharedTitle().match(/Condition/g)).toHaveLength(2)

    const added = within(conditions()[1]!)
    await user.click(added.getByRole('button', { name: /^more fields/i }))
    const settings = within(added.getByRole('group', { name: 'Result settings' }))
    await user.click(settings.getByRole('button', { name: /^duration/i }))

    await waitFor(() => expect(sharedTitle().match(/Condition/g)).toHaveLength(1))
    expect(conditions()).toHaveLength(2)
    // The setting is on the added effect alone; its sibling gained nothing.
    expect(
      conditions().map((condition) =>
        Boolean(within(condition).queryByRole('button', { name: /^remove duration/i }))
      )
    ).toEqual([false, true])
  }, 120_000)

  it('walks a new spell from its start to its damage, saves it, and marks a result that stops fitting', async () => {
    const blank = authoredFormFactories.spell.createEmptyValues({
      systemId: srdSystemRecord.id
    }) as unknown as FormValues
    const { user, save } = await renderCanvas(blank, 'Spell')
    const addTo = async (name: string) => {
      await user.click(await screen.findByRole('button', { name }, { timeout: 20_000 }))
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

    const starts = await addTo('Add effect')
    expect(starts.slice(0, 4)).toEqual([
      expect.stringMatching(/^Saving Throw/),
      expect.stringMatching(/^Melee Spell Attack/),
      expect.stringMatching(/^Ranged Spell Attack/),
      expect.stringMatching(/^Activated/)
    ])
    expect(starts.length).toBeGreaterThan(4)
    await pickPart(/^Ranged Spell Attack/)
    await fillSpellBasics(user, 'Ember Bolt')
    await fillEffectBasics(user, /^Ranged Spell Attack, under Ember Bolt$/)

    // Each result of the attack has its own line from the start, and no save result has one.
    for (const name of ['Add to On Hit', 'Add to On Miss']) {
      await screen.findByRole('button', { name }, { timeout: 20_000 })
    }
    expect(screen.queryByRole('button', { name: /^Add to On Save/ })).not.toBeInTheDocument()
    await addTo('Add to On Hit')
    await pickPart(/^Damage/)
    const damage = /^Damage, under On Hit$/
    await choose(damage, /^damage type/i, /^Fire/)
    await choose(damage, /^value kind/i, /^Dice/)
    // Nothing is chosen for scaling, so the dice wait for the answer.
    await user.click(
      within(screen.getByRole('group', { name: damage })).getByRole('button', {
        name: 'Choose Scaling Kind'
      })
    )
    fireEvent.click(await screen.findByRole('menuitem', { name: 'None' }))
    await user.type(
      await within(screen.getByRole('group', { name: damage })).findByRole('textbox', {
        name: /^dice config/i
      }),
      '1d10'
    )

    // One outcome has only one outcome type, so it is not asked for.
    expect(screen.queryByRole('combobox', { name: /^outcome type/i })).not.toBeInTheDocument()
    const saved = await save()
    // Fireball burns too, so it says which damage type "Fire" is.
    const burn = fireball.effects![0]!.paths![0]!
    if (!('resultBlock' in burn)) throw new Error('Fireball lost its result block')
    const { damageTypeId: fireDamageTypeId } = burn.resultBlock!.outcomes![0] as {
      damageTypeId: string
    }
    expect(saved.effects?.[0]).toMatchObject({
      invocation: { triggerCode: 'RANGED_SPELL_ATTACK' },
      paths: [
        {
          pathCode: 'ON_HIT',
          resultBlock: {
            resultKind: 'SINGLE',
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
      { name: 'Damage, under On Hit' },
      { timeout: 20_000 }
    )
    expect(await within(kept).findByText('Not offered here')).toBeInTheDocument()
    expect(within(kept).getByRole('combobox', { name: /^outcome path/i })).toHaveValue('On Hit')
  }, 120_000)

  it('marks what is left to fill in, and opens scaling as a detail of the damage', async () => {
    const blank = authoredFormFactories.spell.createEmptyValues({
      systemId: srdSystemRecord.id
    }) as unknown as FormValues
    const { user, pressSave, save, saved } = await renderCanvas(blank, 'Spell')
    const group = (name: RegExp | string) =>
      screen.findByRole('group', { name }, { timeout: 20_000 })
    // With portals off, the lists sit on the pane, where jsdom cannot take a mouse press.
    const pickPart = async (name: RegExp) =>
      fireEvent.click(await screen.findByRole('option', { name }, { timeout: 20_000 }))
    const choose = async (title: RegExp, label: RegExp, option: RegExp) => {
      await user.click(
        await within(await group(title)).findByRole(
          'combobox',
          { name: label },
          { timeout: 20_000 }
        )
      )
      await user.click(await screen.findByRole('option', { name: option }, { timeout: 20_000 }))
    }
    const chooseScaling = async (title: RegExp, option: string) => {
      await user.click(
        await within(await group(title)).findByRole(
          'button',
          { name: /^(choose|change) scaling kind$/i },
          { timeout: 20_000 }
        )
      )
      const item = await screen.findByRole('menuitem', { name: option })
      expect(screen.getAllByRole('menuitem').map((entry) => entry.textContent)).toEqual([
        'None',
        'Per Level',
        'Breakpoints'
      ])
      fireEvent.click(item)
    }
    await user.type(node('Spell').getByRole('textbox', { name: /^name/i }), 'Ember Burst')

    await user.click(await screen.findByRole('button', { name: /^Add effect/ }))
    await pickPart(/^Saving Throw/)
    const saving = /^Saving Throw, under Ember Burst$/
    await fillSpellBasics(user, 'Ember Burst')
    await fillEffectBasics(user, saving)
    // No DC method is chosen for the author, and the save ability waits for that answer.
    await choose(saving, /^dc method/i, /^Source Save DC/)
    const saveAbility = await within(await group(saving)).findByRole(
      'combobox',
      { name: /^save ability/i },
      { timeout: 20_000 }
    )
    expect(saveAbility).toHaveAttribute('placeholder', 'To fill in')
    expect(saveAbility).toBeRequired()
    expect(saveAbility).not.toHaveAttribute('aria-invalid', 'true')

    expect(
      await screen.findByRole('button', { name: 'Add to On Save Success' })
    ).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Add to On Save Failure' }))
    await pickPart(/^Damage/)
    const damage = /^Damage, under On Save Failure$/
    const damageType = await within(await group(damage)).findByRole(
      'combobox',
      { name: /^damage type/i },
      { timeout: 20_000 }
    )
    expect(damageType).toHaveAttribute('placeholder', 'To fill in')
    expect(screen.queryByText(/\d+ required/)).not.toBeInTheDocument()

    await pressSave()
    await waitFor(() => expect(damageType).toHaveAttribute('aria-invalid', 'true'))
    expect(saveAbility).toHaveAttribute('aria-invalid', 'true')
    await waitFor(() => expect(saveAbility).toHaveFocus())
    expect(screen.getByText(/^Not activated\. Fill in the highlighted fields/)).toBeInTheDocument()
    expect(saved).toHaveLength(0)

    await choose(saving, /^save ability/i, /^Dexterity/)
    await choose(damage, /^damage type/i, /^Fire/)
    await choose(damage, /^value kind/i, /^Dice/)

    await chooseScaling(damage, 'Per Level')
    const perLevel = await group(/^Scaling Kind: Per Level, detail of Damage$/)
    expect(await within(perLevel).findByText('Levels')).toBeInTheDocument()
    // Added after the refused activation, so it is still only to fill in.
    expect(
      within(perLevel).getByRole('combobox', { name: /^scaling source/i })
    ).not.toHaveAttribute('aria-invalid', 'true')
    expect(within(perLevel).getByRole('combobox', { name: /^scaling source/i })).toBeInTheDocument()
    expect(
      within(await group(damage)).queryByRole('textbox', { name: /^dice config/i })
    ).not.toBeInTheDocument()

    await user.click(within(perLevel).getByRole('button', { name: /^remove/i }))
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Remove' })
    )
    // Removing the detail leaves no choice made, not "None".
    const choiceLine = await within(await group(damage)).findByRole('button', {
      name: 'Choose Scaling Kind'
    })
    expect(choiceLine).toBeInTheDocument()
    expect(screen.queryByRole('group', { name: /detail of Damage$/ })).not.toBeInTheDocument()

    await chooseScaling(damage, 'Breakpoints')
    const breakpoints = await group(/^Scaling Kind: Breakpoints, detail of Damage$/)
    expect(await within(breakpoints).findByText('Breakpoints')).toBeInTheDocument()

    await chooseScaling(damage, 'None')
    const confirm = screen.queryByRole('dialog')
    if (confirm) await user.click(within(confirm).getAllByRole('button').at(-1)!)
    await waitFor(() =>
      expect(screen.queryByRole('group', { name: /detail of Damage$/ })).not.toBeInTheDocument()
    )
    await user.type(
      await within(await group(damage)).findByRole('textbox', { name: /^dice config/i }),
      '8d6'
    )

    const activated = await save()
    expect(activated.effects?.[0]).toMatchObject({
      invocation: { triggerCode: 'SAVING_THROW' },
      paths: [
        {
          pathCode: 'ON_SAVE_FAIL',
          resultBlock: {
            resultKind: 'SINGLE',
            outcomes: [{ effectKind: 'DAMAGE', scalingKind: 'NONE', diceConfig: '8d6' }]
          }
        }
      ]
    })
    expect(activated).not.toHaveProperty('effects.0.paths.0.resultBlock.outcomes.0.levels.0')
  }, 180_000)
})

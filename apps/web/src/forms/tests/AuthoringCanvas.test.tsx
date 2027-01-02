import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { parsePublicationDocument } from '@artificer-toolkit/rules-runtime/authoredPublicationRead'
import { repeatedFixedPaths } from '@artificer-toolkit/shared/compilers'
import { writeBlankMeanings } from '@artificer-toolkit/authoring/nodeRuntime'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireball } from '@artificer-toolkit/source-data/srd/spells/fireball.js'
import { srdSystemRecord } from '@artificer-toolkit/source-data/srd/vocabulary.js'
import {
  AuthoringCanvasHarness,
  createFixtureQueryClient,
  fixtureNodeRuntimeClient
} from '#test/AuthoringCanvasHarness'
import { createCanvasPart } from '../canvas/createCanvasPart'
import { resolveFixtureNodeRuntime } from '#test/nodeRuntimeResolver'
import '#test/canvasMeasurements'
import { TestRouterProvider } from '#test/TestRouterProvider'
import { authoredFormFactories } from '#forms/factories/authoredFormFactories'
import { buildAuthoringCanvasGraph, CANVAS_ROOT_ID } from '../canvas/authoringCanvasGraph'
import { getFieldGroups } from '../canvas/canvasFieldGroups'
import { layoutAuthoringCanvas } from '../canvas/authoringCanvasLayout'
import { barbarian } from '@artificer-toolkit/source-data/srd/classes/barbarian.js'
import { adultBlackDragon } from '@artificer-toolkit/source-data/srd/creatures/adult-black-dragon.js'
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
      ['Scaling', `${failedSaveId}.results[0].outcomes[0]`],
      ['Damage', 'effects[0]'],
      ['Scaling', 'effects[0].paths[1].results[0].outcomes[0]']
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
    // What a damage may hold in a box of its own is offered as a + row each.
    expect(slots(`${failedSaveId}.results[0].outcomes[0]`)).toEqual([
      'effects[0].paths[0].results[0].outcomes[0].bonuses',
      'effects[0].paths[0].targetingOverride',
      'effects[0].paths[0].restrictions',
      'effects[0].paths[0].results[0].lifecycle'
    ])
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

  it('packs each column by box height, so a tall detail does not push a sibling away', async () => {
    const graph = await fireballGraph()
    const [failed, success] = graph.filter((node) => node.title === 'Damage')
    const detail = graph.find((node) => node.parentId === failed!.id)!
    const sizes = Object.fromEntries(
      graph.map((node) => [node.id, { width: 288, height: node === detail ? 900 : 100 }])
    )
    const positions = layoutAuthoringCanvas(graph, sizes)
    const top = (id: string) => positions.get(id)!.y

    expect(top(detail.id)).toBe(top(failed!.id))
    expect(top(success!.id)).toBeGreaterThan(top(failed!.id) + 100)
    expect(top(success!.id)).toBeLessThan(top(failed!.id) + 200)
  })

  it('says on a scaling row where the amounts start', async () => {
    const graph = await fireballGraph()

    expect(
      graph
        .filter((node) => node.title === 'Damage')
        .map((node) => [node.rows[0]!.label, node.rows[0]!.value])
    ).toEqual([
      ['Scaling', '8d6 at level 3'],
      ['Scaling', '8d6 at level 3']
    ])
  })

  it('keeps a Direct selection model out of the way, and only a Direct one', async () => {
    const quietness = async (selectionKind: string) => {
      const changed = structuredClone(values) as typeof fireball
      Object.assign(changed.effects![0]!.paths![0]!, { selectionKind })
      const model = await resolveFixtureNodeRuntime({ mapId: 'spell', values: changed })
      return buildAuthoringCanvasGraph({
        model,
        values: changed as unknown as FormValues,
        rootKindLabel: 'Spell'
      })
        .flatMap((node) => [
          ...node.blocks.flatMap((block) => block.fields),
          ...(node.sharedRecord?.fields ?? [])
        ])
        .filter((field) => field.fieldName === `${failedSaveId}.selectionKind`)
        .map((field) => field.isQuiet)
    }

    expect(await quietness('FIXED')).toEqual([])
    expect(await quietness('CHOICE')).toEqual([false])
  })

  it('keeps a stored value in a conditional field once its condition no longer applies', async () => {
    const fields = async (stored: FormValues) => {
      const model = await resolveFixtureNodeRuntime({ mapId: 'equipment', values: stored })
      return buildAuthoringCanvasGraph({ model, values: stored, rootKindLabel: 'Equipment' })[0]!
        .blocks.flatMap((block) => block.fields)
        .map((field) => field.fieldName)
    }

    // Armor Class applies to a chosen category that is not a variant.
    expect(await fields({ category: 'ARMOR' })).toContain('armorClass')
    expect(await fields({})).not.toContain('armorClass')
    expect(await fields({ armorClass: 12 })).toContain('armorClass')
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

    expect(summary(0, 'Casting Time')).toBe('Action')
    expect(summary(1, 'Range')).toBe('150 ft')
    // Prose is only said to be there.
    expect(summary(0, 'Description')).toBe('Added')
  })

  it('says how many rows a list holds and names the first of them, never their prose', async () => {
    const model = await resolveFixtureNodeRuntime({ mapId: 'class', values: barbarian })
    const root = buildAuthoringCanvasGraph({
      model,
      values: barbarian as unknown as FormValues,
      rootKindLabel: 'Class'
    })[0]!
    // A list is a row of the root, and a field is read where it is drawn.
    const summary = (label: string) => {
      const row = root.rows.find((entry) => entry.label === label)
      if (row) return row.value
      const block = root.blocks.find((entry) => entry.fields.some((f) => f.node.label === label))!
      const field = block.fields.find((entry) => entry.node.label === label)!
      return summarizeAuthoringValue(field.node, field.value, field.fieldName, block.scope)
    }
    const [first, second] = barbarian.features!

    // The row that leads to the list's own box only counts: the box names every entry.
    expect(summary('Features')).toBe(String(barbarian.features!.length))
    const features = barbarian.features!
    expect(
      summarizeAuthoringValue(
        model.steps
          .flatMap((step) => step.sections.flatMap((section) => section.nodes))
          .find((node) => node.label === 'Features')!,
        features,
        'features',
        model
      )
    ).toBe(`${features.length}: ${first!.label}, ${second!.label}...`)
  })
  it("draws a creature feature's effect with the fields and result rows every effect has", async () => {
    const index = adultBlackDragon.features!.findIndex((feature) => feature.effects?.length)
    const values = adultBlackDragon as unknown as FormValues
    const model = await resolveFixtureNodeRuntime({ mapId: 'creature', values })
    const effect = buildAuthoringCanvasGraph({
      model,
      values,
      rootKindLabel: 'Creature',
      openAll: true
    }).find((node) => node.id === `features[${index}].effects[0]`)!
    const special = getFieldGroups(effect).find((group) => group.label === 'Special cases')!
    const grouped = new Set(
      getFieldGroups(effect).flatMap((group) => group.members.map(({ field }) => field))
    )
    const onBox = effect.blocks
      .filter((block) => !block.fold)
      .flatMap((block) => block.fields.filter((field) => !grouped.has(field)))
      .map((field) => field.node.label)

    // Its own special cases sit in their group beside the shared effect's fields, never in their place.
    expect(onBox.slice(0, 2)).toEqual(['Kind', 'Trigger'])
    expect(special.members.map(({ field }) => field.node.label)).toContain('Casts a spell')
    expect(effect.rows.length).toBeGreaterThan(0)
  })
  it('reads a row of several fields back as values, counts and named numbers', async () => {
    const model = await resolveFixtureNodeRuntime({ mapId: 'class', values: barbarian })
    const root = buildAuthoringCanvasGraph({
      model,
      values: barbarian as unknown as FormValues,
      rootKindLabel: 'Class'
    })[0]!
    // A list is a row of the root, and a field is read where it is drawn.
    const summary = (label: string) => {
      const row = root.rows.find((entry) => entry.label === label)
      if (row) return row.value
      const block = root.blocks.find((entry) => entry.fields.some((f) => f.node.label === label))!
      const field = block.fields.find((entry) => entry.node.label === label)!
      return summarizeAuthoringValue(field.node, field.value, field.fieldName, block.scope)
    }

    // A typed value reads by itself; a choice or a bare number needs its question.
    expect(summary('Hit points')).toBe('1d12')
    expect(summary('Starting Gold')).toBe('2d4 × 10 Gold Piece')
    expect(summary('Starting Equipment')).toBe('1 set')
    expect(summary('Multiclass')).toBe('1 group, Shield proficiency')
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
  // A row's control sits at its right edge; what the row says and asks for is on the row.
  const rowOf = (control: HTMLElement) => control.closest<HTMLElement>('[data-canvas-row]')!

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
  // A new spell starts blank, so the author answers these before it can be activated.
  async function fillSpellBasics(user: User, spell: string) {
    await select(user, spell, /^level/i, /^Cantrip/)
    await openRow(user, spell, /^casting time/i)
    await select(user, spell, /^casting time/i, /^Action/)
  }
  async function fillEffectBasics(user: User, effect: RegExp) {
    await openRow(user, effect, /^range/i)
    await select(user, effect, /^range/i, /^Self/)
  }

  it("draws every add control as a row's + or a list's own last line, Scaling's input rows aside", async () => {
    await renderCanvas()
    await screen.findAllByRole('group', { name: /^Scaling, detail of/ }, { timeout: 20_000 })
    const adds = screen
      .getAllByRole('button', { name: /^(add|choose)\b/i })
      .filter((control) => control.closest('[data-canvas-node]'))

    expect(adds.length).toBeGreaterThan(0)
    for (const control of adds) {
      const box = control.closest<HTMLElement>('[data-canvas-node]')!
      // Scaling adds an input row in place, the one add control that is not a row's +.
      if (/^Scaling, detail of/.test(box.getAttribute('aria-label') ?? '')) continue
      // An add is the + on a row's border, or a list's own last line with nothing else on it.
      if (!control.closest('[data-canvas-row]')) {
        expect(control.closest('li')?.textContent, control.getAttribute('aria-label')!).toBe('')
      }
      // Never a text button that adds.
      expect(control.textContent).toBe('')
    }
  }, 180_000)

  it('starts a restriction with its first subject and condition, each open on a box of its own', async () => {
    const { user } = await renderCanvas()
    const restrictions = `${failedSaveId}.restrictions`
    const box = (id: string) =>
      document.querySelector<HTMLElement>(`[data-canvas-node="${CSS.escape(id)}"]`)
    const isShown = (id: string) =>
      waitFor(() => expect(box(id)).not.toBeNull(), { timeout: 20_000 })

    await user.click(
      await within(await findGroup('Damage, under On Save Failure')).findByRole(
        'button',
        { name: 'Add restrictions' },
        { timeout: 20_000 }
      )
    )
    await isShown(`${restrictions}.groups[0].contexts[0].conditions[0]`)
    expect(box(`${restrictions}.groups[0].contexts[0]`)).not.toBeNull()
    expect(box(`${restrictions}.groups[0]`)).not.toBeNull()
    // One restriction has nothing to be told apart from.
    expect(within(box(restrictions)!).queryByText('or')).toBeNull()

    // The next one is added by the list's own last row, which is a row and not a + on one.
    const add = within(box(restrictions)!).getByRole('button', { name: 'Add option' })
    expect(add.closest('[data-canvas-row]')).toBeNull()
    await user.click(add)
    await isShown(`${restrictions}.groups[1].contexts[0].conditions[0]`)
    // What was open stays open, and the two are parted by the word that joins them.
    expect(box(`${restrictions}.groups[0].contexts[0].conditions[0]`)).not.toBeNull()
    expect(within(box(restrictions)!).getByText('or')).toBeInTheDocument()
  }, 120_000)

  it('asks before removing a part of a restriction, naming it and saying what goes with it', async () => {
    const { user } = await renderCanvas()
    const subject = `${failedSaveId}.restrictions.groups[0].contexts[0]`
    const box = () =>
      document.querySelector<HTMLElement>(`[data-canvas-node="${CSS.escape(subject)}"]`)

    await user.click(
      await within(await findGroup('Damage, under On Save Failure')).findByRole(
        'button',
        { name: 'Add restrictions' },
        { timeout: 20_000 }
      )
    )
    await waitFor(() => expect(box()).not.toBeNull(), { timeout: 20_000 })
    await user.click(within(box()!).getByRole('button', { name: 'Remove Creature context' }))

    const dialog = await screen.findByRole('dialog', { name: 'Remove Creature context?' })
    expect(dialog).toHaveTextContent('This discards its values and every part attached to it.')
    expect(within(dialog).getByRole('button', { name: 'Cancel' })).toBeInTheDocument()
    // Nothing goes until the author says so.
    expect(box()).not.toBeNull()

    await user.click(within(dialog).getByRole('button', { name: 'Remove' }))
    await waitFor(() => expect(box()).toBeNull())
  }, 120_000)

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
      name: /^(condition|prone|poisoned).*, under On Save Failure$/i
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
    expect(withCondition.effects?.[0]?.paths?.[0]).toHaveProperty('results.0.outcomes.length', 2)
    expect(withCondition.effects?.[0]?.paths?.[0]).toHaveProperty(
      'results.0.outcomes[1].effectKind',
      'CONDITION'
    )

    await user.click(within(added).getByRole('button', { name: /^remove/i }))
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Remove' })
    )

    expect((await save()).effects).toEqual(fireball.effects)
  }, 60_000)

  it('gives the result an effect leaves with ids of its own for what it takes along', async () => {
    const { user, save } = await renderCanvas()
    const addCondition = async () => {
      await user.click(
        await screen.findByRole('button', { name: 'Add to On Save Failure' }, { timeout: 20_000 })
      )
      const [option] = await screen.findAllByRole(
        'option',
        { name: /^condition/i },
        { timeout: 20_000 }
      )
      await user.click(option!)
    }
    const conditions = () =>
      screen.queryAllByRole('group', {
        name: /^(condition|prone|poisoned).*, under On Save Failure$/i
      })
    await addCondition()
    await waitFor(() => expect(conditions()).toHaveLength(1))
    await addCondition()
    await waitFor(() => expect(conditions()).toHaveLength(2))

    // The two share a duration, which the result one of them leaves for takes a copy of.
    const shared = within(screen.getByRole('group', { name: /^Shared settings: / }))
    await user.click(shared.getByRole('button', { name: /^(add )?duration$/i }))
    await user.click(await shared.findByRole('combobox', { name: /^duration kind/i }))
    await user.click(await screen.findByRole('option', { name: /^Round/ }, { timeout: 20_000 }))
    await user.type(await shared.findByRole('textbox', { name: /^amount/i }), '1')

    const added = within(conditions()[1]!)
    await user.click(added.getByRole('button', { name: /^result settings/i }))
    await user.click(added.getByRole('button', { name: 'Add Suppressed By Damage Types' }))
    await waitFor(() =>
      expect(
        within(conditions()[1]!).queryByRole('button', { name: 'Add Suppressed By Damage Types' })
      ).toBeNull()
    )

    await select(user, /^Shared settings: /, /^outcome type/i, /^Resolve In Order/)
    for (const [index, option] of [/^prone/i, /^poisoned/i].entries()) {
      await user.click(
        await within(conditions()[index]!).findByRole(
          'combobox',
          { name: /^condition/i },
          { timeout: 20_000 }
        )
      )
      await user.click(await screen.findByRole('option', { name: option }, { timeout: 20_000 }))
    }
    const durations: unknown[] = []
    const collect = (value: unknown) => {
      if (Array.isArray(value)) return value.forEach(collect)
      if (!value || typeof value !== 'object') return
      if ('durationKind' in value && 'id' in value) durations.push(value.id)
      Object.values(value).forEach(collect)
    }
    collect((await save()).effects![0]!.paths)
    expect(durations).toHaveLength(2)
    expect(new Set(durations).size).toBe(2)
  }, 120_000)

  it('gives a new effect its own setting without moving the effects beside it', async () => {
    const { user, save } = await renderCanvas()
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
      screen.queryAllByRole('group', {
        name: /^(condition|prone|poisoned).*, under On Save Failure$/i
      })
    const sharedTitle = () =>
      screen.getByRole('group', { name: /^Shared settings: /i }).getAttribute('aria-label')!
    const chooseCondition = async (index: number, option: RegExp) => {
      await user.click(
        await within(conditions()[index]!).findByRole(
          'combobox',
          { name: /^condition/i },
          { timeout: 20_000 }
        )
      )
      await user.click(await screen.findByRole('option', { name: option }, { timeout: 20_000 }))
    }

    await addCondition()
    await waitFor(() => expect(conditions()).toHaveLength(1))
    await addCondition()
    await waitFor(() => expect(conditions()).toHaveLength(2))
    expect(sharedTitle().match(/Condition/g)).toHaveLength(2)
    // Each is named by what was chosen for it, and by its kind until then.
    await chooseCondition(0, /^prone/i)
    await waitFor(() =>
      expect(sharedTitle()).toBe('Shared settings: Damage, Prone, Condition, under On Save Failure')
    )

    const added = within(conditions()[1]!)
    await user.click(added.getByRole('button', { name: /^result settings/i }))
    const settings = within(added.getByRole('group', { name: 'Result settings' }))
    await user.click(settings.getByRole('button', { name: 'Add Duration' }))

    await waitFor(() =>
      expect(sharedTitle()).toBe('Shared settings: Damage, Prone, under On Save Failure')
    )
    expect(conditions()).toHaveLength(2)
    // The setting is on the added effect alone; its sibling gained nothing.
    expect(
      conditions().map((condition) =>
        Boolean(within(condition).queryByRole('button', { name: /^remove duration/i }))
      )
    ).toEqual([false, true])

    // The effect leaves its result, not its path: one path holds both results.
    await select(user, /^Shared settings: /, /^outcome type/i, /^Resolve In Order/)
    await chooseCondition(1, /^poisoned/i)
    const own = within(conditions()[1]!)
    await user.click(await own.findByRole('combobox', { name: /^duration kind/i }))
    await user.click(await screen.findByRole('option', { name: /^Round/ }, { timeout: 20_000 }))
    await user.type(await own.findByRole('textbox', { name: /^amount/i }), '1')
    const { paths } = (await save()).effects![0]!
    expect(repeatedFixedPaths(paths!)).toEqual([])
    expect(paths!.filter((path) => 'pathCode' in path && path.pathCode === 'ON_SAVE_FAIL')).toEqual(
      [
        expect.objectContaining({
          results: [
            expect.not.objectContaining({ duration: expect.anything() }),
            expect.objectContaining({
              duration: expect.objectContaining({ durationKind: 'ROUND' })
            })
          ]
        })
      ]
    )
  }, 120_000)

  it('leads to the box where two paths ended up the same', async () => {
    const { user, save } = await renderCanvas()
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
      screen.queryAllByRole('group', {
        name: /^(condition|prone|poisoned).*, under On Save Failure$/i
      })
    const sharedTitle = () =>
      screen.getByRole('group', { name: /^Shared settings: /i }).getAttribute('aria-label')!
    const chooseCondition = async (index: number, option: RegExp) => {
      await user.click(
        await within(conditions()[index]!).findByRole(
          'combobox',
          { name: /^condition/i },
          { timeout: 20_000 }
        )
      )
      await user.click(await screen.findByRole('option', { name: option }, { timeout: 20_000 }))
    }

    await addCondition()
    await waitFor(() => expect(conditions()).toHaveLength(1))
    await addCondition()
    await waitFor(() => expect(conditions()).toHaveLength(2))
    expect(sharedTitle().match(/Condition/g)).toHaveLength(2)
    // Each is named by what was chosen for it, and by its kind until then.
    await chooseCondition(0, /^prone/i)
    await waitFor(() =>
      expect(sharedTitle()).toBe('Shared settings: Damage, Prone, Condition, under On Save Failure')
    )
    // Its own box says so too, which is how three of a kind on one chain are told apart.
    expect(screen.getByRole('group', { name: 'Prone, under On Save Failure' })).toBeInTheDocument()

    await chooseCondition(1, /^poisoned/i)
    // The tree is drawn again behind the choice, so the box is read once it says so.
    await waitFor(() =>
      expect(sharedTitle()).toBe('Shared settings: Damage, Prone, Poisoned, under On Save Failure')
    )

    expect(conditions()[1]).toHaveAccessibleName('Poisoned, under On Save Failure')
    const added = within(conditions()[1]!)
    await user.click(added.getByRole('button', { name: /^result settings/i }))
    const settings = within(added.getByRole('group', { name: 'Result settings' }))
    await user.click(settings.getByRole('button', { name: 'Add Range Override' }))

    // The condition is drawn as a new box once it has left the settings it shared.
    await waitFor(
      () =>
        expect(
          within(conditions()[1]!).getByRole('button', { name: /^remove range override/i })
        ).toBeInTheDocument(),
      { timeout: 20_000 }
    )
    // Taking the setting away again leaves two paths that nothing tells apart.
    await user.click(
      within(conditions()[1]!).getByRole('button', { name: /^remove range override/i })
    )
    await user.click(await screen.findByRole('button', { name: 'Remove' }))
    await select(user, /^Shared settings: /, /^outcome type/i, /^Resolve In Order/)
    await user.click(screen.getByRole('button', { name: 'Activate' }))
    const problem =
      /^This happens at the same time as .+, with the same settings\. Change its settings, or remove it and add it again from the \+ on On Save Failure\.$/
    await waitFor(() => expect(within(conditions()[1]!).getByText(problem)).toBeInTheDocument(), {
      timeout: 20_000
    })

    // Doing what it says joins the two.
    await user.click(within(conditions()[1]!).getByRole('button', { name: /^remove poisoned/i }))
    await user.click(await screen.findByRole('button', { name: 'Remove' }))
    await waitFor(() => expect(conditions()).toHaveLength(1))
    await addCondition()
    await waitFor(() => expect(conditions()).toHaveLength(2))
    await chooseCondition(1, /^poisoned/i)
    const { paths } = (await save()).effects![0]!
    expect(repeatedFixedPaths(paths!)).toEqual([])
    expect(paths!.filter((path) => 'pathCode' in path && path.pathCode === 'ON_SAVE_FAIL')).toEqual(
      [expect.objectContaining({ results: expect.any(Array) })]
    )
  }, 120_000)

  it('adds, edits and reopens two result blocks with their own durations on one path', async () => {
    const first = await renderCanvas()
    const conditions = () =>
      screen.queryAllByRole('group', {
        name: /^(condition|prone|poisoned).*, under On Save Failure$/i
      })
    // A duration covers what lasts beside it, so the second condition needs a result of its own.
    const addCondition = async (index: number, name: RegExp, unit: RegExp) => {
      await first.user.click(
        await screen.findByRole('button', { name: 'Add to On Save Failure' }, { timeout: 20_000 })
      )
      const [condition] = await screen.findAllByRole(
        'option',
        { name: /^condition/i },
        { timeout: 20_000 }
      )
      await first.user.click(condition!)
      await waitFor(() => expect(conditions()).toHaveLength(index + 1))
      const box = () => within(conditions()[index]!)
      await first.user.click(
        await box().findByRole('combobox', { name: /^condition/i }, { timeout: 20_000 })
      )
      await first.user.click(await screen.findByRole('option', { name }, { timeout: 20_000 }))
      await first.user.click(box().getByRole('button', { name: /^duration and ending/i }))
      await first.user.click(box().getAllByRole('button', { name: 'Duration' }).at(-1)!)
      await first.user.click(
        await box().findByRole('combobox', { name: /^duration kind/i }, { timeout: 20_000 })
      )
      await first.user.click(await screen.findByRole('option', { name: unit }, { timeout: 20_000 }))
      await first.user.type(await box().findByRole('textbox', { name: /^amount/i }), '1')
    }
    await addCondition(0, /^prone/i, /^Minute/)
    await select(first.user, /^Shared settings: /, /^outcome type/i, /^Resolve In Order/)
    await addCondition(1, /^poisoned/i, /^Round/)

    const blocksOf = (spell: typeof fireball) => {
      const path = spell.effects![0]!.paths![0]!
      if (path.selectionKind !== 'FIXED') throw new Error('Fireball lost its result blocks')
      return path.results!
    }
    const added = await first.save()
    expect(
      blocksOf(added).map((block) => [block.duration?.durationKind, block.duration])
    ).toMatchObject([
      ['MINUTE', { amount: 1 }],
      ['ROUND', { amount: 1 }]
    ])

    cleanup()
    const reopened = await renderCanvas(added as unknown as FormValues)
    // A row that leads to several definitions starts closed.
    expect(conditions()).toHaveLength(0)
    await reopened.user.click(
      await screen.findByRole('button', { name: 'Show On Save Failure' }, { timeout: 20_000 })
    )
    await waitFor(() => expect(conditions()).toHaveLength(2), { timeout: 20_000 })
    const rounds = within(conditions()[1]!)
    const ending = await rounds.findByRole('button', { name: 'Duration and ending' })
    expect(rowOf(ending)).toHaveTextContent(/^Duration and ending.*1 round/i)
    await reopened.user.click(ending)
    // The result's own duration, among the rows of that name on the box.
    const duration = (await rounds.findAllByRole('button', { name: 'Duration' })).find((control) =>
      /^Duration.*1 round/i.test(rowOf(control).textContent ?? '')
    )
    expect(duration).toBeDefined()
    await reopened.user.click(duration!)
    const amount = await rounds.findByRole('textbox', { name: /^amount/i }, { timeout: 20_000 })
    await reopened.user.clear(amount)
    await reopened.user.type(amount, '3')

    expect(
      blocksOf(await reopened.save()).map((block) => [block.duration?.durationKind, block.duration])
    ).toMatchObject([
      ['MINUTE', { amount: 1 }],
      ['ROUND', { amount: 3 }]
    ])
  }, 180_000)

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
    await choose(damage, /^amount type/i, /^Dice/)
    // Scaling is optional, so the dice are asked without an answer to it.
    await user.type(
      await within(screen.getByRole('group', { name: damage })).findByRole('textbox', {
        name: /^dice/i
      }),
      '1d10'
    )

    // One outcome has only one outcome type, so it is not asked for.
    expect(screen.queryByRole('combobox', { name: /^outcome type/i })).not.toBeInTheDocument()
    const saved = await save()
    // Fireball burns too, so it says which damage type "Fire" is.
    const burn = fireball.effects![0]!.paths![0]!
    if (burn.selectionKind !== 'FIXED') throw new Error('Fireball lost its result block')
    const { damageTypeId: fireDamageTypeId } = burn.results![0]!.outcomes![0] as {
      damageTypeId: string
    }
    expect(saved.effects?.[0]).toMatchObject({
      invocation: { triggerCode: 'RANGED_SPELL_ATTACK' },
      paths: [
        {
          pathCode: 'ON_HIT',
          results: [
            {
              resultKind: 'SINGLE',
              outcomes: [
                { effectKind: 'DAMAGE', damageTypeId: fireDamageTypeId, diceConfig: '1d10' }
              ]
            }
          ]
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

  // An unused record would hold required fields that no box draws.
  it('starts a new effect with no result record until the author adds to one', async () => {
    const blank = authoredFormFactories.spell.createEmptyValues({
      systemId: srdSystemRecord.id
    }) as unknown as FormValues
    const model = await resolveFixtureNodeRuntime({ mapId: 'spell', values: blank })
    const slot = buildAuthoringCanvasGraph({ model, values: blank, rootKindLabel: 'Spell' })[0]!
      .rows[0]!.slot!

    for (const kind of ['ACTION', 'SAVING_THROW']) {
      const effect = await createCanvasPart({
        convex: fixtureNodeRuntimeClient as unknown as Parameters<
          typeof createCanvasPart
        >[0]['convex'],
        kind,
        queryClient: createFixtureQueryClient(),
        rowCount: 0,
        slot,
        systemId: srdSystemRecord.id
      })

      expect(effect.paths).toEqual([])
    }
  })
  it('takes how a result is picked from what the author adds to it', async () => {
    const blank = authoredFormFactories.spell.createEmptyValues({
      systemId: srdSystemRecord.id
    }) as unknown as FormValues
    const { user } = await renderCanvas(blank, 'Spell')
    // With portals off, the + list sits on the pane, where jsdom cannot take a mouse press.
    const pickPart = async (name: RegExp) =>
      fireEvent.click(await screen.findByRole('option', { name }, { timeout: 20_000 }))
    const open = async (name: RegExp | string) =>
      user.click(await screen.findByRole('button', { name }, { timeout: 20_000 }))
    await user.type(node('Spell').getByRole('textbox', { name: /^name/i }), 'Ember Bolt')
    await open(/^Add effect/)
    await pickPart(/^Ranged Spell Attack/)

    await open('Add to On Hit')
    await pickPart(/^Damage/)
    const damage = await findGroup(/^Damage, under On Hit$/)
    expect(
      within(damage).queryByRole('combobox', { name: /^selection model/i })
    ).not.toBeInTheDocument()

    await open('Add to On Miss')
    await pickPart(/^Choose One/)
    const choice = await findGroup(/under On Miss$/)
    expect(
      await within(choice).findByRole(
        'combobox',
        { name: /^selection model/i },
        { timeout: 20_000 }
      )
    ).toHaveValue('Choose One')
    expect(
      screen.queryByRole('group', { name: /^Damage.*, under On Miss$/ })
    ).not.toBeInTheDocument()
  }, 120_000)
  it("asks for a box's empty fields once a box follows it, or activation is refused", async () => {
    const blank = authoredFormFactories.spell.createEmptyValues({
      systemId: srdSystemRecord.id
    }) as unknown as FormValues
    const { user, pressSave, saved } = await renderCanvas(blank, 'Spell')
    const addEffect = async (trigger: RegExp) => {
      await user.click(await screen.findByRole('button', { name: /^Add effect/ }))
      // With portals off, the list sits on the pane, where jsdom cannot take a mouse press.
      fireEvent.click(await screen.findByRole('option', { name: trigger }, { timeout: 20_000 }))
    }
    const spell = 'Ember Burst'
    const saving = /^Saving Throw, under Ember Burst$/
    const melee = /^Melee Spell Attack, under Ember Burst$/
    await user.type(node('Spell').getByRole('textbox', { name: /^name/i }), spell)
    const level = await within(await findGroup(spell)).findByRole(
      'combobox',
      { name: /^level/i },
      { timeout: 20_000 }
    )
    const castingTime = node(spell).getByRole('button', { name: /^casting time/i })
    const quietBox = async (title: RegExp) => {
      const box = await findGroup(title)
      await within(box).findByRole('button', { name: /^range/i }, { timeout: 20_000 })
      expect(within(box).queryByText(/Required/)).not.toBeInTheDocument()
      expect(box.querySelector('[data-missing]')).toBeNull()
      expect(
        within(box).queryByRole('combobox', { description: 'Required' })
      ).not.toBeInTheDocument()
    }
    const expectQuietSpell = () => {
      expect(level).not.toHaveAccessibleDescription('Required')
      expect(rowOf(castingTime)).not.toHaveAttribute('data-missing')
    }

    expectQuietSpell()
    await addEffect(/^Saving Throw/)
    await quietBox(saving)
    expect(level).toHaveAccessibleDescription('Required')
    expect(rowOf(castingTime)).toHaveAttribute('data-missing', 'to-fill')

    // A second box after the spell does not make its other box ask.
    await addEffect(/^Melee Spell Attack/)
    await quietBox(melee)
    await quietBox(saving)

    await select(user, spell, /^level/i, /^Cantrip/)
    expect(level).not.toHaveAccessibleDescription('Required')
    expect(rowOf(castingTime)).toHaveAttribute('data-missing', 'to-fill')

    for (const trigger of ['Saving Throw', 'Melee Spell Attack']) {
      // Its row and its box each have the bin.
      await user.click(screen.getAllByRole('button', { name: `Remove ${trigger}` })[0]!)
      await user.click(
        within(await screen.findByRole('dialog')).getByRole('button', { name: 'Remove' })
      )
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    }
    // Nothing follows the spell again, so it is quiet again.
    await waitFor(() => expect(rowOf(castingTime)).not.toHaveAttribute('data-missing'))

    await addEffect(/^Saving Throw/)
    await quietBox(saving)
    await pressSave()
    await waitFor(() => expect(rowOf(castingTime)).toHaveAttribute('data-missing', 'failed'))
    const box = await findGroup(saving)
    await waitFor(() => expect(box.querySelector('[data-missing="failed"]')).not.toBeNull())
    expect(within(box).getByRole('combobox', { name: /^save dc/i })).toHaveAttribute(
      'aria-invalid',
      'true'
    )
    expect(saved).toHaveLength(0)
  }, 180_000)

  it('says the same thing on every kind of control, needed and then refused', async () => {
    const blank = authoredFormFactories.spell.createEmptyValues({
      systemId: srdSystemRecord.id
    }) as unknown as FormValues
    const { user, pressSave } = await renderCanvas(blank, 'Spell')
    await user.click(await screen.findByRole('button', { name: /^Add effect/ }))
    fireEvent.click(
      await screen.findByRole('option', { name: /^Saving Throw/ }, { timeout: 20_000 })
    )
    const textInput = node('Spell').getByRole('textbox', { name: /^name/i })
    const dropdown = await node('Spell').findByRole(
      'combobox',
      { name: /^level/i },
      { timeout: 20_000 }
    )
    const row = node('Spell').getByRole('button', { name: /^casting time/i })

    for (const control of [textInput, dropdown]) {
      await waitFor(() => expect(control).toHaveAccessibleDescription('Required'))
      expect(control).not.toHaveAttribute('aria-invalid', 'true')
    }
    expect(rowOf(row)).toHaveAttribute('data-missing', 'to-fill')
    expect(within(rowOf(row)).getByText('Required')).toBeInTheDocument()
    expect(row).not.toHaveAttribute('aria-invalid')
    // Leaving a blank control is not a refusal, and a value clears the state at once.
    await user.type(textInput, 'a')
    expect(textInput).not.toHaveAccessibleDescription('Required')
    await user.clear(textInput)
    await user.tab()
    expect(textInput).toHaveAccessibleDescription('Required')
    expect(textInput).not.toHaveAttribute('aria-invalid', 'true')

    await pressSave()
    await waitFor(() => expect(textInput).toHaveAttribute('aria-invalid', 'true'))
    expect(textInput).toHaveAccessibleDescription('Name is required.')
    expect(dropdown).toHaveAttribute('aria-invalid', 'true')
    expect(dropdown).toHaveAccessibleDescription('Level is required.')
    expect(rowOf(row)).toHaveAttribute('data-missing', 'failed')
    expect(row).toHaveAttribute('aria-invalid', 'true')
    expect(within(rowOf(row)).getByText('Casting Time is required.')).toBeInTheDocument()
    expect(node('Spell').queryByText('Required')).not.toBeInTheDocument()
  }, 180_000)

  it('asks for rows in both states, on the boxes and their connector rows', async () => {
    const blank = authoredFormFactories.spell.createEmptyValues({
      systemId: srdSystemRecord.id
    }) as unknown as FormValues
    const { user, pressSave } = await renderCanvas(blank, 'Spell')
    // What is added after a refusal is only needed until the next one.
    await pressSave()
    await user.click(await screen.findByRole('button', { name: /^Add effect/ }))
    fireEvent.click(
      await screen.findByRole('option', { name: /^Saving Throw/ }, { timeout: 20_000 })
    )
    const save = await screen.findByRole(
      'group',
      { name: /^Saving Throw, under/ },
      { timeout: 20_000 }
    )
    await pressSave()
    // Publication refuses an effect with no results, so its box asks for one.
    await waitFor(() =>
      expect(within(save).getByText('At least one result is required.')).toBeInTheDocument()
    )

    await user.click(screen.getByRole('button', { name: 'Add to On Save Failure' }))
    fireEvent.click(await screen.findByRole('option', { name: /^Damage/ }, { timeout: 20_000 }))
    const damage = await screen.findByRole('group', { name: /^Damage, under/ }, { timeout: 20_000 })
    const connector = () =>
      within(damage).getByRole('button', { name: 'Choose Scaling' }).closest('li') as HTMLElement
    const damageType = await within(damage).findByRole(
      'combobox',
      { name: /^damage type/i },
      { timeout: 20_000 }
    )
    await pressSave()
    await waitFor(() => expect(damageType).toHaveAttribute('aria-invalid', 'true'))
    // Its help sits beside the row's label, and asking for it opens no menu.
    await user.click(within(connector()).getByRole('button', { name: 'About Scaling' }))
    expect(await screen.findByText('How the amount goes up at higher levels.')).toBeInTheDocument()
    expect(screen.queryByRole('menuitem')).not.toBeInTheDocument()
    // An optional row is never asked for, not even by a refused activation.
    expect(connector()).not.toHaveAttribute('data-missing')
    expect(within(connector()).queryByText(/required/i)).not.toBeInTheDocument()
  }, 180_000)

  it('explains a field from its node map without opening the row it sits on', async () => {
    const blank = authoredFormFactories.spell.createEmptyValues({
      systemId: srdSystemRecord.id
    }) as unknown as FormValues
    const { user } = await renderCanvas(blank, 'Spell')
    const spell = await screen.findByRole('group', { name: 'Spell' }, { timeout: 20_000 })
    const row = await within(spell).findByRole(
      'button',
      { name: /^casting time/i },
      { timeout: 20_000 }
    )
    const about = within(spell).getByRole('button', { name: 'About Casting Time' })
    expect(row).not.toContainElement(about)

    await user.click(about)
    expect(
      await screen.findByText('How long the caster spends casting before the spell happens.')
    ).toBeInTheDocument()
    // The row is still closed and empty: nothing was added by asking about it.
    expect(rowOf(row)).toHaveTextContent('Nothing set')
    expect(row).toHaveAttribute('aria-expanded', 'false')
    expect(
      within(spell).queryByRole('combobox', { name: /^casting time/i })
    ).not.toBeInTheDocument()

    // A dropdown says it the same way, and a name that says enough has no icon.
    expect(within(spell).getByRole('button', { name: 'About Level' })).toBeInTheDocument()
    expect(within(spell).queryByRole('button', { name: 'About Name' })).not.toBeInTheDocument()
  }, 180_000)

  it('keeps optional fields in their section, closed, and shows what is set inside', async () => {
    const { user } = await renderCanvas()
    const spell = node('Fireball')
    const casting = await spell.findByRole('button', { name: /^school and components$/i })

    // What is stored is said on the closed row, so nothing set is out of sight.
    expect(casting).toHaveAttribute('aria-expanded', 'false')
    // Every value set is read out, never a count of them.
    expect(rowOf(casting)).toHaveTextContent(/^School and components.*Evocation/)
    expect(rowOf(casting)).not.toHaveTextContent(/\d set/)
    expect(spell.queryByRole('combobox', { name: /^magic school/i })).not.toBeInTheDocument()
    // A section with one optional field leaves it on the box, and no box hides anything else.
    expect(spell.getByRole('button', { name: /^description/i })).toBeInTheDocument()
    expect(spell.queryByRole('button', { name: /more fields/i })).not.toBeInTheDocument()

    await user.click(casting)
    expect(spell.getByRole('combobox', { name: /^magic school/i })).toBeInTheDocument()

    // A part's title says its kind, so it is not a field anywhere on the part.
    for (const group of screen.queryAllByRole('button', { name: /^special cases/i }))
      await user.click(group)
    expect(screen.queryByText(/^(effect kind|outcome path|order|id)$/i)).not.toBeInTheDocument()
  }, 180_000)

  it('says nothing is set on a group that holds only what the node map fills in', async () => {
    await renderCanvas()

    const groups = await screen.findAllByRole('button', { name: /^special cases/i })

    for (const group of groups) expect(rowOf(group).textContent).toBe('Special casesNothing set')
  }, 180_000)

  it('marks a closed group that hides a missing value, and opens it when activation is refused', async () => {
    const blank = authoredFormFactories.vehicle.createEmptyValues({
      systemId: srdSystemRecord.id
    }) as unknown as FormValues
    const user = userEvent.setup()
    const saved = vi.fn()
    render(
      <TestRouterProvider>
        <AuthoringCanvasHarness
          initialValues={{ ...blank, cost: { currencyId: srdSystemRecord.id } }}
          mapId='vehicle'
          rootKindLabel='Vehicle'
          onSave={saved}
        />
      </TestRouterProvider>
    )
    const vehicle = await screen.findByRole('group', { name: 'Vehicle' }, { timeout: 20_000 })
    const group = await within(vehicle).findByRole(
      'button',
      { name: /^cost and properties/i },
      { timeout: 20_000 }
    )
    // A box nothing follows asks for nothing until activation is tried.
    expect(group).toHaveAttribute('aria-expanded', 'false')
    expect(rowOf(group)).not.toHaveAttribute('data-missing')

    await user.click(screen.getByRole('button', { name: 'Activate' }))

    await waitFor(() => expect(group).toHaveAttribute('aria-expanded', 'true'), { timeout: 10_000 })
    expect(rowOf(group)).toHaveAttribute('data-missing', 'failed')
    expect(within(vehicle).getByRole('button', { name: /^cost \b/i })).toBeInTheDocument()
    expect(saved).not.toHaveBeenCalled()
  }, 180_000)

  it('marks a closed group that hides a missing value once a node is added after it', async () => {
    const blank = authoredFormFactories.equipment.createEmptyValues({
      systemId: srdSystemRecord.id
    }) as unknown as FormValues
    const user = userEvent.setup()
    render(
      <TestRouterProvider>
        <AuthoringCanvasHarness
          initialValues={{ ...blank, cost: { currencyId: srdSystemRecord.id }, weight: {} }}
          mapId='equipment'
          rootKindLabel='Equipment'
          onSave={vi.fn()}
        />
      </TestRouterProvider>
    )
    const item = await screen.findByRole('group', { name: 'Equipment' }, { timeout: 20_000 })
    const group = await within(item).findByRole(
      'button',
      { name: /^cost and weight/i },
      { timeout: 20_000 }
    )
    expect(rowOf(group)).not.toHaveAttribute('data-missing')

    await user.click(screen.getByRole('button', { name: /^add effect/i }))
    fireEvent.click(await screen.findByRole('option', { name: /^Activated/ }, { timeout: 20_000 }))

    // Something follows the box now, so it asks, without opening what the author closed.
    await waitFor(() => expect(rowOf(group)).toHaveAttribute('data-missing', 'to-fill'), {
      timeout: 20_000
    })
    expect(group).toHaveAttribute('aria-expanded', 'false')
    expect(within(rowOf(group)).getByText(/required/i)).toBeInTheDocument()
  }, 180_000)

  it('reads a stored "no growth" as blank and saves the record unchanged', async () => {
    const stored = JSON.parse(
      JSON.stringify(values, (_, value) => {
        if (value?.effectKind !== 'DAMAGE') return value
        const { scalingSource, levels, breakpoints, classId, min, max, ...rest } = value
        return { ...rest, diceConfig: '8d6', scalingKind: 'NONE' }
      })
    ) as FormValues
    const { save } = await renderCanvas(stored)
    const damage = await screen.findAllByRole(
      'group',
      { name: /^Damage, under/ },
      { timeout: 20_000 }
    )
    for (const box of damage) {
      expect(
        await within(box).findByRole('button', { name: 'Choose Scaling' }, { timeout: 20_000 })
      ).toBeInTheDocument()
      expect(within(box).queryByText(/not offered|required/i)).not.toBeInTheDocument()
    }
    expect(screen.queryByRole('group', { name: /detail of Damage$/ })).not.toBeInTheDocument()
    expect((await save()).effects).toEqual((stored as unknown as typeof fireball).effects)
  }, 180_000)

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
          { name: /^(choose|change) scaling$/i },
          { timeout: 20_000 }
        )
      )
      const item = await screen.findByRole('menuitem', { name: option })
      expect(screen.getAllByRole('menuitem').map((entry) => entry.textContent)).toEqual([
        'Per Level',
        'Breakpoints'
      ])
      fireEvent.click(item)
    }
    const follows = (first: Node, second: Node) =>
      Boolean(first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING)
    await user.type(node('Spell').getByRole('textbox', { name: /^name/i }), 'Ember Burst')

    await user.click(await screen.findByRole('button', { name: /^Add effect/ }))
    await pickPart(/^Saving Throw/)
    const saving = /^Saving Throw, under Ember Burst$/
    await fillSpellBasics(user, 'Ember Burst')
    await fillEffectBasics(user, saving)
    // No DC method is chosen for the author, and the save ability waits for that answer.
    await choose(saving, /^save dc/i, /^Source Save DC/)
    const saveAbility = await within(await group(saving)).findByRole(
      'combobox',
      { name: /^save ability/i },
      { timeout: 20_000 }
    )
    // Nothing follows the save yet, so its blank fields do not ask.
    expect(saveAbility).not.toHaveAccessibleDescription('Required')
    expect(saveAbility).toBeRequired()
    expect(saveAbility).not.toHaveAttribute('aria-invalid', 'true')

    expect(
      await screen.findByRole('button', { name: 'Add to On Save Success' })
    ).toBeInTheDocument()
    const needed = within(await group(saving))
    expect(needed.queryByText(/Required/)).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Add to On Save Failure' }))
    await pickPart(/^Damage/)
    const damage = /^Damage, under On Save Failure$/
    await waitFor(() => expect(screen.queryByText(/at least one result/)).not.toBeInTheDocument())
    const damageType = await within(await group(damage)).findByRole(
      'combobox',
      { name: /^damage type/i },
      { timeout: 20_000 }
    )
    // The save is now followed by a box and asks; the new box does not yet.
    await waitFor(() => expect(saveAbility).toHaveAccessibleDescription('Required'))
    expect(damageType).not.toHaveAccessibleDescription('Required')
    // An optional field has one home, its group, even where a hidden rule shares its path.
    expect(
      within(await group(damage)).queryByRole('textbox', { name: /^multiplier/i })
    ).not.toBeInTheDocument()
    expect(screen.queryByText(/\d+ required/)).not.toBeInTheDocument()

    await pressSave()
    await waitFor(() => expect(damageType).toHaveAttribute('aria-invalid', 'true'))
    expect(saveAbility).toHaveAttribute('aria-invalid', 'true')
    await waitFor(() => expect(saveAbility).toHaveFocus())
    expect(screen.getByText(/^Not activated\. Fill in the highlighted fields/)).toBeInTheDocument()
    expect(saved).toHaveLength(0)

    await choose(saving, /^save ability/i, /^Dexterity/)
    await choose(damage, /^damage type/i, /^Fire/)
    // A fixed amount is asked the same way, and is gone again once Dice is the type.
    await choose(damage, /^amount type/i, /^Fixed/)
    const blankAmount = await within(await group(damage)).findByRole('textbox', {
      name: /^amount$/i
    })
    expect(blankAmount).toHaveValue('')
    expect(blankAmount).toHaveAccessibleDescription('Required')
    await choose(damage, /^amount type/i, /^Dice/)

    // The dice are asked at once, while scaling is still blank, and they must read as dice.
    const blankDice = await within(await group(damage)).findByRole('textbox', {
      name: /^dice/i
    })
    expect(within(await group(damage)).getAllByRole('textbox', { name: /dice/i })).toHaveLength(1)
    expect(blankDice).toHaveValue('')
    expect(blankDice).toHaveAccessibleDescription('Required')
    expect(
      within(await group(damage)).getByRole('button', { name: 'Choose Scaling' })
    ).toBeInTheDocument()
    await user.type(blankDice, 'abc')
    await pressSave()
    await waitFor(() => expect(blankDice).toHaveAttribute('aria-invalid', 'true'))
    expect(screen.getByText(/^Enter one kind of die/)).toBeInTheDocument()
    expect(
      screen.getByText(/^Not activated\. Correct the highlighted fields, starting with Dice/)
    ).toBeInTheDocument()
    expect(saved).toHaveLength(0)

    // A table holds the dice in its rows, so the author is asked before the typed value is dropped.
    await chooseScaling(damage, 'Per Level')
    await user.click(
      within(await screen.findByRole('dialog'))
        .getAllByRole('button')
        .at(-1)!
    )

    // Once chosen, the row shows its detail, and the choice is changed there.
    const perLevel = await group(/^Scaling, detail of Damage$/)
    const amounts = within(perLevel)
    const source = amounts.getByRole('combobox', { name: /^which level/i })
    // Added after the refused activation, so it is still only to fill in.
    expect(source).not.toHaveAttribute('aria-invalid', 'true')
    // One header and a line that adds a row stand there before there is any row.
    const addLevel = await amounts.findByRole('button', { name: 'Add level' }, { timeout: 20_000 })
    expect(follows(source, amounts.getByText(/^Damage Dice/))).toBe(true)
    expect(follows(amounts.getByText(/^Level/), addLevel)).toBe(true)
    expect(amounts.queryByText('Levels')).not.toBeInTheDocument()
    expect(amounts.queryByRole('button', { name: /^add levels/i })).not.toBeInTheDocument()

    await user.click(addLevel)
    const first = await amounts.findByRole('textbox', { name: 'Level' })
    await waitFor(() => expect(first).toHaveFocus())
    expect(first).toHaveValue('')
    await user.type(first, '3')
    await user.click(addLevel)
    await waitFor(() => expect(amounts.getAllByRole('textbox', { name: 'Level' })).toHaveLength(2))
    await user.type(amounts.getAllByRole('textbox', { name: 'Level' })[1]!, '4')

    // A row is named by the level it holds, and the titles are written once.
    expect(amounts.getByRole('textbox', { name: 'Damage Dice, level 3' })).toBeInTheDocument()
    expect(amounts.getByRole('textbox', { name: 'Damage Dice, level 4' })).toBeInTheDocument()
    expect(amounts.getByRole('button', { name: 'Remove level 4' })).toBeInTheDocument()
    expect(amounts.getAllByText(/^Damage Dice/)).toHaveLength(1)
    expect(amounts.queryByText('Details')).not.toBeInTheDocument()
    expect(amounts.queryByText(/^Level [12]$/)).not.toBeInTheDocument()
    // The level column is titled by what the levels are counted on, once that is chosen.
    await choose(/detail of Damage$/, /^which level/i, /^Spell Cast Level/)
    expect(
      await amounts.findByText(/^Spell Cast Level\s*\*$/, { selector: 'span' })
    ).toBeInTheDocument()
    expect(
      within(await group(damage)).queryByRole('textbox', { name: /^dice/i })
    ).not.toBeInTheDocument()

    await user.click(amounts.getByRole('button', { name: /^remove scaling/i }))
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Remove' })
    )
    // Removing the detail leaves no choice made, not "None".
    const choiceLine = await within(await group(damage)).findByRole('button', {
      name: 'Choose Scaling'
    })
    expect(choiceLine).toBeInTheDocument()
    expect(screen.queryByRole('group', { name: /detail of Damage$/ })).not.toBeInTheDocument()

    await chooseScaling(damage, 'Breakpoints')
    const breakpoints = await group(/^Scaling, detail of Damage$/)
    // Any list of short rows is drawn the same way, the amount of a value object included.
    await user.click(
      await within(breakpoints).findByRole(
        'button',
        { name: 'Add breakpoint' },
        { timeout: 20_000 }
      )
    )
    await user.type(await within(breakpoints).findByRole('textbox', { name: 'Level' }), '5')
    expect(
      await within(breakpoints).findByRole('textbox', { name: 'Dice, level 5' })
    ).toBeInTheDocument()
    expect(within(breakpoints).queryByText('Details')).not.toBeInTheDocument()

    await user.click(
      within(await group(/^Scaling, detail of Damage$/)).getByRole('button', {
        name: /^remove scaling/i
      })
    )
    const confirm = screen.queryByRole('dialog')
    if (confirm) await user.click(within(confirm).getByRole('button', { name: 'Remove' }))
    await waitFor(() =>
      expect(screen.queryByRole('group', { name: /detail of Damage$/ })).not.toBeInTheDocument()
    )
    // The dice are asked right after the kind of value, on the box, filled or not.
    const dice = await within(await group(damage)).findByRole('textbox', { name: /^dice/i })
    const onBox = within(await group(damage))
    expect(follows(onBox.getByRole('combobox', { name: /^amount type/i }), dice)).toBe(true)
    expect(follows(dice, onBox.getByRole('button', { name: /choose scaling/i }))).toBe(true)
    await user.type(dice, '8d6')
    expect(onBox.getByRole('textbox', { name: /^dice/i })).toHaveValue('8d6')

    const activated = await save()
    expect(activated.effects?.[0]).toMatchObject({
      invocation: { triggerCode: 'SAVING_THROW' },
      paths: [
        {
          pathCode: 'ON_SAVE_FAIL',
          results: [
            {
              resultKind: 'SINGLE',
              outcomes: [{ effectKind: 'DAMAGE', diceConfig: '8d6' }]
            }
          ]
        }
      ]
    })
    // Growth chosen and then removed leaves nothing behind.
    // JSON keeps only what was left holding a value.
    const kept = JSON.stringify(activated.effects)
    for (const key of ['scalingKind', 'scalingSource', 'levels', 'breakpoints']) {
      expect(kept).not.toContain(`"${key}"`)
    }
    expect(activated).not.toHaveProperty('effects.0.paths.0.results.0.outcomes.0.levels.0')
    // Nothing on the canvas asks for the path's group, and publication accepts the spell.
    expect(activated.effects![0]!.paths![0]).toMatchObject({ groupType: 'SINGLE' })
    // As publication reads it: blank meanings written in, and the owner added.
    const published = writeBlankMeanings('spell', {
      ...JSON.parse(JSON.stringify(authoredFormFactories.spell.normalizeForSubmit(activated))),
      userId: 'author'
    })
    expect(() => parsePublicationDocument('SPELL', published)).not.toThrow()
  }, 180_000)
})

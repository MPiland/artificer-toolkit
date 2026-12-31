import { FormApi } from '@tanstack/react-form'
import { describe, expect, it } from 'vitest'
import { srdBaselineContent } from '@artificer-toolkit/source-data/srd/index.js'
import { bestowCurse } from '@artificer-toolkit/source-data/srd/spells/bestow-curse.js'
import { fireball } from '@artificer-toolkit/source-data/srd/spells/fireball.js'
import { guidingBolt } from '@artificer-toolkit/source-data/srd/spells/guiding-bolt.js'
import { resolveFixtureNodeRuntime } from '#test/nodeRuntimeResolver'
import { buildAuthoringCanvasGraph } from '../canvas/authoringCanvasGraph'
import {
  attachCanvasPart,
  removeCanvasPart,
  type CanvasNode,
  type CanvasSlot
} from '../canvas/authoringCanvasModel'
import { getAuthoringFieldValue } from '../utils/pathUtils'

type Values = Record<string, unknown>

async function graphOf(values: Values) {
  const model = await resolveFixtureNodeRuntime({ mapId: 'spell', values })
  // Every definition, also those a row of several keeps closed until it is opened.
  return buildAuthoringCanvasGraph({ model, values, rootKindLabel: 'Spell', openAll: true })
}

/** Every effect of a root result list, by field name; deeper ones are edited inside those. */
function storedEffects(value: unknown, name = ''): string[] {
  if (Array.isArray(value)) {
    return value.flatMap((entry, index) => storedEffects(entry, `${name}[${index}]`))
  }
  if (typeof value !== 'object' || value === null) return []
  return Object.entries(value).flatMap(([key, entry]) => {
    const child = name ? `${name}.${key}` : key
    const own =
      /^effects\[\d+\]\.paths\[\d+\]\.results\[\d+\]$/.test(name) &&
      key === 'outcomes' &&
      Array.isArray(entry)
        ? entry.map((_, index) => `${child}[${index}]`)
        : []
    return [...own, ...storedEffects(entry, child)]
  })
}

const fieldsOf = (node: CanvasNode | undefined) =>
  node?.blocks.flatMap((block) => block.fields.map((field) => field.fieldName)) ?? []

describe('Authoring canvas over the SRD spells', () => {
  it('opens every spell without changing it, with one node for each stored effect', async () => {
    const spells = srdBaselineContent.subjects.spells
    for (const spell of spells) {
      const values = structuredClone(spell) as unknown as Values
      const graph = await graphOf(values)

      expect(values, spell.label).toEqual(spell)
      const ids = graph.map((node) => node.id)
      expect(new Set(ids).size, spell.label).toBe(ids.length)
      for (const name of storedEffects(values)) expect(ids, spell.label).toContain(name)
      for (const node of graph) {
        if (node.parentId === undefined) continue
        const parent = graph.find((candidate) => candidate.id === node.parentId)
        expect(
          parent?.rows.map((row) => row.id),
          `${spell.label} ${node.id}`
        ).toContain(node.parentRow)
      }
    }
    expect(spells.length).toBeGreaterThan(300)
  }, 480_000)

  it('draws both On Hit records of Guiding Bolt on one line, each setting on its own effect', async () => {
    const graph = await graphOf(guidingBolt as unknown as Values)
    const effect = graph.find((node) => node.title !== 'Spell' && node.parentId === 'root')!
    const onHit = effect.rows.filter((row) => row.label === 'On Hit')

    expect(onHit).toHaveLength(1)
    const children = graph.filter((node) => node.parentRow === onHit[0]!.id)
    expect(children.map((node) => node.id)).toEqual([
      'effects[0].paths[0].results[0].outcomes[0]',
      'effects[0].paths[0].results[1].outcomes[0]'
    ])
    expect(fieldsOf(children[1])).toContain('effects[0].paths[0].results[1].duration')
    expect(graph.some((node) => node.isShared)).toBe(false)
  }, 60_000)
})

describe('Authoring canvas outcome type', () => {
  const list = 'effects[0].paths[0].results[0].outcomes'
  const resultKind = 'effects[0].paths[0].results[0].resultKind'

  async function open(chosen: 'SINGLE' | 'SEQUENCE') {
    const values = structuredClone(fireball) as unknown as Values
    const form = new FormApi({ defaultValues: values })
    form.mount()
    form.setFieldValue(resultKind, chosen)
    const effect = getAuthoringFieldValue(form.state.values, `${list}[0]`)
    const graph = await graphOf(form.state.values)
    const slot = graph
      .find((node) => node.id === 'effects[0]')!
      .rows.find((row) => row.result?.code === 'ON_SAVE_FAIL')!
    expect(slot.connected).toBe(true)
    const listSlot: CanvasSlot = {
      fieldName: list,
      label: 'Outcome',
      group: slot.result!.records.group,
      ownerMapId: 'path',
      context: {},
      soleChoice: { fieldName: resultKind, value: 'SINGLE' }
    }
    return { form, effect, listSlot }
  }
  const chosenIn = (values: Values) => getAuthoringFieldValue(values, resultKind)

  it('asks when a second outcome makes it a question, and answers it again when one is left', async () => {
    const { form, effect, listSlot } = await open('SINGLE')

    attachCanvasPart(form, listSlot, effect)
    expect(chosenIn(form.state.values)).toBeUndefined()

    form.setFieldValue(resultKind, 'SEQUENCE')
    attachCanvasPart(form, listSlot, effect)
    expect(chosenIn(form.state.values)).toBe('SEQUENCE')

    removeCanvasPart(form, { fieldName: list, rowIndex: 2 })
    removeCanvasPart(form, {
      fieldName: list,
      rowIndex: 1,
      restores: listSlot.soleChoice
    })
    expect(chosenIn(form.state.values)).toBe('SINGLE')
  }, 60_000)

  it('keeps a stored sequence when another outcome joins a lone one', async () => {
    const { form, effect, listSlot } = await open('SEQUENCE')

    attachCanvasPart(form, listSlot, effect)

    expect(chosenIn(form.state.values)).toBe('SEQUENCE')
  }, 60_000)
})

describe('Authoring canvas adding to a result', () => {
  async function joinable(values: Values) {
    const graph = await graphOf(values)
    const row = graph
      .find((node) => node.id === 'effects[0]')!
      .rows.find((candidate) => candidate.result?.code === 'ON_SAVE_FAIL')!
    return row.result!.join('CONDITION')
  }

  it('leaves out a record whose set duration would take the new effect with it', async () => {
    const values = structuredClone(fireball) as unknown as Values
    expect(await joinable(values)).toBeDefined()

    const form = new FormApi({ defaultValues: values })
    form.mount()
    form.setFieldValue('effects[0].paths[0].results[0].duration', {
      id: 'duration',
      durationKind: 'MINUTE',
      amount: 1
    })

    expect(await joinable(form.state.values)).toBeUndefined()
  }, 60_000)
})

describe('Authoring canvas result blocks', () => {
  it('gives each choice one Effects line over the blocks it holds', async () => {
    const graph = await graphOf(bestowCurse as unknown as Values)
    const option = graph.find((node) => node.id === 'effects[0].paths[0].results[0]')!
    const effects = option.rows.filter((row) => row.label === 'Effects')

    expect(effects.map((row) => row.id)).toEqual(['effects[0].paths[0].results[0].resultBlocks'])
    expect(effects[0]!.result!.records.fieldName).toBe(effects[0]!.id)
  }, 60_000)

  it('draws the effects of two blocks on one result line, and offers a new block when none takes another', async () => {
    const values = structuredClone(fireball) as unknown as Values
    const results = 'effects[0].paths[0].results'
    const [block] = getAuthoringFieldValue(values, results) as Record<string, unknown>[]
    const form = new FormApi({ defaultValues: values })
    form.mount()
    form.setFieldValue(results, [
      { ...block, duration: { id: 'duration', durationKind: 'MINUTE', amount: 1 } },
      { ...structuredClone(block), id: 'second', order: 2 }
    ])

    const graph = await graphOf(form.state.values)
    const line = graph
      .find((node) => node.id === 'effects[0]')!
      .rows.filter((row) => row.result?.code === 'ON_SAVE_FAIL')

    expect(line).toHaveLength(1)
    expect(graph.filter((node) => node.parentRow === line[0]!.id).map((node) => node.id)).toEqual([
      `${results}[0].outcomes[0]`,
      `${results}[1].outcomes[0]`
    ])
    expect(line[0]!.result!.join('CONDITION')?.fieldName).toBe(`${results}[1].outcomes`)

    form.setFieldValue(`${results}[1].duration`, { id: 'other', durationKind: 'MINUTE', amount: 1 })
    const full = (await graphOf(form.state.values))
      .find((node) => node.id === 'effects[0]')!
      .rows.find((row) => row.result?.code === 'ON_SAVE_FAIL')!
    expect(full.result!.join('CONDITION')).toBeUndefined()
    expect(full.result!.grow()?.fieldName).toBe(results)
  }, 60_000)
})

import { describe, expect, it } from 'vitest'
import type { NodeRuntimeResolveResponseDto } from '@artificer-toolkit/schema/api/nodeRuntime'
import { srdBaselineContent } from '@artificer-toolkit/source-data/srd/index.js'
import { resolveFixtureNodeRuntime } from '#test/nodeRuntimeResolver'
import { buildAuthoringCanvasGraph } from '../canvas/authoringCanvasGraph'
import { isSameOrInside } from '../canvas/authoringCanvasModel'
import { getResolvedAuthoringScope } from '../authoring-schema/resolvedAuthoringScope'
import {
  getAuthoringFieldValue,
  setAuthoringFieldValue,
  toAuthoringFieldName
} from '../utils/pathUtils'
import { findMissingRequiredFields } from '../validation/authoringProgress'
import { isRecord } from '../utils/valueGuards'

type Values = Record<string, unknown>

const MAP_IDS = {
  backgrounds: 'background',
  classes: 'class',
  creatures: 'creature',
  equipment: 'equipment',
  feats: 'feat',
  races: 'race',
  spells: 'spell',
  vehicles: 'vehicle'
} satisfies Record<keyof typeof srdBaselineContent.subjects, string>

/** Every field the node maps ask an author for in a record, as the Advanced form walks them. */
function* askedFields(
  model: NodeRuntimeResolveResponseDto,
  values: Values,
  entries: Set<string>,
  prefix?: string,
  /** Collects the groups asked for, by field name. */
  groups?: Map<string, string>
): Generator<{ fieldName: string; label: string }> {
  for (const node of model.steps.flatMap((step) => step.sections).flatMap((s) => s.nodes)) {
    if (!node.visible || node.authoring.exposure === 'system') continue
    const fieldName = toAuthoringFieldName(prefix, node.path)
    if (node.kind !== 'GROUP') {
      yield { fieldName, label: node.label }
      continue
    }
    groups?.set(fieldName, node.label)
    const value = getAuthoringFieldValue(values, fieldName)
    const entryNames =
      node.groupKind === 'OBJECT'
        ? [fieldName]
        : Array.isArray(value)
          ? value.map((_, index) => `${fieldName}[${index}]`)
          : []
    for (const entryName of entryNames) {
      entries.add(entryName)
      if (!isRecord(getAuthoringFieldValue(values, entryName))) continue
      const scope = getResolvedAuthoringScope(model, node.childMapId, entryName)
      if (scope) yield* askedFields(scope, values, entries, entryName, groups)
    }
  }
}

/**
 * What a box says without a field for it. Each is a choice the author made by where they added the
 * box, or one with nothing left to choose.
 */
const STATED_WITHOUT_A_FIELD = [
  // The box's title is its kind, and changing kind is adding another box.
  'effectKind "Effect Kind"',
  // One type is offered where nothing is related to the subject.
  'kind "Condition Type"',
  // The row a box hangs from is its path.
  'pathCode "Behavior Path"',
  'pathCode "Outcome Path"',
  // Order only matters between outcomes, so a lone one is not asked how it resolves.
  'resultKind "Outcome Type"',
  // Asked only once it is something other than every result applying.
  'selectionKind "Selection Model"'
]

describe('Authoring canvas over every SRD record', () => {
  it('draws every field the node maps ask for, on a box or as the row that states it', async () => {
    const undrawn = new Map<string, string>()
    const stated = new Set<string>()
    let asks = 0
    for (const [collection, mapId] of Object.entries(MAP_IDS)) {
      for (const record of srdBaselineContent.subjects[collection as keyof typeof MAP_IDS]) {
        const values = structuredClone(record) as unknown as Values
        const model = await resolveFixtureNodeRuntime({ mapId, values })
        const entries = new Set<string>()
        const asked = [...askedFields(model, values, entries)]
        // Every record's settings are opened, as its "Settings" link does one record at a time.
        const graph = buildAuthoringCanvasGraph({
          model,
          values,
          rootKindLabel: mapId,
          openAll: true,
          openedRecords: entries
        })
        // Opening is all a save writes back, so the stored value is what would be saved.
        expect(values, record.label).toEqual(record)
        const fields = graph.flatMap((node) => node.blocks.flatMap((block) => block.fields))
        // Bookkeeping such as "Starts From" and "Outcome Group" is never the author's to set.
        expect(
          fields
            .filter((field) => field.node.authoring.exposure === 'system')
            .map((field) => `${record.label} ${field.fieldName}`)
        ).toEqual([])
        const drawn = new Set([
          ...fields.map((field) => field.fieldName),
          ...graph.flatMap((node) => node.rows.flatMap((row) => row.fieldNames))
        ])
        // A group kept on its box opens into the same fields the Advanced form draws for it.
        const groups = fields
          .filter((field) => field.node.kind === 'GROUP')
          .map((field) => field.fieldName)
        asks += asked.length
        for (const { fieldName, label } of asked) {
          if (drawn.has(fieldName)) continue
          if (groups.some((group) => isSameOrInside(fieldName, group))) continue
          const leaf = `${fieldName.slice(fieldName.lastIndexOf('.') + 1)} "${label}"`
          stated.add(leaf)
          if (STATED_WITHOUT_A_FIELD.includes(leaf)) {
            const holder = fieldName.slice(0, fieldName.lastIndexOf('.'))
            const value = getAuthoringFieldValue(values, fieldName)
            const where = `${record.label} ${fieldName}`
            // A value that says something is never left unsaid.
            expect(value, where).toBeTruthy()
            if (leaf.startsWith('selectionKind')) expect(value, where).toBe('FIXED')
            if (leaf.startsWith('resultKind')) {
              const outcomes = getAuthoringFieldValue(values, `${holder}.outcomes`)
              expect(Array.isArray(outcomes) ? outcomes.length : 0, where).toBeLessThan(2)
            }
            continue
          }
          const shape = `${mapId}: ${fieldName.replace(/\[\d+\]/g, '[]')} "${label}"`
          if (!undrawn.has(shape)) undrawn.set(shape, record.label)
        }
      }
    }
    expect([...undrawn].map(([shape, example]) => `${shape} (${example})`)).toEqual([])
    expect([...stated].sort()).toEqual(STATED_WITHOUT_A_FIELD)
    expect(asks).toBeGreaterThan(50_000)
  }, 240_000)

  it('asks for every stored field while that field is still blank, so an author can reach it', async () => {
    // A field or group shown only because it is stored cannot be written from blank. Each shape is
    // tried on the first records that store it.
    const RECORDS_PER_SHAPE = 2
    const tried = new Map<string, number>()
    const unreachable: string[] = []
    for (const [collection, mapId] of Object.entries(MAP_IDS)) {
      for (const record of srdBaselineContent.subjects[collection as keyof typeof MAP_IDS]) {
        const stored = structuredClone(record) as unknown as Values
        const model = await resolveFixtureNodeRuntime({ mapId, values: stored })
        const groups = new Map<string, string>()
        const fields = [...askedFields(model, stored, new Set(), undefined, groups)]
        const places = [
          ...fields.map((field) => [field.fieldName, field.label] as const),
          ...groups
        ]
        for (const [fieldName, label] of places) {
          const value = getAuthoringFieldValue(stored, fieldName)
          if (value === undefined || value === null || value === '') continue
          const shape = `${mapId}: ${fieldName.replace(/\[\d+\]/g, '[]')} "${label}"`
          const tries = tried.get(shape) ?? 0
          if (tries === RECORDS_PER_SHAPE) continue
          tried.set(shape, tries + 1)
          const values = setAuthoringFieldValue(stored, fieldName, undefined)
          const blanked = await resolveFixtureNodeRuntime({ mapId, values })
          const askedGroups = new Map<string, string>()
          const asked = [...askedFields(blanked, values, new Set(), undefined, askedGroups)]
          if (!askedGroups.has(fieldName) && !asked.some((field) => field.fieldName === fieldName))
            unreachable.push(`${shape} (${record.label})`)
        }
      }
    }
    expect(unreachable).toEqual([
      // Relentless Rage holds charges without being marked Limited Use, which is what offers them.
      'class: features[].charges "Charges" (Barbarian)'
    ])
    expect(tried.size).toBeGreaterThan(500)
  }, 600_000)

  it('asks for when a save repeats, and for what triggers it, once its timing needs them', async () => {
    const aboleth = srdBaselineContent.subjects.creatures.find(
      (record) => record.label === 'Aboleth'
    )!
    // Its disease is saved against again only when something triggers it.
    const save = 'features[7].effects[0].paths[0].results[0].outcomes[1]'
    const read = async (change: Values) => {
      const values = structuredClone(aboleth) as unknown as Values
      Object.assign(getAuthoringFieldValue(values, save) as Values, change)
      const model = await resolveFixtureNodeRuntime({ mapId: 'creature', values })
      const graph = buildAuthoringCanvasGraph({
        model,
        values,
        rootKindLabel: 'Creature',
        openAll: true
      })
      const drawn = new Set([
        ...graph.flatMap((node) =>
          node.blocks.flatMap((block) => block.fields.map((field) => field.fieldName))
        ),
        ...graph.flatMap((node) => node.rows.flatMap((row) => row.fieldNames))
      ])
      const sections = model.steps.flatMap((step) => step.sections)
      // What the canvas marks Required: each missing field it draws.
      return [...findMissingRequiredFields(sections, values, undefined, model)]
        .filter((missing) => drawn.has(missing.fieldName))
        .map((missing) => `${missing.label} at ${missing.fieldName}`)
    }

    expect(await read({})).toEqual([])
    expect(await read({ repeatTriggers: [] })).toEqual([
      `Repeat Triggers at ${save}.repeatTriggers`
    ])
    expect(await read({ timing: 'IMMEDIATE', repeatTriggers: [] })).toEqual([
      `Repeat Timing at ${save}.repeatTiming`
    ])
  })
})

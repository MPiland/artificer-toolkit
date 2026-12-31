import { describe, expect, it } from 'vitest'
import { srdBaselineContent } from '@artificer-toolkit/source-data/srd/index.js'
import { resolveFixtureNodeRuntime } from '#test/nodeRuntimeResolver'
import { buildAuthoringCanvasGraph } from '../canvas/authoringCanvasGraph'
import { locateRefusedBox } from '../canvas/authoringCanvasModel'
import { getAuthoringFieldValue } from '../utils/pathUtils'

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

const isRecord = (value: unknown): value is Values => typeof value === 'object' && value !== null

/** Every stored restriction: a value whose groups hold contexts, by field name. */
function storedRestrictions(value: unknown, name = ''): { name: string; groups: Values[] }[] {
  if (Array.isArray(value)) {
    return value.flatMap((entry, index) => storedRestrictions(entry, `${name}[${index}]`))
  }
  if (!isRecord(value)) return []
  const groups = value.groups
  const own =
    Array.isArray(groups) && groups.every((group) => isRecord(group) && 'contexts' in group)
      ? [{ name, groups: groups as Values[] }]
      : []
  return [
    ...own,
    ...Object.entries(value).flatMap(([key, entry]) =>
      storedRestrictions(entry, name ? `${name}.${key}` : key)
    )
  ]
}

describe('Authoring canvas over the SRD restrictions', () => {
  const graphOf = async (label: string, change?: (values: Values) => void) => {
    const values = structuredClone(
      srdBaselineContent.subjects.classes.find((record) => record.label === label)
    ) as unknown as Values
    change?.(values)
    const model = await resolveFixtureNodeRuntime({ mapId: 'class', values })
    return buildAuthoringCanvasGraph({ model, values, rootKindLabel: 'Class', openAll: true })
  }
  const rowsOf = async (label: string, name: string) =>
    (await graphOf(label))
      .find((node) => node.id === name)!
      .rows.map((row) =>
        [
          row.heading && [row.heading.join, row.heading.label].filter(Boolean).join(' '),
          row.blocks ? undefined : row.label,
          row.value,
          row.slot && '+'
        ]
          .filter(Boolean)
          .join(' | ')
      )

  it('heads each option and subject, and reads each condition as the rule it states', async () => {
    expect(
      await rowsOf('Cleric', 'startingEquipment.sets[0].groups[0].options[1].eligibility')
    ).toEqual([
      'Option 1 · Character',
      'Equipment Proficiency | Warhammer, Full',
      'Condition | +',
      'Subject | +',
      'or Option 2 · Character',
      'Equipment Property Proficiency | Weapon, Martial',
      'Condition | +',
      'Subject | +',
      'Option | +'
    ])
    // One option is not numbered, and a condition that must not match says so.
    expect(
      await rowsOf(
        'Barbarian',
        'features[0].effects[0].paths[0].results[0].outcomes[0].grants.modifiers[0].restrictions'
      )
    ).toEqual([
      'Character',
      'Class Level | Barbarian level 1 to 8',
      'Equipment Equipped | not Armor, Heavy',
      'Condition | +',
      'and Equipment',
      'Attack Ability | Strength',
      'Condition | +',
      'Subject | +',
      'Option | +'
    ])
  })

  it('says on the row leading to a restriction what it asks for, option by option', async () => {
    const said = async (label: string, name: string) =>
      (await graphOf(label)).flatMap((node) => node.rows).find((row) => row.id === name)?.value

    expect(
      await said(
        'Barbarian',
        'features[0].effects[0].paths[0].results[0].outcomes[0].grants.modifiers[0].restrictions'
      )
    ).toBe(
      'Barbarian level 1 to 8 and Equipment Equipped: not Armor, Heavy and Attack Ability: Strength'
    )
    expect(await said('Cleric', 'startingEquipment.sets[0].groups[0].options[1].eligibility')).toBe(
      'Equipment Proficiency: Warhammer, Full or Equipment Property Proficiency: Weapon, Martial'
    )
  })

  it('reads a condition by its own line, as a range, and never hides a value behind one', async () => {
    const restrictions =
      'features[0].effects[0].paths[0].results[0].outcomes[0].grants.modifiers[0].restrictions'
    const condition = `${restrictions}.groups[0].contexts[0].conditions[0]`
    // The Barbarian's level condition, changed; a field is left out by `undefined`.
    const read = async (change: Values) => {
      const graph = await graphOf('Barbarian', (values) => {
        const stored = getAuthoringFieldValue(values, condition) as Values
        Object.assign(stored, change)
        for (const [key, value] of Object.entries(change))
          if (value === undefined) delete stored[key]
      })
      const row = graph
        .find((node) => node.id === restrictions)!
        .rows.find((candidate) => candidate.id === condition)!
      const line = graph.flatMap((node) => node.rows).find((held) => held.id === restrictions)!
      return [[row.label, row.value].join(' | '), line.value!.split(' and ')[0]]
    }

    expect(await read({})).toEqual([
      'Class Level | Barbarian level 1 to 8',
      'Barbarian level 1 to 8'
    ])
    expect(await read({ min: 5, max: undefined })).toEqual([
      'Class Level | Barbarian level 5 or higher',
      'Barbarian level 5 or higher'
    ])
    expect(await read({ min: undefined, max: 4 })).toEqual([
      'Class Level | Barbarian level 4 or lower',
      'Barbarian level 4 or lower'
    ])
    expect(await read({ min: 3, max: 3 })).toEqual([
      'Class Level | Barbarian level 3',
      'Barbarian level 3'
    ])
    // With neither bound no line fits, and the condition reads as before.
    expect(await read({ min: undefined, max: undefined })).toEqual([
      'Class Level | Barbarian',
      'Class Level: Barbarian'
    ])
    // A condition that must not match keeps its "not", with and without its heading.
    expect(await read({ constraint: 'EXCLUDE' })).toEqual([
      'Class Level | not Barbarian level 1 to 8',
      'not Barbarian level 1 to 8'
    ])

    // A line that starts with the condition's title is read without it beside that title.
    const turnMovement = {
      predicateCode: 'TURN_MOVEMENT',
      classIds: undefined,
      min: undefined,
      max: undefined
    }
    expect(await read({ ...turnMovement, maxSpeedFraction: 0.5 })).toEqual([
      'Turn Movement | up to 0.5 of speed',
      'Turn Movement up to 0.5 of speed'
    ])
    // No line names both of these, so none is used and neither value is hidden.
    expect(await read({ ...turnMovement, maxSpeedFraction: 0.5, maxFeet: 10 })).toEqual([
      'Turn Movement | Max feet moved: 10, Max fraction of speed: 0.5',
      'Turn Movement: Max feet moved: 10, Max fraction of speed: 0.5'
    ])
  }, 60_000)

  it('reads stored cantrip and distance conditions by their own lines', async () => {
    const said = async (label: string) =>
      (await graphOf(label))
        .flatMap((node) => node.rows)
        .map((row) => `${row.label} | ${row.value}`)

    const evocation = await said('School of Evocation')
    expect(evocation).toContain('Restrictions | Spell Level 0')
    expect(evocation).toContain('Spell Level | 0')
    const rogue = await said('Rogue')
    expect(rogue).toContain(
      'Restrictions | Attack Roll Mode: Advantage or Enemy Near Target within 5 ft and Attack Roll Mode: Disadvantage'
    )
    expect(rogue).toContain('Enemy Near Target | within 5 ft')
  })

  it('asks for a condition type only where there is more than one to choose', async () => {
    const asked = async (label: string, condition: string) =>
      (await graphOf(label))
        .find((node) => node.id === condition)!
        .blocks.flatMap((block) => block.fields.map((field) => field.node.label))

    // Nothing is related to a creature, so its conditions have the one type they can have.
    const creature = await asked(
      'Hunter',
      'features[0].options[0].effects[0].paths[0].restrictions.groups[0].contexts[0].conditions[0]'
    )
    expect(creature).not.toContain('Condition Type')
    expect(creature).toContain('Constraint')
    // A character can also be asked for something related to it.
    expect(
      await asked(
        'Barbarian',
        'features[0].effects[0].paths[0].results[0].outcomes[0].grants.modifiers[0].restrictions.groups[0].contexts[0].conditions[0]'
      )
    ).toContain('Condition Type')
  })

  it('says what publication refused on the box that holds it', async () => {
    const graph = await graphOf('Barbarian')
    const restrictions =
      'features[0].effects[0].paths[0].results[0].outcomes[0].grants.modifiers[0].restrictions'
    const subject = `${restrictions}.groups[0].contexts[0]`

    // A condition has a box of its own; a subject is a heading on the restriction's box.
    expect(locateRefusedBox(graph, `${subject}.conditions[1]`)?.id).toBe(`${subject}.conditions[1]`)
    expect(locateRefusedBox(graph, subject)?.id).toBe(restrictions)
    // A refused field says so itself.
    expect(locateRefusedBox(graph, `${subject}.subject`)).toBeUndefined()
  })

  it('opens every stored restriction as headed options on one box, changing nothing', async () => {
    let walked = 0
    for (const [collection, mapId] of Object.entries(MAP_IDS)) {
      const records = srdBaselineContent.subjects[collection as keyof typeof MAP_IDS]
      for (const record of records) {
        const restrictions = storedRestrictions(record)
        if (!restrictions.length) continue
        const values = structuredClone(record) as unknown as Values
        const model = await resolveFixtureNodeRuntime({ mapId, values })
        const graph = buildAuthoringCanvasGraph({
          model,
          values,
          rootKindLabel: mapId,
          openAll: true
        })
        const ids = new Set(graph.map((node) => node.id))
        const rows = graph.flatMap((node) => node.rows)

        // Opening is all a save writes back, so the stored value is what would be saved.
        expect(values, record.label).toEqual(record)
        for (const { name, groups } of restrictions) {
          // A restriction inside a condition of another is edited on that condition's box.
          if (!ids.has(name)) continue
          walked += 1
          groups.forEach((group, groupIndex) => {
            const option = `${name}.groups[${groupIndex}]`
            expect(ids.has(option), `${record.label} ${option}`).toBe(false)
            ;(group.contexts as Values[]).forEach((context, contextIndex) => {
              const id = `${option}.contexts[${contextIndex}]`
              expect(ids.has(id), `${record.label} ${id}`).toBe(false)
              const heading = rows.find((row) => row.id === id)?.heading
              expect(heading, `${record.label} ${id}`).toBeDefined()
              expect(heading!.join, `${record.label} ${id}`).toBe(
                contextIndex > 0 ? 'and' : groupIndex > 0 ? 'or' : undefined
              )
              ;((context.conditions ?? []) as unknown[]).forEach((_, conditionIndex) => {
                const condition = `${id}.conditions[${conditionIndex}]`
                expect(ids.has(condition), `${record.label} ${condition}`).toBe(true)
              })
            })
          })
        }
      }
    }
    expect(walked).toBeGreaterThan(800)
  }, 480_000)
})

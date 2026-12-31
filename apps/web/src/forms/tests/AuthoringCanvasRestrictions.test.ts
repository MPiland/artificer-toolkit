import { describe, expect, it } from 'vitest'
import { srdBaselineContent } from '@artificer-toolkit/source-data/srd/index.js'
import { resolveFixtureNodeRuntime } from '#test/nodeRuntimeResolver'
import { buildAuthoringCanvasGraph } from '../canvas/authoringCanvasGraph'
import { locateRefusedBox } from '../canvas/authoringCanvasModel'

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
  const graphOf = async (label: string) => {
    const values = structuredClone(
      srdBaselineContent.subjects.classes.find((record) => record.label === label)
    ) as unknown as Values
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
      'Class Level | Max amount: 8, Barbarian, Min amount: 1',
      'Equipment Equipped | not Armor, Heavy',
      'Condition | +',
      'and Equipment',
      'Attack Ability | Strength',
      'Condition | +',
      'Subject | +',
      'Option | +'
    ])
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

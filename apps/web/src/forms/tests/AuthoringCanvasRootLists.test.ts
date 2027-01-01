import { describe, expect, it } from 'vitest'
import { vampire } from '@artificer-toolkit/source-data/srd/creatures/vampire.js'
import { srdSystemRecord } from '@artificer-toolkit/source-data/srd/vocabulary.js'
import { authoredFormFactories } from '#forms/factories/authoredFormFactories'
import { resolveFixtureNodeRuntime } from '#test/nodeRuntimeResolver'
import { buildAuthoringCanvasGraph } from '../canvas/authoringCanvasGraph'

type MapId = keyof typeof authoredFormFactories

describe('the lists on a root', () => {
  it.each(Object.keys(authoredFormFactories) as MapId[])(
    'gives every list of entries with fields of their own on a %s one counted row and a list box',
    async (mapId) => {
      const blank = authoredFormFactories[mapId].createEmptyValues({
        systemId: srdSystemRecord.id
      }) as unknown as Record<string, unknown>
      const lists = (await resolveFixtureNodeRuntime({ mapId, values: blank })).steps
        .flatMap((step) => step.sections.flatMap((section) => section.nodes))
        .flatMap((node) => (node.kind === 'GROUP' && node.groupKind === 'ARRAY' ? [node] : []))
        // What happens is drawn as parts of the tree, never as a list.
        .filter((list) => !list.authoring.part && list.path.length === 1)
      const values = {
        ...blank,
        ...Object.fromEntries(lists.map((list) => [list.path[0], [{ id: 'a' }, { id: 'b' }]]))
      }
      const model = await resolveFixtureNodeRuntime({ mapId, values })
      // A row counts its own fields from its map alone, so a list that is hidden here still counts.
      const fieldCounts = await Promise.all(
        lists.map(async (list) => {
          const rows = await resolveFixtureNodeRuntime({ mapId: list.childMapId, values: {} })
          return rows.steps
            .flatMap((step) => step.sections.flatMap((section) => section.nodes))
            .filter((field) => field.authoring.exposure === 'author').length
        })
      )
      const withFields = lists.filter((_, index) => fieldCounts[index]! > 1)
      const graph = buildAuthoringCanvasGraph({ model, values, rootKindLabel: mapId })
      const root = graph.find((node) => node.id === 'root')

      expect(
        withFields.filter((list) => !list.authoring.ownNode).map((list) => list.label)
      ).toEqual([])
      for (const list of withFields.filter((candidate) => candidate.visible)) {
        const name = String(list.path[0])
        expect(
          root?.rows.filter((row) =>
            row.fieldNames?.some((field) => field === name || field.startsWith(`${name}[`))
          ),
          list.label
        ).toMatchObject([{ id: name, label: list.label, value: '2' }])
        expect(
          graph.find((node) => node.id === name),
          list.label
        ).toMatchObject({
          isList: true,
          parentId: 'root'
        })
      }
    },
    120_000
  )

  it('says on each row of a list what the entry is', async () => {
    const values = structuredClone(vampire) as unknown as Record<string, unknown>
    const model = await resolveFixtureNodeRuntime({ mapId: 'creature', values })
    const graph = buildAuthoringCanvasGraph({ model, values, rootKindLabel: 'Creature' })

    // Each row is named by its choice and says the rest beside the name; the last row adds an entry.
    expect(
      graph.find((node) => node.id === 'proficiencies')?.rows.map((row) => [row.label, row.value])
    ).toEqual([
      ['Dexterity & Wisdom & Charisma saves', undefined],
      ['Skill proficiency', 'Perception, Stealth'],
      ['Proficiency', undefined]
    ])
    const opened = buildAuthoringCanvasGraph({
      model,
      values,
      rootKindLabel: 'Creature',
      openAll: true
    })
    // Its box says both, so that it is told from another of its kind.
    expect(opened.find((node) => node.id === 'proficiencies[1]')?.title).toBe(
      'Skill proficiency: Perception, Stealth'
    )
  })
})

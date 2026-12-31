import { describe, expect, it } from 'vitest'
import { adultBlackDragon } from '@artificer-toolkit/source-data/srd/creatures/adult-black-dragon.js'
import { resolveFixtureNodeRuntime } from '#test/nodeRuntimeResolver'
import { getResolvedAuthoringScope } from '../authoring-schema/resolvedAuthoringScope'
import { buildAuthoringCanvasGraph } from '../canvas/authoringCanvasGraph'
import { getScopeNodes } from '../canvas/authoringCanvasModel'
import { summarizeAuthoringValue } from '../canvas/summarizeAuthoringValue'
import { getAuthoringFieldValue } from '../utils/pathUtils'

describe('Authoring canvas summaries', () => {
  const dragon = async () => {
    const values = structuredClone(adultBlackDragon) as unknown as Record<string, unknown>
    const model = await resolveFixtureNodeRuntime({ mapId: 'creature', values })
    return { model, values }
  }

  /** How the field `key` of the record at `at` reads back. */
  const read = async (mapId: string, at: string, key: string) => {
    const { model, values } = await dragon()
    const scope = getResolvedAuthoringScope(model, mapId, at || undefined)
    const node = getScopeNodes(scope).find((candidate) => candidate.path.join('.') === key)!
    const fieldName = at ? `${at}.${key}` : key
    return summarizeAuthoringValue(
      node,
      getAuthoringFieldValue(values, fieldName),
      fieldName,
      model
    )
  }

  it('reads keyed values by their short names', async () => {
    expect(await read('creature', '', 'abilityScores')).toBe(
      'STR 23, DEX 14, CON 21, INT 14, WIS 13, CHA 17'
    )
  })

  it('reads a group by the line its map writes, counting in its unit', async () => {
    const acidBreath = adultBlackDragon.features.findIndex((feature) =>
      feature.label.startsWith('Acid Breath')
    )
    const legendary = adultBlackDragon.features.findIndex((feature) =>
      feature.label.startsWith('Legendary Resistance')
    )
    expect(await read('creatureFeature', `features[${acidBreath}]`, 'charges')).toBe('1 use')
    expect(await read('creatureFeature', `features[${legendary}]`, 'charges')).toBe(
      '3 uses, Long Rest reset'
    )
  })

  it('names a row by the line its map writes, with a unit short after its amount', async () => {
    const { model, values } = await dragon()
    const graph = buildAuthoringCanvasGraph({
      model,
      values,
      rootKindLabel: 'Creature',
      openAll: true
    })
    const senses = graph.find((node) => node.id === 'senses')!
    expect(senses.rows.map((row) => row.label)).toEqual([
      'Blindsight 60 ft',
      'Darkvision 120 ft',
      'Sense'
    ])
    const speeds = graph.find((node) => node.id === 'speeds')!
    expect(speeds.rows.map((row) => row.label)).toEqual([
      'Walking Speed 40 ft',
      'Flying Speed 80 ft',
      'Swimming Speed 40 ft',
      'Speed'
    ])
  })

  it('never says beside a row what its title already says', async () => {
    const { model, values } = await dragon()
    const graph = buildAuthoringCanvasGraph({
      model,
      values,
      rootKindLabel: 'Creature',
      openAll: true
    })
    const proficiencies = graph.find((node) => node.id === 'proficiencies')!
    expect(proficiencies.rows.map((row) => [row.label, row.value])).toEqual([
      ['Skill proficiency', 'Perception'],
      ['Dexterity & Constitution & Wisdom & Charisma saves', undefined],
      ['Skill proficiency', 'Stealth'],
      ['Language proficiency', 'Common, Draconic'],
      ['Proficiency', undefined]
    ])
  })
})

import { describe, expect, it } from 'vitest'
import { adultBlackDragon } from '@artificer-toolkit/source-data/srd/creatures/adult-black-dragon.js'
import { resolveFixtureNodeRuntime } from '#test/nodeRuntimeResolver'
import { getResolvedAuthoringScope } from '../authoring-schema/resolvedAuthoringScope'
import { buildAuthoringCanvasGraph } from '../canvas/authoringCanvasGraph'
import { getScopeNodes } from '../canvas/authoringCanvasModel'
import { summarizeAuthoringValue } from '../canvas/summarizeAuthoringValue'
import { getAuthoringFieldValue } from '../utils/pathUtils'

describe('Authoring canvas summaries', () => {
  const dragon = async (change?: (creature: typeof adultBlackDragon) => void) => {
    const creature = structuredClone(adultBlackDragon)
    change?.(creature)
    const values = creature as unknown as Record<string, unknown>
    const model = await resolveFixtureNodeRuntime({ mapId: 'creature', values })
    return { model, values }
  }

  /** How the field `key` of the record at `at` reads back. */
  const read = async (
    mapId: string,
    at: string,
    key: string,
    change?: (creature: typeof adultBlackDragon) => void
  ) => {
    const { model, values } = await dragon(change)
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
    expect(await read('creatureFeature', `features[${acidBreath}]`, 'charges')).toBe(
      '1 use, Recharge roll reset (5 or higher)'
    )
    expect(await read('creatureFeature', `features[${legendary}]`, 'charges')).toBe(
      '3 uses, Long Rest reset'
    )
  })

  it('reads adding a number below zero as taking it away', async () => {
    expect(await read('creature', '', 'hitDice')).toBe('17d12 + 85')
    expect(
      await read('creature', '', 'hitDice', (creature) => {
        creature.hitDice = { count: 1, die: 4, modifier: -1 }
      })
    ).toBe('1d4 - 1')
  })

  it("passes over a group's line that would leave a set value unsaid", async () => {
    const legendary = adultBlackDragon.features.findIndex((feature) =>
      feature.label.startsWith('Legendary Resistance')
    )
    const charges = `features[${legendary}]`
    expect(
      await read('creatureFeature', charges, 'charges', (creature) => {
        Object.assign(creature.features[legendary]!.charges!, {
          bonuses: [{ id: crypto.randomUUID(), order: 1, bonusKind: 'PROFICIENCY_BONUS' }]
        })
      })
    ).toBe('3 uses + 1 bonus, Long Rest reset')
    // Amounts by level are not in the line, so the line is passed over.
    expect(
      await read('creatureFeature', charges, 'charges', (creature) => {
        Object.assign(creature.features[legendary]!.charges!, {
          scalingKind: 'PER_LEVEL',
          levels: [{ id: crypto.randomUUID(), level: 5, amount: 4 }]
        })
      })
    ).toBe('Reset kind: Long Rest, Limit kind: Fixed amount, Scaling: Scales by Level, 1 level')

    const ranged = adultBlackDragon.features.findIndex((feature) =>
      feature.effects?.some((effect) => effect.invocation && 'range' in effect.invocation)
    )
    const effect = adultBlackDragon.features[ranged]!.effects!.findIndex(
      (candidate) => candidate.invocation && 'range' in candidate.invocation
    )
    const invocation = `features[${ranged}].effects[${effect}].invocation`
    const withRange = (more: object) => (creature: typeof adultBlackDragon) => {
      const held = creature.features[ranged]!.effects![effect]!.invocation
      if (held && 'range' in held) Object.assign(held.range!, more)
    }
    expect(await read('invocation', invocation, 'range')).toBe('10 ft')
    expect(await read('invocation', invocation, 'range', withRange({ longAmount: 30 }))).toBe(
      '10/30 ft'
    )
    expect(
      await read('invocation', invocation, 'range', withRange({ longAmount: 30, closeAmount: 5 }))
    ).toBe('10/30 ft, close 5 ft')
    // Scaling is set and not in the line, so the line is passed over.
    expect(
      await read(
        'invocation',
        invocation,
        'range',
        withRange({ scaling: { scalingKind: 'BREAKPOINTS' } })
      )
    ).toBe('Range kind: Distance, Amount: 10, Unit: ft, Breakpoints')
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

import { describe, expect, it } from 'vitest'
import { adultBlackDragon } from '@artificer-toolkit/source-data/srd/creatures/adult-black-dragon.js'
import { drow } from '@artificer-toolkit/source-data/srd/creatures/drow.js'
import { medusa } from '@artificer-toolkit/source-data/srd/creatures/medusa.js'
import { vampire } from '@artificer-toolkit/source-data/srd/creatures/vampire.js'
import { bless } from '@artificer-toolkit/source-data/srd/spells/bless.js'
import { counterspell } from '@artificer-toolkit/source-data/srd/spells/counterspell.js'
import { resolveFixtureNodeRuntime } from '#test/nodeRuntimeResolver'
import { getResolvedAuthoringScope } from '../authoring-schema/resolvedAuthoringScope'
import { buildAuthoringCanvasGraph } from '../canvas/authoringCanvasGraph'
import { getScopeNodes } from '../canvas/authoringCanvasModel'
import { summarizeAuthoringValue } from '../canvas/summarizeAuthoringValue'
import { getAuthoringFieldValue, setAuthoringFieldValue } from '../utils/pathUtils'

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

  it('reads hit dice as they are written', async () => {
    expect(await read('creature', '', 'hitDice')).toBe('17d12 + 85')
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

  /** The rows and title of each box of an SRD creature, everything open. */
  const boxes = async (creature: object) => {
    const values = structuredClone(creature) as Record<string, unknown>
    const model = await resolveFixtureNodeRuntime({ mapId: 'creature', values })
    return buildAuthoringCanvasGraph({ model, values, rootKindLabel: 'Creature', openAll: true })
  }

  it('says beside a modifier what it affects, leaving out what its kind already says', async () => {
    const graph = await boxes(vampire)
    const grantsOf = (label: string) => {
      const index = vampire.features!.findIndex((feature) => feature.label === label)
      return graph
        .find((node) => node.id === `features[${index}].grants`)!
        .rows.filter((row) => row.id.includes('.modifiers['))
        .map((row) => [row.label, row.value])
    }
    expect(grantsOf('Defenses')).toEqual([
      ['Damage Resistance', 'Necrotic'],
      ['Damage Resistance', 'Bludgeoning, Piercing, Slashing, Attack Trait: not Magical']
    ])
    // Its box is titled by both, so that two boxes of one kind are told apart.
    const boxTitlesOf = (label: string) => {
      const index = vampire.features!.findIndex((feature) => feature.label === label)
      return graph
        .filter((node) => node.id.startsWith(`features[${index}].grants.modifiers[`))
        .filter((node) => /\.modifiers\[\d+\]$/.test(node.id))
        .map((node) => node.title)
    }
    expect(boxTitlesOf('Defenses')).toEqual([
      'Damage Resistance: Necrotic',
      'Damage Resistance: Bludgeoning, Piercing, Slashing, Attack Trait: not Magical'
    ])
    // A title that already holds all its row says is not said twice.
    expect(boxTitlesOf('Legendary Resistance (3/Day)')).toEqual([
      'Turn a failed save into a success Enable'
    ])
    expect(graph.filter((node) => node.title.split(': ')[0] === node.title.split(': ')[1])).toEqual(
      []
    )
    // The value a roll influence is called by is not said twice.
    expect(grantsOf('Sunlight Hypersensitivity').slice(0, 2)).toEqual([
      ['Attack Rolls Disadvantage', 'Melee, Holder in Bright Light'],
      ['Attack Rolls Disadvantage', 'Ranged, Holder in Bright Light']
    ])
    expect(grantsOf('Legendary Resistance (3/Day)')).toEqual([
      ['Turn a failed save into a success Enable', undefined]
    ])
  })

  it.each([
    ['a follow-up save', drow, /\.onFailure$/],
    ['a path', medusa, /\.paths\[0\]$/]
  ])(
    'calls each failed-by row of %s by its margin, on its row and its box',
    async (_, creature, holder) => {
      const graph = await boxes(creature)
      const box = graph.find(
        (node) => holder.test(node.id) && node.rows.some((row) => row.label.startsWith('Failed by'))
      )!
      const rows = box.rows.filter((row) => row.id.startsWith(`${box.id}.results[`))
      expect(rows.map((row) => row.label)).toEqual(['Failed by 1 or more', 'Failed by 5 or more'])
      expect(rows.map((row) => graph.find((node) => node.id === row.id)?.title)).toEqual([
        'Failed by 1 or more',
        'Failed by 5 or more'
      ])
      // The way to one more row stays under them.
      expect(box.rows.find((row) => row.id === `${box.id}.results`)).toMatchObject({
        label: 'Failed Save Result',
        slot: { fieldName: `${box.id}.results` }
      })
    }
  )

  it('calls each condition under a failed-by row by the condition chosen for it', async () => {
    const graph = await boxes(drow)
    const conditions = graph.filter(
      (node) => /\.onFailure\.results\[\d+\]\./.test(node.id) && /\.outcomes\[\d+\]$/.test(node.id)
    )
    expect(conditions.map((node) => node.title)).toEqual(['Poisoned', 'Poisoned', 'Unconscious'])
  })

  it('calls a list by its own name, and only the add row under its entries by one of them', async () => {
    const graph = await boxes(vampire)
    const defenses = vampire.features!.findIndex((feature) => feature.label === 'Defenses')
    const labels = (id: string) =>
      graph.find((node) => node.id === id)!.rows.map((row) => row.label)
    expect(labels(`features[${defenses}]`)).toEqual([
      'Grants',
      'Extra Text',
      'Rolls',
      'Attack Slots',
      'Effects',
      'Choices',
      'Options'
    ])
    expect(labels(`features[${defenses}].grants`)).toEqual([
      'Damage Resistance',
      'Damage Resistance',
      'Modifier Grant',
      'Spell Grants'
    ])
    const tiers = (await boxes(drow)).filter((node) => node.title.startsWith('Failed by'))
    expect(tiers.map((node) => node.rows.map((row) => row.label))).toEqual([
      ['Outcomes'],
      ['Outcomes']
    ])
  })
  it('tells two effects of one kind apart by what their results do', async () => {
    const values = {
      ...structuredClone(counterspell),
      effects: structuredClone([...(counterspell.effects ?? []), ...(bless.effects ?? [])])
    } as unknown as Record<string, unknown>
    const model = await resolveFixtureNodeRuntime({ mapId: 'spell', values })
    const graph = buildAuthoringCanvasGraph({ model, values, rootKindLabel: 'Spell' })
    const effects = graph[0]!.rows.filter((row) => /^effects\[\d+\]$/.test(row.id))
    expect(effects.map((row) => [row.label, row.value])).toEqual([
      ['Activated', 'Cancel Triggering Event'],
      ['Activated', 'Benefit or Penalty']
    ])
  })

  it('keeps a failed-by row with no margin yet under the name of its list', async () => {
    const creature = structuredClone(medusa) as unknown as Record<string, unknown>
    const path = 'features[0].effects[0].paths[0]'
    const values = setAuthoringFieldValue(creature, `${path}.results[1].failedBy`, undefined)
    const model = await resolveFixtureNodeRuntime({ mapId: 'creature', values })
    const graph = buildAuthoringCanvasGraph({
      model,
      values,
      rootKindLabel: 'Creature',
      openAll: true
    })
    expect(graph.find((node) => node.id === `${path}.results[1]`)?.title).toBe(
      'Failed Save Result 2'
    )
  })
})

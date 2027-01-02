import { describe, expect, it } from 'vitest'

import { dnd5eCoreCodeAdapter } from '@artificer-toolkit/rules-runtime/systems/dnd5e/coreCodes'
import type { SpellAuthored } from '@artificer-toolkit/shared/subjects/authored'
import { getValueAtPath } from '@artificer-toolkit/shared/utils'
import { hellishRebuke } from '@artificer-toolkit/source-data/srd/spells/hellish-rebuke.js'
import { srdSystemRecord } from '@artificer-toolkit/source-data/srd/vocabulary.js'

import { normalizeNodeRuntimeValues } from './nodeRuntimeService.js'
import { createSrdNodeRuntimeReader } from '../tests/srdSourceReader.js'

/**
 * RULES-8: Hellish Rebuke is authored from the core options an author has on a spell effect: a
 * `DAMAGED_BY_CREATURE` reaction trigger with its sight and distance options. The SRD record and
 * homebrew variants pass the spell node map exactly as authored, and options the trigger does not
 * own are cleared from it.
 */

const reader = createSrdNodeRuntimeReader(dnd5eCoreCodeAdapter.lists)

function normalize(spell: SpellAuthored) {
  return normalizeNodeRuntimeValues(reader, {
    mapId: 'spell',
    systemId: srdSystemRecord.id,
    values: structuredClone(spell) as unknown as Record<string, unknown>
  })
}

/** The SRD spell with its one effect's reaction trigger replaced. */
function withTrigger(reactionTrigger: Record<string, unknown>): SpellAuthored {
  const [effect] = hellishRebuke.effects ?? []
  if (!effect) throw new Error('Hellish Rebuke has no authored effect.')
  return {
    ...hellishRebuke,
    effects: [{ ...effect, invocation: { ...effect.invocation, reactionTrigger } }]
  } as SpellAuthored
}

async function expectKeptAsAuthored(spell: SpellAuthored) {
  const result = await normalize(spell)
  expect(result.clearedPaths).toEqual([])
  expect(getValueAtPath(result.values, ['effects'])).toEqual(spell.effects)
}

describe('Hellish Rebuke from core options', () => {
  it('authors a reaction to damage from a creature seen within 60 feet, with no closed rule', () => {
    expect(hellishRebuke.effects?.[0]?.invocation).toMatchObject({
      reactionTrigger: {
        kind: 'DAMAGED_BY_CREATURE',
        requiresSight: true,
        damagerWithin: { amount: 60, unit: 'FEET' }
      }
    })
    expect(JSON.stringify(hellishRebuke)).not.toContain('HELLISH_REBUKE')
  })

  it('keeps the SRD spell exactly as authored', async () => {
    await expectKeptAsAuthored(hellishRebuke)
  })

  it.each([
    [
      'a shorter distance and no sight',
      { requiresSight: false, damagerWithin: { amount: 30, unit: 'FEET' } }
    ],
    ['any distance', { requiresSight: true }],
    ['no option at all', {}]
  ])('keeps a homebrew variant, %s, the same way', async (_name, options) => {
    await expectKeptAsAuthored(withTrigger({ kind: 'DAMAGED_BY_CREATURE', ...options }))
  })

  it('clears the distance from a trigger that does not own it', async () => {
    const result = await normalize(
      withTrigger({
        kind: 'ATTACKED_SELF',
        requiresSight: true,
        damagerWithin: { amount: 60, unit: 'FEET' }
      })
    )
    expect(getValueAtPath(result.values, ['effects', 0, 'invocation', 'reactionTrigger'])).toEqual({
      kind: 'ATTACKED_SELF',
      requiresSight: true
    })
  })
})

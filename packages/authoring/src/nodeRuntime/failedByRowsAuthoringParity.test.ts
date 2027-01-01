import { describe, expect, it } from 'vitest'

import type { EquipmentAuthored } from '@artificer-toolkit/shared/subjects/authored'
import type { EffectPathAuthored } from '@artificer-toolkit/shared/authored'
import { resolvePathResults, spellEffectsAsCast } from '@artificer-toolkit/shared/compilers'
import { getValueAtPath } from '@artificer-toolkit/shared/utils'
import { srdCreatureRecords } from '@artificer-toolkit/source-data/srd/creatures/index.js'
import { caltropsBagOf20 } from '@artificer-toolkit/source-data/srd/equipment/caltrops-bag-of-20.js'
import { holdPerson } from '@artificer-toolkit/source-data/srd/spells/hold-person.js'
import { srdSystemRecord } from '@artificer-toolkit/source-data/srd/vocabulary.js'
import { dnd5eCoreCodeAdapter } from '@artificer-toolkit/rules-runtime/systems/dnd5e/coreCodes'

import { normalizeNodeRuntimeValues, resolveNodeRuntime } from './nodeRuntimeService.js'
import { createSrdNodeRuntimeReader } from '../tests/srdSourceReader.js'

/**
 * RULES-9.5: what happens when a save fails by N or more is a core option of any saving throw's
 * failed result, which the effect node map keeps exactly as authored for a creature, a spell and an
 * item alike (ADR 0038).
 */

const reader = createSrdNodeRuntimeReader(dnd5eCoreCodeAdapter.lists)

function normalize(mapId: 'equipment' | 'creature' | 'spell', values: unknown) {
  return normalizeNodeRuntimeValues(reader, {
    mapId,
    systemId: srdSystemRecord.id,
    values: structuredClone(values) as Record<string, unknown>
  })
}

const SAVES = (
  [
    ['Mummy', 'Dreadful Glare'],
    ['Mummy Lord', 'Dreadful Glare'],
    ['Ghost', 'Horrifying Visage'],
    ['Medusa', 'Petrifying Gaze']
  ] as const
).map(([creature, feature]) => {
  const record = srdCreatureRecords.find(({ label }) => label === creature)
  const index = record?.features.findIndex(({ label }) => label === feature) ?? -1
  const failure = record?.features[index]?.effects?.[0]?.paths.find(
    ({ pathCode }) => pathCode === 'ON_SAVE_FAIL'
  )
  if (!record || !failure) throw new Error(`${creature} has no ${feature}.`)
  return { creature, feature, record, index, failure }
})

/** Hold Person's effects with their failed save replaced. */
function holdEffects(failure: unknown) {
  return spellEffectsAsCast(holdPerson).map((effect) => ({
    ...effect,
    paths: effect.paths.map((path) =>
      path.pathCode === 'ON_SAVE_FAIL'
        ? { ...structuredClone(failure as EffectPathAuthored), order: path.order }
        : path
    )
  }))
}

describe('a failed save’s rows through the node map (RULES-9.5, ADR 0038)', () => {
  it.each(SAVES)(
    'keeps the $creature’s $feature, failed by 1 and by 5, as authored',
    async ({ record, index, failure }) => {
      expect(
        failure.selectionKind === 'FAILED_BY_TIERS' && failure.results.map((row) => row.failedBy)
      ).toEqual([1, 5])
      const result = await normalize('creature', record)
      expect(result.clearedPaths).toEqual([])
      expect(getValueAtPath(result.values, ['features', index, 'effects'])).toEqual(
        record.features[index]?.effects
      )
    }
  )

  it.each(SAVES)(
    'lets an author give a homebrew spell and item the $creature’s rows',
    async ({ failure }) => {
      const spell = { ...structuredClone(holdPerson), effects: holdEffects(failure) }
      const cast = await normalize('spell', spell)
      expect(cast.clearedPaths).toEqual([])
      expect(getValueAtPath(cast.values, ['effects', 0, 'paths'])).toEqual(spell.effects[0]?.paths)

      const item = {
        ...structuredClone(caltropsBagOf20),
        effects: holdEffects(failure)
      } as EquipmentAuthored
      const used = await normalize('equipment', item)
      expect(used.clearedPaths).toEqual([])
      expect(getValueAtPath(used.values, ['effects'])).toEqual(item.effects)
    }
  )

  it('offers rows only on a failed save: another path clears the choice', async () => {
    const [{ failure }] = SAVES as [(typeof SAVES)[number]]
    const item = {
      ...structuredClone(caltropsBagOf20),
      effects: holdEffects({ ...failure, pathCode: 'ON_SAVE_SUCCESS' })
    }
    const result = await normalize('equipment', item)
    expect(result.clearedPaths.length).toBeGreaterThan(0)
  })
})

const FOLLOW_UPS = (
  [
    ['Drow', 'Hand Crossbow'],
    ['Pseudodragon', 'Sting'],
    ['Sprite', 'Shortbow'],
    ['Homunculus', 'Bite']
  ] as const
).map(([creature, feature]) => {
  const record = srdCreatureRecords.find(({ label }) => label === creature)
  const index = record?.features.findIndex(({ label }) => label === feature) ?? -1
  const save = record?.features[index]?.effects
    ?.flatMap(({ paths }) => paths)
    .flatMap(resolvePathResults)
    .flatMap(({ resultBlocks }) => resultBlocks)
    .flatMap(({ outcomes }) => outcomes)
    .find((outcome) => outcome.effectKind === 'FOLLOW_UP_SAVE')
  if (!record || save?.effectKind !== 'FOLLOW_UP_SAVE')
    throw new Error(`${creature} has no ${feature} save.`)
  return { creature, feature, record, index, save }
})

describe('a follow-up save’s rows through the node map (RULES-9, ADR 0038)', () => {
  const [drow] = FOLLOW_UPS as [(typeof FOLLOW_UPS)[number]]

  /** Hold Person with `save` called for by its failed save, as an author would add it. */
  const spellWith = (save: unknown) => ({
    ...structuredClone(holdPerson),
    effects: spellEffectsAsCast(holdPerson).map((effect) => ({
      ...effect,
      paths: effect.paths.map((path) =>
        path.pathCode === 'ON_SAVE_FAIL' && path.selectionKind === 'FIXED'
          ? {
              ...path,
              results: [
                { id: path.results[0].id, order: 1, resultKind: 'SINGLE', outcomes: [save] }
              ]
            }
          : path
      )
    }))
  })
  const SAVE_PATH = ['effects', 0, 'paths', 0, 'results', 0, 'outcomes', 0]

  it.each(FOLLOW_UPS)(
    'keeps the $creature’s $feature, failed by 1 and by 5, as authored',
    async ({ record, index, save }) => {
      expect(
        save.onFailure.kind === 'FAILED_BY_TIERS' &&
          save.onFailure.results.map(({ failedBy }) => failedBy)
      ).toEqual([1, 5])
      const result = await normalize('creature', record)
      expect(result.clearedPaths).toEqual([])
      expect(getValueAtPath(result.values, ['features', index, 'effects'])).toEqual(
        record.features[index]?.effects
      )
    }
  )

  it('lets an author give a homebrew spell the same save', async () => {
    const result = await normalize('spell', spellWith(drow.save))
    expect(result.clearedPaths).toEqual([])
    expect(getValueAtPath(result.values, SAVE_PATH)).toEqual(drow.save)
  })

  it.each([
    ['rolled at a turn’s end', { timing: 'TARGET_TURN_END' }],
    ['repeated on a failure', { attempts: { kind: 'ONCE', repeatOnFailure: true } }]
  ])('offers no rows on a save %s', async (_label, change) => {
    const { onFailure } = drow.save
    const result = await normalize('spell', spellWith({ ...drow.save, ...change }))
    expect(onFailure.kind).toBe('FAILED_BY_TIERS')
    expect(getValueAtPath(result.values, [...SAVE_PATH, 'onFailure', 'kind'])).not.toBe(
      'FAILED_BY_TIERS'
    )
  })

  it('shows End On only on a timed condition of an immediate save’s failure', async () => {
    const { onFailure } = drow.save
    if (onFailure.kind !== 'FAILED_BY_TIERS') throw new Error('Expected the Drow’s rows.')
    const { outcomes } = onFailure.results[1]!
    const asleep = outcomes[1] as { duration?: unknown; endTriggers?: unknown }
    const band = (condition: unknown) => ({
      kind: 'OUTCOMES',
      endCurrent: false,
      resultKind: 'SEQUENCE',
      outcomes: [outcomes[0], condition]
    })
    const endsOn = async (save: unknown) => {
      const result = await normalize('spell', spellWith(save))
      return getValueAtPath(result.values, [
        ...SAVE_PATH,
        'onFailure',
        'outcomes',
        1,
        'endTriggers'
      ])
    }
    const untimed = Object.fromEntries(Object.entries(asleep).filter(([key]) => key !== 'duration'))
    expect(await endsOn({ ...drow.save, onFailure: band(asleep) })).toEqual(asleep.endTriggers)
    expect(await endsOn({ ...drow.save, onFailure: band(untimed) })).toBeUndefined()
    expect(
      await endsOn({ ...drow.save, timing: 'TARGET_TURN_END', onFailure: band(asleep) })
    ).toBeUndefined()
  })

  it('offers End On in the failure’s outcomes and not in any other', async () => {
    const offered = async (mapId: 'outcome' | 'failedSaveOutcome') => {
      const resolved = await resolveNodeRuntime(reader, {
        mapId,
        systemId: srdSystemRecord.id,
        values: { effectKind: 'CONDITION', duration: { durationKind: 'MINUTE', amount: 1 } },
        ancestors: [{ kind: 'OUTCOMES' }, structuredClone(drow.save) as Record<string, unknown>]
      })
      return resolved.steps
        .flatMap(({ sections }) => sections.flatMap(({ nodes }) => nodes))
        .some((node) => node.label === 'End On')
    }
    expect(await offered('failedSaveOutcome')).toBe(true)
    expect(await offered('outcome')).toBe(false)
  })
})

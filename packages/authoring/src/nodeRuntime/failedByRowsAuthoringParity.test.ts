import { describe, expect, it } from 'vitest'

import type { EquipmentAuthored } from '@artificer-toolkit/shared/subjects/authored'
import type { EffectPathAuthored } from '@artificer-toolkit/shared/authored'
import { spellEffectsAsCast } from '@artificer-toolkit/shared/compilers'
import { getValueAtPath } from '@artificer-toolkit/shared/utils'
import { srdCreatureRecords } from '@artificer-toolkit/source-data/srd/creatures/index.js'
import { caltropsBagOf20 } from '@artificer-toolkit/source-data/srd/equipment/caltrops-bag-of-20.js'
import { holdPerson } from '@artificer-toolkit/source-data/srd/spells/hold-person.js'
import { srdSystemRecord } from '@artificer-toolkit/source-data/srd/vocabulary.js'
import { dnd5eCoreCodeAdapter } from '@artificer-toolkit/rules-runtime/systems/dnd5e/coreCodes'

import { normalizeNodeRuntimeValues } from './nodeRuntimeService.js'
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

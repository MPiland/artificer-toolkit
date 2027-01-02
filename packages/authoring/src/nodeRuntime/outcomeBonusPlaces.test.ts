import { describe, expect, it } from 'vitest'

import { outcomeBonusDtoSchemas } from '@artificer-toolkit/schema/shared/outcomeBonus'
import {
  OUTCOME_BONUS_KIND,
  OUTCOME_BONUS_PLACE_CODES,
  OUTCOME_BONUS_PLACES,
  outcomeBonusMapId,
  type OutcomeBonusKind
} from '@artificer-toolkit/shared/core'
import { dnd5eCoreCodeAdapter } from '@artificer-toolkit/rules-runtime/systems/dnd5e/coreCodes'
import { srdSystemRecord } from '@artificer-toolkit/source-data/srd/vocabulary.js'
import { normalizeNodeRuntimeValues, resolveNodeRuntime } from './nodeRuntimeService.js'
import { createSrdNodeRuntimeReader } from '../tests/srdSourceReader.js'

const reader = createSrdNodeRuntimeReader(dnd5eCoreCodeAdapter.lists)
const systemId = srdSystemRecord.id
const KINDS = Object.values(OUTCOME_BONUS_KIND)

const rowOf = (bonusKind: OutcomeBonusKind) => ({
  id: 'bonus',
  order: 1,
  bonusKind,
  ability: 'WISDOM',
  skillId: srdSystemRecord.skills[0]!.id,
  classId: 'class'
})

async function nodesOf(mapId: string, values: Record<string, unknown>) {
  const { steps } = await resolveNodeRuntime(reader, { mapId, systemId, values })
  return steps.flatMap(({ sections }) => sections.flatMap(({ nodes }) => nodes))
}

describe('the one bonus row (RULES-10.T2)', () => {
  it.each(OUTCOME_BONUS_PLACE_CODES)(
    'offers and accepts for %s exactly the kinds read there',
    async (place) => {
      const kind = (await nodesOf(outcomeBonusMapId(place), {})).find(
        ({ path }) => path.join('.') === 'bonusKind'
      )
      const offered = kind && 'options' in kind ? kind.options?.map(({ value }) => value) : []
      const accepted = KINDS.filter(
        (bonusKind) => outcomeBonusDtoSchemas[place].safeParse(rowOf(bonusKind)).success
      )
      expect(offered).toEqual(OUTCOME_BONUS_PLACES[place])
      expect(accepted.sort()).toEqual([...OUTCOME_BONUS_PLACES[place]].sort())
    }
  )

  it('offers save DC bonuses on a derived DC only', async () => {
    const shown = async (dcMethod: string) =>
      (await nodesOf('savingThrow', { dcMethod })).find(({ path }) => path[0] === 'bonuses')
        ?.visible
    expect(await shown('DERIVED_DC')).toBe(true)
    expect(await shown('FIXED_DC')).toBe(false)
    expect(await shown('SOURCE_SAVE_DC')).toBe(false)
  })

  it('keeps the bonuses of a damage and of a healing outcome, which share a field', async () => {
    for (const effectKind of ['DAMAGE', 'HEAL']) {
      const { values, clearedPaths } = await normalizeNodeRuntimeValues(reader, {
        mapId: 'outcome',
        systemId,
        values: {
          effectKind,
          bonuses: [{ id: 'bonus', bonusKind: 'PROFICIENCY_BONUS', order: 1 }]
        }
      })
      expect(values, effectKind).toMatchObject({ bonuses: [{ id: 'bonus' }] })
      expect(clearedPaths, effectKind).toEqual([])
    }
  })
})

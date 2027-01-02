import { describe, expect, it } from 'vitest'

import type { ChargeUseDto } from '@artificer-toolkit/schema/shared/charge'
import { outcomeBonusDtoSchemas } from '@artificer-toolkit/schema/shared/outcomeBonus'
import {
  CREATURE_BONUS_KINDS,
  OUTCOME_BONUS_KIND,
  OUTCOME_BONUS_PLACE_CODES,
  OUTCOME_BONUS_PLACES,
  outcomeBonusMapId,
  type OutcomeBonusKind,
  type OutcomeBonusPlace
} from '@artificer-toolkit/shared/core'
import type { OutcomeBonusAuthored } from '@artificer-toolkit/shared/authored'
import { dnd5eCoreCodeAdapter } from '@artificer-toolkit/rules-runtime/systems/dnd5e/coreCodes'
import { incomingGateSaveDc } from '@artificer-toolkit/rules-runtime/encounterIncomingAttackGate'
import { buildMovementTarget } from '@artificer-toolkit/rules-runtime/encounterMovementTargets'
import {
  resolveCreatureDamageExpression,
  resolveCreatureHealExpression
} from '@artificer-toolkit/rules-runtime/systems/dnd5e/creatureDamageExpression'
import { resolveFeatureUseMaximum } from '@artificer-toolkit/rules-runtime/systems/dnd5e/encounterActorPolicy'
import {
  srdCreatureActor,
  testUuid
} from '@artificer-toolkit/rules-runtime/testing/dnd5eSrdEncounter'
import { wolf } from '@artificer-toolkit/source-data/srd/creatures/wolf.js'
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

async function nodesOf(
  mapId: string,
  values: Record<string, unknown>,
  ancestors?: Record<string, unknown>[]
) {
  const { steps } = await resolveNodeRuntime(reader, { mapId, systemId, values, ancestors })
  return steps.flatMap(({ sections }) => sections.flatMap(({ nodes }) => nodes))
}

async function kindsOffered(place: OutcomeBonusPlace, ancestors?: Record<string, unknown>[]) {
  const kind = (await nodesOf(outcomeBonusMapId(place), {}, ancestors)).find(
    ({ path }) => path.join('.') === 'bonusKind'
  )
  return kind && 'options' in kind ? kind.options?.map(({ value }) => value) : []
}

/** A Wolf (WIS 12, challenge rating 1/4) that takes less damage from an attack by `bonuses`. */
function wolfTarget(bonuses: readonly object[]) {
  const actor = srdCreatureActor({
    id: testUuid(0xb01),
    creature: {
      ...wolf,
      features: [
        {
          id: testUuid(0xb02),
          label: 'Tough Hide',
          description: 'Takes less damage.',
          order: 1,
          grants: {
            modifiers: [
              {
                id: testUuid(0xb03),
                grantKind: 'MODIFIER_GRANT',
                valueDomainCode: 'INCOMING_DAMAGE',
                domain: {},
                modifierKind: 'ENABLE',
                scope: 'GLOBAL',
                selectionKind: 'GRANTED',
                order: 1,
                payload: {
                  incomingDamageKind: 'REDUCE',
                  bonuses: bonuses as OutcomeBonusAuthored<'DAMAGE_REDUCTION'>[]
                }
              }
            ]
          }
        }
      ]
    }
  })
  return buildMovementTarget({
    actor,
    activeEffects: [],
    gameSystemId: systemId,
    campaignId: testUuid(0xb04),
    characterFacts: null
  })
}

const wolfFacts = { statBlock: { abilityScores: wolf.abilityScores }, proficiencyBonus: 2 }

/** What each place's reader makes of a Creature's amount with `bonuses`. */
const CREATURE_READERS: Record<OutcomeBonusPlace, (bonuses: readonly object[]) => unknown> = {
  DAMAGE: (bonuses) =>
    resolveCreatureDamageExpression({
      outcome: { values: [{ dice: '1d6' }], bonuses },
      sourceDerivedFacts: wolfFacts,
      sourceHitPoints: null
    }),
  HEALING: (bonuses) =>
    resolveCreatureHealExpression(
      { scalingKind: 'NONE', values: [{ dice: '1d6' }], bonuses },
      wolfFacts
    ),
  DAMAGE_REDUCTION: (bonuses) => wolfTarget(bonuses).incomingDamage.reductions[0]?.flat,
  CHARGES: (bonuses) =>
    resolveFeatureUseMaximum(
      { limitKind: 'FIXED_AMOUNT', amount: 3, scalingKind: 'NONE', bonuses } as ChargeUseDto,
      { abilityScores: wolf.abilityScores, proficiencyBonus: 2 }
    ),
  SAVE_DC: (bonuses) =>
    incomingGateSaveDc(
      systemId,
      {
        id: 'dc',
        abilityDefinitionId: 'WISDOM',
        dcMethod: 'DERIVED_DC',
        baseDc: 8,
        bonuses: bonuses as OutcomeBonusAuthored<'SAVE_DC'>[]
      },
      wolfTarget([])
    )
}

describe('a Creature’s bonus rows (RULES-10.T4)', () => {
  it.each(OUTCOME_BONUS_PLACE_CODES)(
    'offers for %s exactly the kinds its reader adds for a Creature',
    async (place) => {
      const read = CREATURE_READERS[place]
      const none = read([])
      const offered = await kindsOffered(place, [{}, { abilityScores: {} }])
      const added = OUTCOME_BONUS_PLACES[place].filter((bonusKind) => {
        const total = read([rowOf(bonusKind)])
        return total !== null && total !== none
      })
      expect(none).not.toBeNull()
      expect(offered).toEqual(added)
      expect(offered).toEqual(CREATURE_BONUS_KINDS)
    }
  )
})

describe('the ability of a Creature’s bonus row (RULES-11.T1)', () => {
  const inCreature = [{}, { abilityScores: {} }]
  const abilitiesOffered = async (
    place: OutcomeBonusPlace,
    ability: string,
    ancestors?: Record<string, unknown>[]
  ) => {
    const shown = (
      await nodesOf(outcomeBonusMapId(place), { bonusKind: 'ABILITY_BONUS', ability }, ancestors)
    ).filter(({ path, visible }) => path.join('.') === 'ability' && visible)
    expect(shown).toHaveLength(1)
    const [field] = shown
    return field && 'options' in field ? field.options?.map(({ value }) => value) : []
  }

  it.each(['DAMAGE', 'HEALING'] as const)(
    'offers the spellcasting ability for %s only outside a Creature',
    async (place) => {
      const abilities = srdSystemRecord.abilities!.map(({ code }) => code)
      expect(await abilitiesOffered(place, 'WISDOM')).toEqual([...abilities, 'SPELLCASTING'])
      expect(await abilitiesOffered(place, 'WISDOM', inCreature)).toEqual(abilities)
    }
  )

  it.each(OUTCOME_BONUS_PLACE_CODES)('keeps a %s ability a Creature chose', async (place) => {
    const { values, clearedPaths } = await normalizeNodeRuntimeValues(reader, {
      mapId: outcomeBonusMapId(place),
      systemId,
      values: { id: 'bonus', bonusKind: 'ABILITY_BONUS', ability: 'WISDOM', order: 1 },
      ancestors: inCreature
    })
    expect(values).toMatchObject({ ability: 'WISDOM' })
    expect(clearedPaths).toEqual([])
  })
})

describe('the one bonus row (RULES-10.T2)', () => {
  it.each(OUTCOME_BONUS_PLACE_CODES)(
    'offers and accepts for %s exactly the kinds read there',
    async (place) => {
      const offered = await kindsOffered(place)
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

import { describe, expect, it } from 'vitest'

import { buildEncounterActorRuleFacts } from '@artificer-toolkit/rules-runtime/encounterActorRuleFacts'
import { dnd5eAttackProfileCapabilityAdapter } from '@artificer-toolkit/rules-runtime/systems/dnd5e/attackDamageDefenses'
import { dnd5eCoreCodeAdapter } from '@artificer-toolkit/rules-runtime/systems/dnd5e/coreCodes'
import {
  damageDispositionOf,
  resolveIncomingDamage
} from '@artificer-toolkit/schema/shared/ruleExecutionMechanics'
import { creatureAuthoredDtoSchema } from '@artificer-toolkit/schema/subjects/creature'
import { damageTypeId } from '@artificer-toolkit/source-data/srd/creatures/shared.js'
import { wolf } from '@artificer-toolkit/source-data/srd/creatures/wolf.js'
import { srdSystemRecord } from '@artificer-toolkit/source-data/srd/vocabulary.js'

import { createSrdNodeRuntimeReader } from '../tests/srdSourceReader.js'
import { normalizeNodeRuntimeValues } from './nodeRuntimeService.js'

/**
 * RULES-9.T5 (D245): a homebrew creature's resistances, immunities and vulnerabilities are one
 * authored list on its node map, and the runtime reads the damage it takes from that list.
 */

const reader = createSrdNodeRuntimeReader(dnd5eCoreCodeAdapter.lists)
const ACTOR_ID = '7e57a000-0000-4000-8000-000000000901'
const slashing = damageTypeId('SLASHING')
const fire = damageTypeId('FIRE')
const cold = damageTypeId('COLD')

async function authored(damageDefenses: unknown) {
  const { values } = await normalizeNodeRuntimeValues(reader, {
    mapId: 'creature',
    systemId: srdSystemRecord.id,
    values: { ...structuredClone(wolf), label: 'Ash Hound', damageDefenses }
  })
  return creatureAuthoredDtoSchema.parse(values)
}

const ashHound = () =>
  authored([
    { kind: 'RESISTANCE', damageTypeIds: [slashing], bypassedBy: ['SILVERED'] },
    { kind: 'VULNERABILITY', damageTypeIds: [cold] },
    { kind: 'IMMUNITY', damageTypeIds: [fire] }
  ])

/** What the runtime leaves of `amount` damage from one weapon attack on the creature. */
function damageTaken(
  creature: Awaited<ReturnType<typeof authored>>,
  type: string,
  amount: number,
  granted: readonly 'SILVERED'[] = []
) {
  const [actor] = buildEncounterActorRuleFacts({
    actors: [
      {
        id: ACTOR_ID,
        kind: 'CREATURE',
        systemId: srdSystemRecord.id,
        resources: {},
        snapshot: { payload: creature }
      }
    ]
  }).actors
  const protection = actor?.targetProtection
  if (protection?.status !== 'NORMALIZED') throw new Error('The defenses were not read.')
  const { attackDamageDefenses, featureAttackTraits } = dnd5eAttackProfileCapabilityAdapter
  return resolveIncomingDamage({
    requestedAmount: amount,
    incomingHalved: false,
    damageDisposition: damageDispositionOf(
      attackDamageDefenses(
        protection.defenses,
        protection.qualifiedDefenses,
        featureAttackTraits('MELEE', [...granted]),
        null
      ),
      type
    )
  })
}

describe('a homebrew creature authored with one damage defense list', () => {
  it('halves slashing damage except from a silvered attack, and doubles cold damage', async () => {
    const creature = await ashHound()

    expect(damageTaken(creature, slashing, 9)).toBe(4)
    expect(damageTaken(creature, slashing, 9, ['SILVERED'])).toBe(9)
    expect(damageTaken(creature, cold, 9)).toBe(18)
    expect(damageTaken(creature, fire, 9)).toBe(0)
    expect(damageTaken(creature, damageTypeId('ACID'), 9)).toBe(9)
  })

  it('clears an exception from a vulnerability, which has none', async () => {
    const creature = await authored([
      { kind: 'VULNERABILITY', damageTypeIds: [cold], bypassedBy: ['SILVERED'] }
    ])

    expect(creature.damageDefenses).toEqual([{ kind: 'VULNERABILITY', damageTypeIds: [cold] }])
  })

  it('refuses a damage type written as text', async () => {
    const creature = await ashHound()

    expect(
      creatureAuthoredDtoSchema.safeParse({
        ...creature,
        damageDefenses: [{ kind: 'IMMUNITY', damageTypeIds: ['poison'] }]
      }).success
    ).toBe(false)
  })
})

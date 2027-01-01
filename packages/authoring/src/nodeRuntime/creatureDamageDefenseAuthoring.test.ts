import { describe, expect, it } from 'vitest'

import { creatureGrantProtection } from '@artificer-toolkit/rules-runtime/encounterActiveGrants'
import { damageDefensesAgainstSource } from '@artificer-toolkit/rules-runtime/grantedDefenses'
import { modifierScopeCapabilityRegistry } from '@artificer-toolkit/rules-runtime/platformEncounterPolicy'
import { dnd5eCoreCodeAdapter } from '@artificer-toolkit/rules-runtime/systems/dnd5e/coreCodes'
import {
  damageDispositionOf,
  resolveIncomingDamage
} from '@artificer-toolkit/schema/shared/ruleExecutionMechanics'
import { creatureAuthoredDtoSchema } from '@artificer-toolkit/schema/subjects/creature'
import { damageTypeId } from '@artificer-toolkit/source-data/srd/creatures/shared.js'
import {
  defensesFeature,
  type StatBlockDefenseRows
} from '@artificer-toolkit/source-data/srd/defenseGrants.js'
import { conditionTypeId } from '@artificer-toolkit/source-data/srd/spells/shared.js'
import { wolf } from '@artificer-toolkit/source-data/srd/creatures/wolf.js'
import { srdSystemRecord } from '@artificer-toolkit/source-data/srd/vocabulary.js'

import { createSrdNodeRuntimeReader } from '../tests/srdSourceReader.js'
import { normalizeNodeRuntimeValues } from './nodeRuntimeService.js'

/**
 * RULES-9.T10 (D245): a homebrew creature's resistances, immunities, vulnerabilities and condition
 * immunities are modifiers on a feature, authored on its node map as a Character's are, and the
 * runtime reads the damage it takes from them.
 */

const reader = createSrdNodeRuntimeReader(dnd5eCoreCodeAdapter.lists)
const slashing = damageTypeId('SLASHING')
const fire = damageTypeId('FIRE')
const cold = damageTypeId('COLD')
const charmed = conditionTypeId('CHARMED')

async function authored(rows: StatBlockDefenseRows) {
  const { values } = await normalizeNodeRuntimeValues(reader, {
    mapId: 'creature',
    systemId: srdSystemRecord.id,
    values: {
      ...structuredClone(wolf),
      label: 'Ash Hound',
      features: [
        ...structuredClone(wolf.features),
        { ...defensesFeature(wolf.id, 50, rows), label: 'Cinder Hide' }
      ]
    }
  })
  return creatureAuthoredDtoSchema.parse(values)
}

const ashHound = () =>
  authored({
    damageDefenses: [
      { kind: 'RESISTANCE', damageTypeIds: [slashing], bypassedBy: ['SILVERED'] },
      { kind: 'VULNERABILITY', damageTypeIds: [cold] },
      { kind: 'IMMUNITY', damageTypeIds: [fire] }
    ],
    conditionTypeIds: [charmed]
  })

const protectionOf = (creature: Awaited<ReturnType<typeof authored>>) =>
  creatureGrantProtection({
    effects: [],
    featureModifiers: modifierScopeCapabilityRegistry
      .require(creature.systemId)
      .creatureFeatureModifiers(creature),
    holder: { kind: 'CREATURE', creatureTypeIds: [creature.creatureTypeId] }
  })

/** What the runtime leaves of `amount` damage from one weapon attack on the creature. */
function damageTaken(
  creature: Awaited<ReturnType<typeof authored>>,
  type: string,
  amount: number,
  traits: readonly 'SILVERED'[] = []
) {
  const { defenses, sourceDefenses } = protectionOf(creature)
  return resolveIncomingDamage({
    requestedAmount: amount,
    incomingHalved: false,
    damageDisposition: damageDispositionOf(
      damageDefensesAgainstSource({
        defenses,
        sourceDefenses,
        source: { creatureTypeIds: [], traits },
        fromAttack: true,
        sourceContentId: null
      }),
      type
    )
  })
}

describe('a homebrew creature whose feature grants its defenses', () => {
  it('halves slashing damage except from a silvered attack, and doubles cold damage', async () => {
    const creature = await ashHound()

    expect(damageTaken(creature, slashing, 9)).toBe(4)
    expect(damageTaken(creature, slashing, 9, ['SILVERED'])).toBe(9)
    expect(damageTaken(creature, cold, 9)).toBe(18)
    expect(damageTaken(creature, fire, 9)).toBe(0)
    expect(damageTaken(creature, damageTypeId('ACID'), 9)).toBe(9)
  })

  it('is immune to the condition it names', async () => {
    expect(protectionOf(await ashHound()).conditionImmunityIds).toEqual([charmed])
  })

  it('refuses a damage type written as text', async () => {
    const creature = await ashHound()

    expect(
      creatureAuthoredDtoSchema.safeParse({
        ...creature,
        features: [
          defensesFeature(creature.id, 1, {
            damageDefenses: [{ kind: 'IMMUNITY', damageTypeIds: ['poison'] }]
          })
        ]
      }).success
    ).toBe(false)
  })
})

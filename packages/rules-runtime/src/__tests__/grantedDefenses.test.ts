import type { ModifierGrantAuthored } from '@artificer-toolkit/shared/authored'
import { sourceTraitRestriction } from '@artificer-toolkit/source-data/srd/classes/mechanics.js'
import { conditionTypeId, damageTypeId } from '@artificer-toolkit/source-data/srd/spells/shared.js'
import { describe, expect, it } from 'vitest'

import { buildMovementTarget } from '../encounterMovementTargets.js'
import { damageDefensesAgainstSource } from '../grantedDefenses.js'
import { SRD, srdByLabel } from '../testing/dnd5eSrdCharacter.js'
import {
  CAMPAIGN_ID,
  SRD_SYSTEM_ID,
  srdCreatureActor,
  testUuid
} from '../testing/dnd5eSrdEncounter.js'

/**
 * RULES-9.T10: a Creature's damage defenses and condition immunities are its features' modifiers, and
 * an attack restriction on one limits it.
 */
const grant = (
  number: number,
  modifier: Pick<ModifierGrantAuthored, 'valueDomainCode' | 'payload' | 'restrictions'>
) =>
  ({
    id: testUuid(number),
    order: number,
    grantKind: 'MODIFIER_GRANT',
    domain: {},
    modifierKind: 'ADD_OPTION',
    scope: 'GLOBAL',
    selectionKind: 'GRANTED',
    ...modifier
  }) as ModifierGrantAuthored

const attackRestriction = (number: number, constraint: 'INCLUDE' | 'EXCLUDE') =>
  sourceTraitRestriction((entry) => testUuid(number + entry), constraint, ['MAGICAL', 'SILVERED'])

const ogre = srdByLabel(SRD.creatures, 'Ogre')
const target = () =>
  buildMovementTarget({
    actor: srdCreatureActor({
      id: testUuid(0xe100),
      creature: {
        ...ogre,
        features: [
          ...(ogre.features ?? []),
          {
            id: testUuid(0xe101),
            label: 'Ashen Hide',
            description: '',
            order: 90,
            grants: {
              modifiers: [
                grant(0xe110, {
                  valueDomainCode: 'DAMAGE_IMMUNITY',
                  payload: { damageTypeIds: [damageTypeId('POISON'), damageTypeId('FIRE')] }
                }),
                grant(0xe111, {
                  valueDomainCode: 'DAMAGE_RESISTANCE',
                  payload: { damageTypeIds: [damageTypeId('SLASHING'), damageTypeId('PIERCING')] },
                  restrictions: attackRestriction(0xe120, 'EXCLUDE')
                }),
                grant(0xe112, {
                  valueDomainCode: 'DAMAGE_VULNERABILITY',
                  payload: { damageTypeIds: [damageTypeId('BLUDGEONING')] },
                  restrictions: attackRestriction(0xe130, 'INCLUDE')
                }),
                grant(0xe113, {
                  valueDomainCode: 'CONDITION_IMMUNITY',
                  payload: {
                    conditionTypeIds: [conditionTypeId('POISONED'), conditionTypeId('CHARMED')]
                  }
                })
              ]
            }
          }
        ]
      }
    }),
    activeEffects: [],
    gameSystemId: SRD_SYSTEM_ID,
    campaignId: CAMPAIGN_ID,
    characterFacts: null
  })

/** The limited defenses one source meets; those against every source are left out. */
const limitedAgainst = (traits: readonly string[], fromAttack: boolean) =>
  damageDefensesAgainstSource({
    defenses: [],
    sourceDefenses: target().sourceDefenses,
    source: { creatureTypeIds: [], traits },
    fromAttack,
    sourceContentId: null
  })
    .map(({ kind, damageTypeId: id }) => `${kind}:${id}`)
    .sort()

const RESISTED = ['PIERCING', 'SLASHING'].map((code) => `RESISTANCE:${damageTypeId(code)}`).sort()
const VULNERABLE = [`VULNERABILITY:${damageTypeId('BLUDGEONING')}`]

describe("a Creature's defenses from its features", () => {
  it('gives every type and condition a grant names', () => {
    const { defenses, conditionImmunityIds } = target()
    expect(defenses).toHaveLength(2)
    expect(defenses).toEqual(
      expect.arrayContaining(
        ['POISON', 'FIRE'].map((code) => ({ kind: 'IMMUNITY', damageTypeId: damageTypeId(code) }))
      )
    )
    expect([...conditionImmunityIds].sort()).toEqual(
      ['POISONED', 'CHARMED'].map(conditionTypeId).sort()
    )
  })

  it.each([
    { attack: 'a plain attack', traits: [], met: RESISTED },
    { attack: 'an adamantine attack', traits: ['ADAMANTINE'], met: RESISTED },
    { attack: 'a magical attack', traits: ['MAGICAL'], met: VULNERABLE },
    { attack: 'a silvered attack', traits: ['SILVERED'], met: VULNERABLE }
  ])('against $attack, meets the defenses its restriction leaves', ({ traits, met }) => {
    expect(limitedAgainst(traits, true)).toEqual(met)
  })

  it('meets no limited defense with damage that is not from an attack, whatever its traits', () => {
    expect(limitedAgainst([], false)).toEqual([])
    expect(limitedAgainst(['MAGICAL'], false)).toEqual([])
  })
})

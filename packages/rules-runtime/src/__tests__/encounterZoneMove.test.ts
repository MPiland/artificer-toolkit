import { describe, expect, it } from 'vitest'
import { compileSpellEffect } from '@artificer-toolkit/shared/compilers'
import { dancingLights } from '@artificer-toolkit/source-data/srd/spells/dancing-lights.js'
import { flamingSphere } from '@artificer-toolkit/source-data/srd/spells/flaming-sphere.js'
import { moonbeam } from '@artificer-toolkit/source-data/srd/spells/moonbeam.js'
import type { SpellAuthored } from '@artificer-toolkit/shared/subjects/authored'

import { compileActionPlacement } from '../encounterActionEntryPointCompiler.js'
import { dnd5eCharacterRuleActionSystemAdapter } from '../systems/dnd5e/effectActionCompiler.js'
import {
  ACTION_EFFECT_ID,
  characterActionDescriptor
} from '../testing/characterActionDescriptor.js'

/** The zone a spell's cast places, compiled from the SRD spell as authored. */
function zonePlacementOf(spell: Pick<SpellAuthored, 'label' | 'attributes' | 'effects'>) {
  const [effect] = spell.effects ?? []
  if (!effect) throw new Error(`${spell.label} authors no Effect.`)
  const placement = compileActionPlacement(
    dnd5eCharacterRuleActionSystemAdapter,
    characterActionDescriptor(
      compileSpellEffect(
        { attributes: spell.attributes, effects: spell.effects ?? [] },
        { ...effect, id: ACTION_EFFECT_ID }
      ),
      2,
      20
    )
  )
  if (placement?.kind !== 'ZONE' || 'options' in placement.zonePlacement)
    throw new Error(`${spell.label} places no single zone.`)
  return placement.zonePlacement
}

describe('a zone its source moves (QUALITY-15.T3y8)', () => {
  it.each([
    { spell: flamingSphere, activation: 'BONUS_ACTION', amount: 30 },
    { spell: moonbeam, activation: 'ACTION', amount: 60 }
  ])(
    'compiles $spell.label with its authored move, held by Concentration',
    ({ spell, activation, amount }) => {
      const zone = zonePlacementOf(spell)
      expect(zone.maintenance).not.toBeNull()
      expect(zone.move).toEqual({ activation, maxDistance: { amount, unit: 'FEET' } })
    }
  )

  it('refuses a move on a zone its source does not maintain', () => {
    expect(() => zonePlacementOf({ ...flamingSphere, attributes: [] })).toThrow(
      'Only a zone its source maintains is moved by its source.'
    )
  })
})

describe('a light-shedding zone its source moves (QUALITY-15.T3x3)', () => {
  it('compiles Dancing Lights as a Concentration-held light it moves 60 feet for a Bonus Action', () => {
    const zone = zonePlacementOf(dancingLights)
    expect(zone.maintenance).not.toBeNull()
    expect(zone.triggerModes).toEqual([])
    expect(zone.light).toEqual({
      bright: { amount: 0, unit: 'FEET' },
      dimAdditional: { amount: 10, unit: 'FEET' }
    })
    expect(zone.move).toEqual({
      activation: 'BONUS_ACTION',
      maxDistance: { amount: 60, unit: 'FEET' }
    })
  })

  it('refuses a move on a light its source does not maintain', () => {
    expect(() => zonePlacementOf({ ...dancingLights, attributes: [] })).toThrow(
      'Only a zone its source maintains is moved by its source.'
    )
  })
})

describe('a zone whose saving throw limits a result to some targets (RULES-7)', () => {
  const WOUNDED_ONLY = {
    id: 'limit',
    groups: [
      {
        id: 'limit-group',
        order: 1,
        contexts: [
          {
            id: 'limit-context',
            order: 1,
            subject: 'CREATURE',
            authoringModeKind: 'ALL',
            conditions: [
              {
                id: 'limit-condition',
                order: 1,
                kind: 'PREDICATE',
                predicateCode: 'TARGET_BELOW_MAXIMUM_HIT_POINTS',
                constraint: 'INCLUDE'
              }
            ]
          }
        ]
      }
    ]
  }

  /** `value` with the limit on every failed-save path it authors, however deep (a zone's behavior). */
  function limitFailedSaves(value: unknown): unknown {
    if (Array.isArray(value)) return value.map(limitFailedSaves)
    if (typeof value !== 'object' || value === null) return value
    const limited = Object.fromEntries(
      Object.entries(value).map(([key, child]) => [key, limitFailedSaves(child)])
    )
    return 'pathCode' in limited && limited.pathCode === 'ON_SAVE_FAIL'
      ? { ...limited, restrictions: WOUNDED_ONLY }
      : limited
  }

  it('refuses the limit, since a zone’s saves do not read the creature that makes them', () => {
    const limited = limitFailedSaves(moonbeam) as typeof moonbeam
    expect(() => zonePlacementOf(limited)).toThrow(
      'A zone’s saving throw cannot limit a result to some targets.'
    )
  })
})

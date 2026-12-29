import { SRD_DAMAGE_TYPES } from '@artificer-toolkit/source-data/srd/vocabulary.js'
import { goblin } from '@artificer-toolkit/source-data/srd/creatures/goblin.js'
import { describe, expect, it } from 'vitest'

import { projectGm, projectPlayerEncounterProjection } from '../encounterProjection.js'
import {
  installedSrdCreature,
  srdActorRules,
  srdCreatureActor,
  srdEncounterState,
  testUuid
} from '../testing/dnd5eSrdEncounter.js'

const actors = [srdCreatureActor({ id: testUuid(0xb1), creature: installedSrdCreature(goblin) })]
const gm = projectGm(
  {
    ...srdEncounterState({ actors, currentActorId: null }),
    actors,
    initiativeRoundState: null
  },
  srdActorRules(actors),
  new Map()
)
const piercing = SRD_DAMAGE_TYPES.find((type) => type.code === 'PIERCING')!.id
const slashing = SRD_DAMAGE_TYPES.find((type) => type.code === 'SLASHING')!.id

describe('Encounter Feature attacks', () => {
  it('states each attack and its hit damage on the GM projection', () => {
    const [actor] = gm.actors
    if (actor?.kind !== 'CREATURE') throw new Error('Expected a Creature.')

    expect(actor.features.flatMap((feature) => feature.attacks ?? [])).toEqual([
      { attackBonus: 4, damage: [{ expression: '1d6+2', damageTypeId: slashing }] },
      { attackBonus: 4, damage: [{ expression: '1d6+2', damageTypeId: piercing }] }
    ])
  })

  it('gives a player no features or damage of the same Encounter', () => {
    const player = projectPlayerEncounterProjection(
      { ...gm, healthDisplayDefault: 'EXACT' },
      {
        userId: testUuid(0xb2),
        characters: new Map(),
        unseenActorIds: new Set(),
        unseenConditionTypeIds: new Set()
      }
    )

    expect(player.actors).toHaveLength(1)
    const sent = JSON.stringify(player)
    expect(sent).not.toMatch(/features|attacks|damage|statBlock|1d6/)
  })
})

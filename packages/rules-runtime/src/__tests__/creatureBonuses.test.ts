import { creatureAuthoredDtoSchema } from '@artificer-toolkit/schema/subjects/creature'
import type { CreatureAuthored } from '@artificer-toolkit/shared/subjects/authored'
import { prepareSrdImport } from '@artificer-toolkit/source-data/srd/import.js'
import { SRD_ABILITIES, srdSystemRecord } from '@artificer-toolkit/source-data/srd/vocabulary.js'
import { describe, expect, it } from 'vitest'

import {
  creatureFeatureAttacks,
  featureActionMechanic
} from '../encounterFeatureActionCapabilityDiscovery.js'
import { discoverEncounterFeatureActions } from '../encounterFeatureActionCapabilityDiscoveryRegistry.js'
import { savingThrowOwnerFacts } from '../encounterIncomingAttackGate.js'
import { buildMovementTarget } from '../encounterMovementTargets.js'
import { SRD_SYSTEM_ID, srdCreatureActor, testUuid } from '../testing/dnd5eSrdEncounter.js'

type Effect = NonNullable<CreatureAuthored['features'][number]['effects']>[number]

const wyrmling = prepareSrdImport()
  .subjects.filter(({ subjectKind }) => subjectKind === 'CREATURE')
  .map(({ document }) => creatureAuthoredDtoSchema.parse(document) as CreatureAuthored)
  .find(({ label }) => label === 'Black Dragon Wyrmling')!

const withEffects = (change: (effect: Effect) => Effect): CreatureAuthored => ({
  ...wyrmling,
  features: wyrmling.features.map((feature) =>
    feature.effects ? { ...feature, effects: feature.effects.map(change) } : feature
  )
})

// CON 13 and challenge rating 2: +1 and +2.
describe('a Creature’s proficiency bonus in its actions (RULES-10.T4)', () => {
  it('adds it to a derived save DC', () => {
    const creature = withEffects((effect) =>
      'savingThrow' in effect.invocation && effect.invocation.savingThrow
        ? ({
            ...effect,
            invocation: {
              ...effect.invocation,
              savingThrow: {
                id: effect.invocation.savingThrow.id,
                abilityDefinitionId: effect.invocation.savingThrow.abilityDefinitionId,
                dcMethod: 'DERIVED_DC',
                baseDc: 8,
                bonuses: [
                  { id: 'con', bonusKind: 'ABILITY_BONUS', ability: 'CONSTITUTION', order: 1 },
                  { id: 'prof', bonusKind: 'PROFICIENCY_BONUS', order: 2 }
                ]
              }
            }
          } as Effect)
        : effect
    )
    const actor = srdCreatureActor({ id: testUuid(0xc01), creature })
    const { available } = discoverEncounterFeatureActions({
      spells: new Map(),
      actor,
      conditionDefinitionIds: srdSystemRecord.conditionTypes.map(({ id }) => id),
      abilityDefinitions: SRD_ABILITIES.map(({ id, code }) => ({ id, code }))
    })
    const breath = available.find(
      ({ mechanicFacts }) => mechanicFacts.invocation.savingThrow?.dcMethod === 'DERIVED_DC'
    )
    if (!breath) throw new Error('The Wyrmling has no action with a derived DC.')
    const owner = savingThrowOwnerFacts(
      SRD_SYSTEM_ID,
      buildMovementTarget({
        actor,
        activeEffects: [],
        gameSystemId: SRD_SYSTEM_ID,
        campaignId: testUuid(0xc02),
        characterFacts: null
      })
    )
    expect(featureActionMechanic(breath, owner).save).toMatchObject({ dc: 8 + 1 + 2 })
  })

  it('adds it to the damage its stat block prints', () => {
    const creature = withEffects((effect) => ({
      ...effect,
      paths: effect.paths.map((path) =>
        path.selectionKind === 'FIXED'
          ? {
              ...path,
              results: path.results.map((result) => ({
                ...result,
                outcomes: result.outcomes.map((outcome) =>
                  outcome.effectKind === 'DAMAGE' && 'diceConfig' in outcome
                    ? {
                        ...outcome,
                        bonuses: [{ id: 'prof', bonusKind: 'PROFICIENCY_BONUS', order: 1 }]
                      }
                    : outcome
                )
              }))
            }
          : path
      )
    })) as CreatureAuthored
    const attacks = [
      ...creatureFeatureAttacks(srdCreatureActor({ id: testUuid(0xc01), creature })).values()
    ].flat()
    expect(attacks.flatMap(({ damage }) => damage.map(({ expression }) => expression))).toContain(
      '1d10+2'
    )
  })
})

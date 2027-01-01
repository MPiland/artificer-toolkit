import { describe, expect, it } from 'vitest'

import { planCreatureRest } from '../encounterCreatureRest.js'
import { featureChargeUsed } from '../encounterActorState.js'
import {
  discoverEncounterRechargeCandidates,
  executeEncounterRechargeCandidate
} from '../encounterRechargeLifecycle.js'
import {
  createSrdRulesRuntime,
  creatureFeature,
  srdActorRules,
  srdDefinitions
} from '../testing/dnd5eSrdEncounter.js'
import { SRD, srdByLabel } from '../testing/dnd5eSrdCharacter.js'
import {
  creatureActor,
  prepareCreatureAction,
  settleCreatureAction
} from './encounterCreatureAction.js'

const hellHound = srdByLabel(SRD.creatures, 'Hell Hound')
const aboleth = srdByLabel(SRD.creatures, 'Aboleth')
const fireBreath = creatureFeature(hellHound, 'Fire Breath (Recharge 5-6)')
const enslave = creatureFeature(aboleth, 'Enslave (3/Day)')

const SOURCE_ID = '00000000-0000-4000-8000-0000000d7001'
const TARGET_ID = '00000000-0000-4000-8000-0000000d7002'
const OCCURRENCE_ID = '00000000-0000-4000-8000-0000000d7003'

const wolf = () => creatureActor({ id: TARGET_ID, label: 'Wolf', features: [] })

function abolethWith(enslaveUsed: number) {
  return creatureActor({
    id: SOURCE_ID,
    label: 'Aboleth',
    statBlock: aboleth,
    features: aboleth.features,
    featureChargesUsed: { [enslave.id]: enslaveUsed }
  })
}

describe('a Creature’s limited-use action spends its charge on use (D244)', () => {
  it('spends the SRD Hell Hound’s Fire Breath, and the turn-start Recharge roll gives it back', async () => {
    const hound = creatureActor({
      id: SOURCE_ID,
      label: 'Hell Hound',
      statBlock: hellHound,
      features: hellHound.features
    })
    const prepared = await prepareCreatureAction({
      actor: hound,
      target: wolf(),
      featureId: fireBreath.id,
      overridable: true
    })
    expect(prepared.featureSpent).toBe(1)
    expect(prepared.ruleWarnings).toEqual([])

    // The Wolf's Dexterity save, then the breath's 6d6.
    const { mechanics } = await settleCreatureAction({ prepared, rolls: [0, 0, 0, 0, 0, 0, 0] })
    const spent = mechanics.settledSource
    expect(featureChargeUsed(spent, fireBreath.id)).toBe(1)

    const [candidate] = await discoverEncounterRechargeCandidates({
      actorId: SOURCE_ID,
      encounterActors: [spent],
      actorRules: srdActorRules([spent]),
      definitions: srdDefinitions,
      characterPools: null
    })
    expect(candidate).toMatchObject({ featureId: fireBreath.id, beforeUsed: 1, maximum: 1 })
    if (!candidate) throw new Error('The spent Fire Breath must be a Recharge candidate.')
    const roll = (die: number) =>
      executeEncounterRechargeCandidate({
        candidate,
        mode: 'AUTO_ROLL',
        rollD6: () => die,
        occurrenceId: OCCURRENCE_ID,
        definitions: srdDefinitions,
        runtime: createSrdRulesRuntime()
      })
    expect(await roll(4)).toMatchObject({ kind: 'COMPLETE', recharged: false, afterUsed: 1 })
    expect(await roll(5)).toMatchObject({ kind: 'COMPLETE', recharged: true, afterUsed: 0 })
  })

  it('spends one of the SRD Aboleth’s three Enslave uses each time', async () => {
    const prepared = await prepareCreatureAction({
      actor: abolethWith(2),
      target: wolf(),
      featureId: enslave.id,
      overridable: true
    })
    expect(prepared.featureResource).toMatchObject({ maximum: 3, used: 2, remaining: 1 })
    expect(prepared.featureSpent).toBe(1)
    expect(prepared.ruleWarnings).toEqual([])
  })

  it('warns that no Enslave use is left once all three are spent, and refuses it unprompted', async () => {
    const exhausted = {
      actor: abolethWith(3),
      target: wolf(),
      featureId: enslave.id
    }
    const prepared = await prepareCreatureAction({ ...exhausted, overridable: true })
    expect(prepared.featureSpent).toBe(0)
    expect(prepared.ruleWarnings).toEqual([
      { code: 'RESOURCE_UNAVAILABLE', message: 'Not enough charges left: needs 1, has 0.' }
    ])
    await expect(prepareCreatureAction({ ...exhausted, overridable: false })).rejects.toThrow(
      'The selected Encounter feature action resource is unavailable.'
    )
  })

  it('gives a printed N/Day use back on the Creature’s long rest, not its short rest', () => {
    const spent = abolethWith(3)
    expect(planCreatureRest(spent, 'SHORT').resets).toEqual([])
    expect(planCreatureRest(spent, 'LONG').resets).toEqual([{ key: enslave.id, beforeUsed: 3 }])
  })
})

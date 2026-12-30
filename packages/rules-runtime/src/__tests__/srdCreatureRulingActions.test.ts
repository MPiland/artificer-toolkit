import { DND5E_MANUAL_ADJUDICATION_PROPOSAL_OPERATION_KEY } from '@artificer-toolkit/schema/systems/dnd5e/schemaExtension'
import { describe, expect, it } from 'vitest'

import { SRD, srdByLabel } from '../testing/dnd5eSrdCharacter.js'
import { creatureFeature, srdCreatureActor, testUuid } from '../testing/dnd5eSrdEncounter.js'
import { prepareCreatureAction, settleCreatureAction } from './encounterCreatureAction.js'

const ACTOR_ID = testUuid(0xc1)
const TARGET_ID = testUuid(0xc2)

/** A seeded SRD Creature's use of `feature`: on the seeded Commoner, or on itself with no `target`. */
async function useFeature(input: { creature: string; feature: string; target?: 'Commoner' }) {
  const creature = srdByLabel(SRD.creatures, input.creature)
  const actor = srdCreatureActor({ id: ACTOR_ID, creature })
  const commoner = srdByLabel(SRD.creatures, 'Commoner')
  const prepared = await prepareCreatureAction({
    actor,
    target: input.target ? srdCreatureActor({ id: TARGET_ID, creature: commoner }) : actor,
    featureId: creatureFeature(creature, input.feature).id,
    overridable: true
  })
  const { execution, mechanics } = await settleCreatureAction({ prepared, rolls: [] })
  const settled = mechanics.targetPlan.updatedActor
  if (settled.kind === 'CHARACTER') throw new Error('Expected a Creature target.')
  return {
    rulingProposed: execution.execution.evidence.trace.some(
      ({ operation }) => operation.key === DND5E_MANUAL_ADJUDICATION_PROPOSAL_OPERATION_KEY
    ),
    applications: execution.applications,
    hitPointsLost: (input.target ? commoner : creature).hitPoints - settled.currentHitPoints
  }
}

describe('a Creature action the GM rules on runs as its ruling alone (RULES-3)', () => {
  it('lets the Night Hag touch a creature with Nightmare Haunting, proposing the ruling and no damage', async () => {
    const haunting = await useFeature({
      creature: 'Night Hag',
      feature: 'Nightmare Haunting (1/Day)',
      target: 'Commoner'
    })
    expect(haunting.rulingProposed).toBe(true)
    expect(haunting.applications).toEqual([])
    expect(haunting.hitPointsLost).toBe(0)
  })

  it.each([
    { creature: 'Treant', feature: 'Animate Trees (1/Day)' },
    { creature: 'Vampire', feature: 'Children of the Night (1/Day)' },
    { creature: 'Roper', feature: 'Reel' }
  ])('runs $creature $feature on its user, with no target to pick', async (input) => {
    const used = await useFeature(input)
    expect(used.rulingProposed).toBe(true)
    expect(used.applications).toEqual([])
    expect(used.hitPointsLost).toBe(0)
  })
})

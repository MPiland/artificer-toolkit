import { DND5E_MANUAL_ADJUDICATION_PROPOSAL_OPERATION_KEY } from '@artificer-toolkit/schema/systems/dnd5e/schemaExtension'
import { describe, expect, it } from 'vitest'
import {
  ACTIVATION_CODE,
  EFFECT_KIND,
  MEASUREMENT_UNIT_CODE,
  PATH_CODE,
  PATH_GROUP_TYPE,
  RANGE_KIND,
  TRIGGER
} from '@artificer-toolkit/shared/core'
import { spellEffectsAsCast } from '@artificer-toolkit/shared/compilers'
import { astralProjection } from '@artificer-toolkit/source-data/srd/spells/astral-projection.js'
import {
  SRD_ABILITIES,
  SRD_DAMAGE_TYPES,
  srdSystemRecord
} from '@artificer-toolkit/source-data/srd/vocabulary.js'

import { encounterHitTarget } from '../encounterHitCarry.js'
import { executeEncounterActorsAction } from '../encounterActorsActionExecution.js'
import { discoverEncounterFeatureActions } from '../encounterFeatureActionCapabilityDiscoveryRegistry.js'
import { createPlatformRulesRuntime } from '../platformRulesRuntime.js'
import { testUuid } from '../testing/dnd5eSrdEncounter.js'
import {
  creatureActor,
  prepareCreatureAction,
  srdConditionId,
  type CreatureFeature
} from './encounterCreatureAction.js'

type FeatureEffect = NonNullable<CreatureFeature['effects']>[number]
type FeatureOutcome = Extract<
  FeatureEffect['paths'][number],
  { selectionKind: 'FIXED' }
>['results'][number]['outcomes'][number]

const CASTER_ID = testUuid(0x6e201)
const FIRST_ID = testUuid(0x6e202)
const SECOND_ID = testUuid(0x6e203)
const FEATURE_ID = testUuid(0x6e204)
const OCCURRENCE_ID = testUuid(0x6e205)

const runtime = createPlatformRulesRuntime({
  definitions: {
    async requireCurrent() {
      throw new Error('Definitions are not used by sealed graphs.')
    }
  }
})

/** An action on up to two chosen creatures within 30 feet that resolves `outcome` on each, with no test. */
function listFeature(outcome: FeatureOutcome): CreatureFeature {
  return {
    id: FEATURE_ID,
    label: 'Chosen List',
    description: 'Fixture: one outcome on each chosen creature.',
    order: 1,
    effects: [
      {
        id: testUuid(0x6e210),
        order: 1,
        invocation: {
          kind: 'ACTION',
          triggerCode: TRIGGER.ACTIVATED,
          activation: { code: ACTIVATION_CODE.ACTION, amount: 1 },
          range: {
            id: testUuid(0x6e211),
            rangeKind: RANGE_KIND.DISTANCE,
            amount: 30,
            unit: MEASUREMENT_UNIT_CODE.FEET
          },
          targeting: { selectionKind: 'CHOSEN_CREATURES', dispositionKind: 'ANY', maxTargets: 2 }
        },
        paths: [
          {
            id: testUuid(0x6e212),
            order: 1,
            pathCode: PATH_CODE.ON_USE,
            groupType: PATH_GROUP_TYPE.SINGLE,
            originKind: 'SOURCE',
            selectionKind: 'FIXED',
            results: [
              { id: testUuid(0x6e213), order: 1, resultKind: 'SINGLE', outcomes: [outcome] }
            ]
          }
        ]
      }
    ]
  }
}

/** The list's one graph run on both chosen creatures, as the Session Worker runs a chosen-creatures cast. */
async function castOnBoth(feature: CreatureFeature, currentHitPoints = 20) {
  const caster = creatureActor({ id: CASTER_ID, label: 'Caster', features: [feature] })
  const targets = [FIRST_ID, SECOND_ID].map((id, index) =>
    creatureActor({ id, label: `Target ${index + 1}`, features: [], hitPoints: 20 })
  )
  const prepared = await Promise.all(
    targets.map((target) =>
      prepareCreatureAction({ actor: caster, target, featureId: FEATURE_ID, overridable: true })
    )
  )
  const lead = prepared[0]!
  return executeEncounterActorsAction({
    runtime,
    adapter: lead.adapter,
    plan: lead.plan,
    occurrenceId: OCCURRENCE_ID,
    rollsPerTarget: false,
    targets: prepared.map((entry, index) => ({
      actorId: targets[index]!.id,
      ...encounterHitTarget(entry),
      binding: { ...entry.binding, currentHitPoints }
    })),
    random: () => {
      throw new Error('Unexpected random call.')
    }
  })
}

const outcomeId = testUuid(0x6e214)

describe('a chosen-creature list resolves an outcome that lands on its target on each creature', () => {
  it.each<[string, FeatureOutcome, number, Record<string, unknown>]>([
    [
      'a condition',
      { id: outcomeId, effectKind: EFFECT_KIND.CONDITION, conditionId: srdConditionId('POISONED') },
      20,
      { kind: 'CONDITION_APPLY', conditionId: srdConditionId('POISONED') }
    ],
    ['a kill', { id: outcomeId, effectKind: EFFECT_KIND.KILL }, 20, { kind: 'KILL' }],
    [
      'a stabilize',
      { id: outcomeId, effectKind: EFFECT_KIND.STABILIZE, requiresZeroHitPoints: true },
      0,
      { kind: 'STABILIZE' }
    ]
  ])('%s', async (_name, outcome, hitPoints, application) => {
    const settled = await castOnBoth(listFeature(outcome), hitPoints)
    expect(settled.map(({ actorId, complete }) => [actorId, complete.applications])).toEqual([
      [FIRST_ID, [expect.objectContaining({ ...application, targetActorId: FIRST_ID })]],
      [SECOND_ID, [expect.objectContaining({ ...application, targetActorId: SECOND_ID })]]
    ])
  })

  it('a GM ruling, as the SRD Astral Projection authors it', async () => {
    const [effect] = spellEffectsAsCast(astralProjection)
    if (!effect) throw new Error('The SRD Astral Projection has no effect.')
    const settled = await castOnBoth({
      id: FEATURE_ID,
      label: astralProjection.label,
      description: astralProjection.description,
      order: 1,
      effects: [effect]
    })
    expect(settled.map(({ actorId, complete }) => [actorId, complete.applications])).toEqual([
      [FIRST_ID, []],
      [SECOND_ID, []]
    ])
    expect(
      settled.map(({ complete }) =>
        complete.execution.evidence.trace.some(
          ({ operation }) => operation.key === DND5E_MANUAL_ADJUDICATION_PROPOSAL_OPERATION_KEY
        )
      )
    ).toEqual([true, true])
  })
})

describe('a list that names one creature twice', () => {
  /** The hit points the kernel read before each of two darts of 1 damage at the same creature. */
  async function beforeEachHit(body?: { damageabilityKind: 'INVULNERABLE'; occupiesSpace: true }) {
    const feature = listFeature({
      id: outcomeId,
      effectKind: EFFECT_KIND.DAMAGE,
      damageTypeId: SRD_DAMAGE_TYPES[0]!.id,
      scalingKind: 'NONE',
      valueKind: 'DICE',
      diceConfig: '1d4'
    })
    const caster = creatureActor({ id: CASTER_ID, label: 'Caster', features: [feature] })
    const creature = creatureActor({ id: FIRST_ID, label: 'Target', features: [], hitPoints: 20 })
    const target = body
      ? { ...creature, snapshot: { ...(creature.snapshot as Record<string, unknown>), body } }
      : creature
    const prepared = await prepareCreatureAction({
      actor: caster,
      target,
      featureId: FEATURE_ID,
      overridable: true
    })
    const settled = await executeEncounterActorsAction({
      runtime,
      adapter: prepared.adapter,
      plan: prepared.plan,
      occurrenceId: OCCURRENCE_ID,
      rollsPerTarget: true,
      targets: [1, 2].map(() => ({ actorId: FIRST_ID, ...encounterHitTarget(prepared) })),
      random: () => 0
    })
    return settled.flatMap(({ complete }) =>
      complete.applications.flatMap((application) =>
        'beforeCurrentHitPoints' in application ? [application.beforeCurrentHitPoints] : []
      )
    )
  }

  it('reads the hit points the first hit left for the second', async () => {
    expect(await beforeEachHit()).toEqual([20, 19])
  })

  it('leaves a creature that takes no damage whole', async () => {
    expect(await beforeEachHit({ damageabilityKind: 'INVULNERABLE', occupiesSpace: true })).toEqual(
      [20, 20]
    )
  })
})

describe('a chosen-creature list refuses an outcome that lands on the actor', () => {
  it('a Dash', () => {
    const discovery = discoverEncounterFeatureActions({
      actor: creatureActor({
        id: CASTER_ID,
        label: 'Caster',
        features: [
          listFeature({
            id: outcomeId,
            effectKind: EFFECT_KIND.MOVEMENT_RULE,
            ruleKind: 'ADD_SPEED_TO_MOVEMENT'
          })
        ]
      }),
      conditionDefinitionIds: srdSystemRecord.conditionTypes.map(({ id }) => id),
      abilityDefinitions: SRD_ABILITIES.map(({ id, code }) => ({ id, code })),
      spells: new Map()
    })
    expect(discovery.available).toEqual([])
    expect(discovery.unavailable).toEqual([
      expect.objectContaining({
        ownerFeatureId: FEATURE_ID,
        reason:
          'D&D chosen-creature action outcome must land on each chosen creature, not on the actor or a triggering event.'
      })
    ])
  })
})

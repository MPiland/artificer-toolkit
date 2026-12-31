import { describe, expect, it } from 'vitest'
import type { EffectAuthored } from '@artificer-toolkit/shared/authored'
import { compileEffect, spellEffectsAsCast } from '@artificer-toolkit/shared/compilers'
import { guidingBolt } from '@artificer-toolkit/source-data/srd/spells/guiding-bolt.js'
import { holdPerson } from '@artificer-toolkit/source-data/srd/spells/hold-person.js'
import { srdSystemRecord } from '@artificer-toolkit/source-data/srd/vocabulary.js'

import { buildCompiledActionCompilerSource } from '../encounterActionEntryPointCompiler.js'
import { dnd5eCharacterRuleActionSystemAdapter } from '../systems/dnd5e/effectActionCompiler.js'
import {
  ACTION_EFFECT_ID,
  characterActionDescriptor
} from '../testing/characterActionDescriptor.js'
import { testUuid } from '../testing/dnd5eSrdEncounter.js'

/** What two records of one result (two "On Hit" records, say) hold on the target. */

type Path = EffectAuthored['paths'][number]
type FixedPath = Extract<Path, { selectionKind: 'FIXED' }>
type Block = FixedPath['results'][number]
type Outcome = Block['outcomes'][number]

const conditionDefinitionIds = srdSystemRecord.conditionTypes.map(({ id }) => id)
const conditionId = (code: string) =>
  srdSystemRecord.conditionTypes.find((entry) => entry.code === code)!.id

const attack = spellEffectsAsCast(guidingBolt)[0]!
const save = spellEffectsAsCast(holdPerson)[0]!

const damage = (attack.paths[0] as FixedPath).results[0]!.outcomes[0]!
const condition = (code: string, id: number) =>
  ({
    id: testUuid(id),
    effectKind: 'CONDITION',
    conditionId: conditionId(code)
  }) as Outcome

/** The effect with one record of its first result for each block, in order. */
function withRecords(
  effect: EffectAuthored,
  ...blocks: Omit<Block, 'id' | 'order'>[]
): EffectAuthored {
  const first = effect.paths[0] as FixedPath
  return {
    ...effect,
    paths: blocks.map((block, index) => ({
      ...first,
      id: testUuid(0x100 + index),
      order: index + 1,
      groupType: 'SEQUENTIAL',
      results: [{ ...block, id: testUuid(0x200 + index), order: 1 }]
    }))
  }
}

function compile(effect: EffectAuthored) {
  const action = {
    ...characterActionDescriptor(compileEffect({ ...effect, id: ACTION_EFFECT_ID }), 1, 5),
    conditionDefinitionIds
  }
  const adapter = dnd5eCharacterRuleActionSystemAdapter
  const plan = adapter.compileExecutionPlan?.({
    action,
    compilerSource: buildCompiledActionCompilerSource(action)
  })
  if (plan?.kind !== 'TEST_OUTCOME') throw new Error(`Compiled ${plan?.kind}.`)
  return {
    paths: plan.outcomes.map(({ pathCode }) => pathCode),
    plans: adapter.activeEffectPlans?.({ action, published: plan.test.published })
  }
}

const single = (outcome: Outcome) => ({ resultKind: 'SINGLE' as const, outcomes: [outcome] })
/** One round, the longest a failed save's condition may last with nothing else to end it. */
const round = (...outcomes: Outcome[]) => ({
  resultKind: outcomes.length > 1 ? ('SEQUENCE' as const) : ('SINGLE' as const),
  duration: { id: testUuid(0x301), durationKind: 'ROUND', amount: 1 } as NonNullable<
    Block['duration']
  >,
  outcomes
})
/** A minute, ending early on damage. */
const minute = (...outcomes: Outcome[]) => ({
  ...round(...outcomes),
  duration: { id: testUuid(0x302), durationKind: 'MINUTE', amount: 1 } as NonNullable<
    Block['duration']
  >,
  lifecycle: { endTriggers: [{ event: 'DAMAGE_TAKEN' as const, by: 'ANYONE' as const }] }
})

const prone = condition('PRONE', 1)
const poisoned = condition('POISONED', 2)

const endsOnDamage = [{ event: 'DAMAGE_TAKEN', by: 'ANYONE', damageTypeIds: null }]

/** One held condition, ticked at the end of the holder's turn. */
function held(
  entry: number,
  code: string,
  initialRemaining: number,
  { endTriggers = [] as typeof endsOnDamage, gatedOn = undefined as string[] | undefined } = {}
) {
  return {
    authoredEffectId: ACTION_EFFECT_ID,
    compiledEntryId: testUuid(entry),
    frozenGraphNodeId: 'condition-duration',
    frozenGraph: expect.anything(),
    capabilityContractVersion: 1,
    recurrenceStage: 'END_OF_TURN',
    initialRemaining,
    tickAnchor: 'HOLDER',
    conditionContributions: [
      { conditionId: conditionId(code), recordsSource: false, fleesSource: false }
    ],
    lifecycle: { endTriggers },
    adapterFacts: { 'dnd5e.active-effect-timed-condition': true },
    perceptionContributions: [],
    maintenance: null,
    marginRiders: [],
    ...(gatedOn ? { resultGate: { paths: gatedOn } } : {})
  }
}

describe('effects of a failed save', () => {
  const onFail = { gatedOn: ['ON_SAVE_FAIL'] }

  it.each([
    ['damage, then a timed condition', [single(damage), round(prone)], [held(1, 'PRONE', 1)]],
    [
      'damage, then a condition ending on damage',
      [single(damage), minute(prone)],
      [held(1, 'PRONE', 10, { endTriggers: endsOnDamage })]
    ],
    [
      'two conditions of the same duration',
      [round(prone), round(poisoned)],
      [held(1, 'PRONE', 1, onFail), held(2, 'POISONED', 1, onFail)]
    ],
    [
      'two conditions of different durations',
      [round(prone), minute(poisoned)],
      [
        held(1, 'PRONE', 1, onFail),
        held(2, 'POISONED', 10, { ...onFail, endTriggers: endsOnDamage })
      ]
    ]
  ])('holds %s in two records', (_, blocks, plans) => {
    expect(compile(withRecords(save, ...blocks))).toEqual({ paths: ['ON_SAVE_FAIL'], plans })
  })
})

describe('effects of a hit', () => {
  const onHit = { gatedOn: ['ON_HIT', 'ON_CRIT'] }

  it.each([
    ['one record with damage and a condition', [round(damage, prone)], [held(1, 'PRONE', 1)]],
    [
      'damage and a condition in two records',
      [single(damage), round(prone)],
      [held(1, 'PRONE', 1)]
    ],
    [
      'two conditions of different durations in two records',
      [round(prone), minute(poisoned)],
      [held(1, 'PRONE', 1, onHit), held(2, 'POISONED', 10, { ...onHit, endTriggers: endsOnDamage })]
    ]
  ])('holds %s', (_, blocks, plans) => {
    expect(compile(withRecords(attack, ...blocks))).toEqual({
      paths: ['ON_CRIT', 'ON_HIT'],
      plans
    })
  })
})

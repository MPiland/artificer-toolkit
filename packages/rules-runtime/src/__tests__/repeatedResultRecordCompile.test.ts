import { describe, expect, it } from 'vitest'
import type { EffectAuthored } from '@artificer-toolkit/shared/authored'
import { compileEffect } from '@artificer-toolkit/shared/compilers'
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

/**
 * Two records of one result (two "On Hit" records, say) compile only where the runtime can tell
 * their settings apart. These pin what it accepts today, so that a change to it is seen.
 */

type Path = EffectAuthored['paths'][number]
type FixedPath = Extract<Path, { selectionKind: 'FIXED' }>
type Block = FixedPath['resultBlock']
type Outcome = Block['outcomes'][number]

const conditionDefinitionIds = srdSystemRecord.conditionTypes.map(({ id }) => id)
const conditionId = (code: string) =>
  srdSystemRecord.conditionTypes.find((entry) => entry.code === code)!.id

const attack = guidingBolt.effects![0]!
const save = holdPerson.effects![0]!

const damage = (attack.paths[0] as FixedPath).resultBlock.outcomes[0]!
const condition = (code: string, id: number) =>
  ({
    id: testUuid(id),
    effectKind: 'CONDITION',
    conditionId: conditionId(code)
  }) as Outcome

/** The effect with one record of its first result for each block, in order. */
function withRecords(effect: EffectAuthored, ...blocks: Omit<Block, 'id'>[]): EffectAuthored {
  const first = effect.paths[0] as FixedPath
  return {
    ...effect,
    paths: blocks.map((block, index) => ({
      ...first,
      id: testUuid(0x100 + index),
      order: index + 1,
      groupType: 'SEQUENTIAL',
      resultBlock: { ...block, id: testUuid(0x200 + index) }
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
  if (plan?.kind !== 'SINGLE_GRAPH') return plan?.kind
  return adapter.activeEffectPlans?.({ action, published: plan.published })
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

function outcomeOf(effect: EffectAuthored) {
  try {
    compile(effect)
    return 'compiles'
  } catch (error) {
    return (error as Error).message
  }
}

const refused =
  'D&D test action paths must be unique direct outcomes. Its duration, lifecycle or maintenance has no plan that holds it.'
const prone = condition('PRONE', 1)
const poisoned = condition('POISONED', 2)

describe('effects of a failed save', () => {
  it.each([
    ['one round', round],
    ['one minute, ending on damage', minute]
  ] as const)('compiles damage and a condition lasting %s in one record', (_, timed) => {
    expect(outcomeOf(withRecords(save, timed(damage, prone)))).toBe('compiles')
  })

  // Refused today. Scoping the fix belongs to the compiler's owner; these show when it lands.
  it.each([
    ['damage, then a timed condition', [single(damage), round(prone)]],
    ['damage, then a condition ending on damage', [single(damage), minute(prone)]],
    ['two conditions of the same duration', [round(prone), round(poisoned)]],
    ['two conditions of different durations', [round(prone), minute(poisoned)]]
  ])('refuses %s in two records', (_, blocks) => {
    expect(outcomeOf(withRecords(save, ...blocks))).toBe(refused)
  })
})

describe('effects of a hit', () => {
  // A timed condition on a hit has no plan in any shape, so records are not what decides it.
  it.each([
    ['one record with damage and a condition', [round(damage, prone)]],
    ['damage and a condition in two records', [single(damage), round(prone)]],
    ['two conditions of different durations', [round(prone), minute(poisoned)]]
  ])('refuses %s', (_, blocks) => {
    expect(outcomeOf(withRecords(guidingBolt.effects![0]!, ...blocks))).toBe(refused)
  })

  it('compiles the two On Hit records of Guiding Bolt as the SRD authors it', () => {
    expect(outcomeOf(guidingBolt.effects![0]!)).toBe('compiles')
  })
})

import { describe, expect, it } from 'vitest'
import type { ServerCompletedRuleExecutionDto } from '@artificer-toolkit/schema/shared/rulesExecution'
import { compileEffect } from '@artificer-toolkit/shared/compilers'
import type { SpellAuthored } from '@artificer-toolkit/shared/subjects/authored'
import { SRD_OPTIONAL_COMBAT_DEFINITIONS } from '@artificer-toolkit/source-data/srd/optionalCombat.js'
import { blink } from '@artificer-toolkit/source-data/srd/spells/blink.js'
import { hypnoticPattern } from '@artificer-toolkit/source-data/srd/spells/hypnotic-pattern.js'
import { invisibility } from '@artificer-toolkit/source-data/srd/spells/invisibility.js'
import { regenerate } from '@artificer-toolkit/source-data/srd/spells/regenerate.js'
import { SRD_CONDITION_TYPES } from '@artificer-toolkit/source-data/srd/vocabulary.js'

import { prepareEncounterActionEffectPlans } from '../encounterActionEffectPlans.js'
import { dnd5eCharacterRuleActionSystemAdapter } from '../systems/dnd5e/effectActionCompiler.js'
import {
  ACTION_EFFECT_ID,
  characterActionDescriptor
} from '../testing/characterActionDescriptor.js'
import { ENCOUNTER_ID, testUuid } from '../testing/dnd5eSrdEncounter.js'
import { plannedTimedCondition } from '../testing/plannedTimedCondition.js'

/**
 * RULES-7: an effect that only lasts, made on the turn of the actor whose turn ends count it, is
 * counted from that actor's next end of turn, so the end of the turn it is made in takes none of its
 * duration. An effect whose result comes at the end of each counted turn keeps its authored count.
 */

const CASTER_ID = testUuid(0x7a01)
const ALLY_ID = testUuid(0x7a02)

type Result = Extract<
  NonNullable<SpellAuthored['effects']>[number]['paths'][number],
  { selectionKind: 'FIXED' }
>['results'][number]

/** The spell with every result block of its fixed paths rewritten by `rewrite`, as an author would from core options. */
function authored(spell: SpellAuthored, rewrite: (result: Result) => Result): SpellAuthored {
  return {
    ...spell,
    effects: (spell.effects ?? []).map((effect) => ({
      ...effect,
      paths: effect.paths.map((path) =>
        path.selectionKind === 'FIXED' ? { ...path, results: path.results.map(rewrite) } : path
      )
    }))
  } as SpellAuthored
}

/** The turns the real planner counts for the spell's effect on `holder`, cast on `turnOf`'s turn. */
function countedTurns(spell: SpellAuthored, holder: string, turnOf: string | null) {
  return plannedTimedCondition({
    encounterId: ENCOUNTER_ID,
    sourceActorId: CASTER_ID,
    holderActorId: holder,
    spell,
    lifetimeScope: 'ENCOUNTER',
    currentActorId: turnOf
  }).lifecycle.remainingTicks
}

describe('an effect that lasts, made on the turn of the actor that counts it (RULES-7)', () => {
  it('lasts its full hour on a caster who turns itself invisible on its own turn', () => {
    expect(countedTurns(invisibility, CASTER_ID, CASTER_ID)).toBe(601)
  })

  it('counts an ally the caster turns invisible from the ally’s own next end of turn', () => {
    expect(countedTurns(invisibility, ALLY_ID, CASTER_ID)).toBe(600)
  })

  it('gains nothing on a caster who turns itself invisible off its turn', () => {
    expect(countedTurns(invisibility, CASTER_ID, ALLY_ID)).toBe(600)
    expect(countedTurns(invisibility, CASTER_ID, null)).toBe(600)
  })

  it('does not end on the turn it lands when it lands on its holder’s own turn', () => {
    const untilEndOfNextTurn = authored(invisibility, (result) => ({
      ...result,
      duration: { ...result.duration!, durationKind: 'ROUND', amount: 1 }
    }))
    // A readied spell or a reaction lands on the ally during the ally's turn.
    expect(countedTurns(untilEndOfNextTurn, ALLY_ID, ALLY_ID)).toBe(2)
    expect(countedTurns(untilEndOfNextTurn, ALLY_ID, CASTER_ID)).toBe(1)
  })

  it('lasts its full minute on a caster inside its own Hypnotic Pattern', () => {
    expect(countedTurns(hypnoticPattern, CASTER_ID, CASTER_ID)).toBe(11)
    expect(countedTurns(hypnoticPattern, ALLY_ID, CASTER_ID)).toBe(10)
  })

  it('ends a condition authored for the turn at the end of the turn it is made in', () => {
    const forTheTurn = authored(invisibility, (result) => ({
      ...result,
      duration: { ...result.duration!, durationKind: 'TURN', amount: 1 }
    }))
    expect(countedTurns(forTheTurn, CASTER_ID, CASTER_ID)).toBe(1)
  })
})

describe('an effect whose result comes each turn, made on its holder’s own turn (RULES-7)', () => {
  it('rolls Blink at the end of each of the minute’s ten turns', () => {
    expect(countedTurns(blink, CASTER_ID, CASTER_ID)).toBe(10)
  })

  it('heals with Regenerate at the start of each of the hour’s 600 turns', () => {
    expect(countedTurns(regenerate, CASTER_ID, CASTER_ID)).toBe(600)
  })

  it('gives an authored end-of-turn heal at the end of each of the hour’s 600 turns', () => {
    const eachTurnEnd = authored(regenerate, (result) =>
      result.lifecycle?.recurringKind
        ? { ...result, lifecycle: { recurringKind: 'END_OF_TURN' } }
        : result
    )
    expect(countedTurns(eachTurnEnd, CASTER_ID, CASTER_ID)).toBe(600)
  })
})

describe('System Shock’s rows that last until the end of the holder’s next turn (RULES-7)', () => {
  const shock = SRD_OPTIONAL_COMBAT_DEFINITIONS.flatMap(
    ({ document }) => document.raisedEffects ?? []
  )[0]
  if (!shock) throw new Error('The SRD seed raises no System Shock.')
  const action = {
    ...characterActionDescriptor(compileEffect({ ...shock, id: ACTION_EFFECT_ID })),
    conditionDefinitionIds: SRD_CONDITION_TYPES.map(({ id }) => id).sort()
  }
  const published = dnd5eCharacterRuleActionSystemAdapter.compile({ action })
  const timedRows = (
    dnd5eCharacterRuleActionSystemAdapter.activeEffectPlans?.({ action, published }) ?? []
  ).filter(({ initialRemaining }) => initialRemaining !== null)
  const execution = {
    status: 'COMPLETE',
    outputs: {},
    evidence: {
      source: {
        definitionId: published.id,
        gameSystemId: published.gameSystemId,
        definitionFamilyKey: published.definitionFamilyKey,
        checksum: published.checksum
      },
      capabilityContractVersion: 1,
      facts: {},
      trace: [],
      outputs: {}
    }
  } satisfies ServerCompletedRuleExecutionDto
  const counted = (plan: (typeof timedRows)[number], turnOf: string) =>
    prepareEncounterActionEffectPlans({
      encounterId: ENCOUNTER_ID,
      occurrenceId: testUuid(0x7a10),
      commandId: testUuid(0x7a11),
      sourceActorId: CASTER_ID,
      sourceLabel: 'System Shock',
      sourceHidden: false,
      currentActorId: turnOf,
      target: {
        actorId: CASTER_ID,
        conditionIds: [],
        effectiveSize: 'MEDIUM',
        lifetimeScope: 'ENCOUNTER',
        activeEffects: []
      },
      activeEffectsByActorId: new Map(),
      activeEffectPlan: plan,
      published,
      execution,
      d20: null,
      applications: []
    }).recurringEffect?.lifecycle.remainingTicks

  it('end at the end of the holder’s next turn, shocked on another’s turn or on its own', () => {
    // Rows 4-5, 6-7 and 8-10: stunned, and the two grants.
    expect(timedRows).toHaveLength(3)
    for (const plan of timedRows) {
      expect(plan).toMatchObject({ tickAnchor: 'SOURCE', recurrenceStage: 'END_OF_TURN' })
      expect(counted(plan, ALLY_ID)).toBe(1)
      expect(counted(plan, CASTER_ID)).toBe(2)
    }
  })
})

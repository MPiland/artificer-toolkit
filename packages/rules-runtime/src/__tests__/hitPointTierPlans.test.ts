import { describe, expect, it } from 'vitest'

import { divineWord } from '@artificer-toolkit/source-data/srd/spells/divine-word.js'

import type { CharacterRuleActionActiveEffectPlan } from '../characterRuleActionSystemAdapter.js'
import { dnd5eCharacterRuleActionSystemAdapter } from '../systems/dnd5e/effectActionCompiler.js'
import { selectResultTierPlans } from '../resultTiers.js'
import { compiledTestSpellCast } from '../testing/plannedTimedCondition.js'

/**
 * A cast of Divine Word compiled by the real entry-point compiler and graph compile. `planOverride`
 * replaces the plans the adapter derives, to prove the compiler's tier rules.
 */
function compiledTieredCast(
  planOverride?: (
    plans: readonly CharacterRuleActionActiveEffectPlan[]
  ) => CharacterRuleActionActiveEffectPlan[]
) {
  const spell = divineWord
  return compiledTestSpellCast({
    spell,
    adapter: {
      ...dnd5eCharacterRuleActionSystemAdapter,
      activeEffectPlans: (input) => {
        const plans = dnd5eCharacterRuleActionSystemAdapter.activeEffectPlans?.(input) ?? []
        return planOverride ? planOverride(plans) : plans
      }
    },
    cast: {
      sequence: 0,
      candidateId: `CLASS:class-${spell.id}:${spell.id}:level:7`,
      spellId: spell.id,
      source: { spellId: spell.id, sourceKind: 'CLASS', sourceInstanceId: `class-${spell.id}` },
      spellLevel: 7,
      castMode: 'SPELL_SLOT',
      castLevel: 7,
      baseEntry: true,
      resourceOwnerKey: null,
      slotPoolCode: null
    },
    decision: { status: 'AVAILABLE', reasonCode: 'SPELL_SLOT_REMAINING', slotKey: 'STANDARD:7' }
  })
}

describe('hit point tiered active-effect plans (SPELLS-4.T2i4a, Divine Word SPELLS-4.T2i4b2)', () => {
  const { compilation } = compiledTieredCast().entry
  const plans = compilation.activeEffectPlans

  it('plans one active effect per timed tier, each carrying its ceiling and its own duration', () => {
    expect(plans.map((plan) => [plan.hitPointTier?.atMost, plan.initialRemaining]).sort()).toEqual([
      [30, 600],
      [40, 100],
      [50, 10]
    ])
  })

  it.each([
    [30, 30],
    [31, 40],
    [40, 40],
    [41, 50],
    [50, 50]
  ])('chooses the %i hit point target the %i ceiling plan', (hitPoints, atMost) => {
    expect(
      selectResultTierPlans({ hitPointTiers: [20, 30, 40, 50] }, plans, {
        currentHitPoints: hitPoints
      }).map((plan) => plan.hitPointTier?.atMost)
    ).toEqual([atMost])
  })

  it('chooses no plan for a target above every ceiling', () => {
    expect(
      selectResultTierPlans({ hitPointTiers: [20, 30, 40, 50] }, plans, { currentHitPoints: 51 })
    ).toEqual([])
  })

  it('compiles the tiers to one plan each, with no plan that serves every target', () => {
    expect(compilation.activeEffectPlans.filter((plan) => !plan.hitPointTier)).toEqual([])
    expect(compilation.activeEffectPlans.map((plan) => plan.hitPointTier?.atMost).sort()).toEqual([
      30, 40, 50
    ])
  })

  // Plans that hold the same condition may meet in one outcome (RULES-6.T1c): each ends on its own,
  // and the condition stays until the last of them does.
  it('compiles several plans for one tier, and gives its target them all', () => {
    const together = compiledTieredCast((tiered) =>
      tiered.map((plan) => ({ ...plan, hitPointTier: { atMost: 30 } }))
    ).entry.compilation.activeEffectPlans
    expect(
      selectResultTierPlans({ hitPointTiers: [20, 30, 40, 50] }, together, {
        currentHitPoints: 30
      }).map((plan) => plan.initialRemaining)
    ).toEqual(plans.map((plan) => plan.initialRemaining))
    expect(
      selectResultTierPlans({ hitPointTiers: [20, 30, 40, 50] }, together, { currentHitPoints: 40 })
    ).toEqual([])
  })

  it('compiles a tiered plan beside a plan that serves every target', () => {
    const [first, ...rest] = plans
    const beside = compiledTieredCast(([tiered, ...others]) => [
      ...(tiered ? [{ ...tiered, hitPointTier: undefined }] : []),
      ...others
    ]).entry.compilation.activeEffectPlans
    expect(
      selectResultTierPlans({ hitPointTiers: [20, 30, 40, 50] }, beside, {
        currentHitPoints: 51
      }).map((plan) => plan.initialRemaining)
    ).toEqual([first?.initialRemaining])
    expect(beside.map((plan) => plan.hitPointTier?.atMost)).toEqual([
      undefined,
      ...rest.map((plan) => plan.hitPointTier?.atMost)
    ])
  })
})

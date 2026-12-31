import { DND5E_ACTIVE_EFFECT_SAVE_ABILITY_DEFINITION_FACT_KEY } from '@artificer-toolkit/schema/systems/dnd5e/schemaExtension'
import { describe, expect, it } from 'vitest'

import { compileEffect } from '@artificer-toolkit/shared/compilers'
import type { EffectAuthored } from '@artificer-toolkit/shared/authored'
import {
  ACTIVATION_CODE,
  EFFECT_KIND,
  MEASUREMENT_UNIT_CODE,
  PATH_CODE,
  PATH_GROUP_TYPE,
  RANGE_KIND,
  TARGET_DISPOSITION_KIND,
  TARGET_SELECTION_KIND,
  TRIGGER
} from '@artificer-toolkit/shared/core'
import { SRD_BASIC_ACTION_IDS } from '@artificer-toolkit/source-data/srd/basicActions.js'
import {
  SRD_ABILITY_DEFINITION_IDS,
  SRD_CONDITION_TYPES,
  SRD_DAMAGE_TYPES
} from '@artificer-toolkit/source-data/srd/vocabulary.js'

import {
  dnd5eCharacterRuleActionSystemAdapter,
  relationshipPlan
} from '../systems/dnd5e/effectActionCompiler.js'
import { DND5E_SAVE_DC_FACT_KEY } from '../systems/dnd5e/effectActionContracts.js'
import { repeatSaveEffectPlan } from '../systems/dnd5e/effectActionRepeatSavePlan.js'
import {
  dnd5eLifetime,
  holdsEntryLifetime,
  holdsWholeGraph,
  type Dnd5eLifetime,
  type Dnd5eLifetimeCandidates
} from '../systems/dnd5e/effectActionLifetimeAspect.js'
import {
  ACTION_EFFECT_ID,
  characterActionDescriptor
} from '../testing/characterActionDescriptor.js'
import { catalogueBasicActionEffect } from '../testing/concealmentFixture.js'
import { srdCondition, testUuid } from '../testing/dnd5eSrdEncounter.js'

const FIRE_ID = SRD_DAMAGE_TYPES.find(({ code }) => code === 'FIRE')?.id ?? ''
const MAINTAINED_CONCEALMENT =
  'D&D concealment cannot be maintained: its check settles it with no maintenance link.'
const ONE_RESULT =
  'D&D Effect action must have one fixed direct result without lifecycle overrides.'
const UNCOUNTED_RECURRENCE =
  'D&D recurring results need a duration counted in turns, at most an encounter can hold.'
const ONE_RECURRENCE = 'D&D tests hold one result that repeats each turn.'
const TEN_ROUNDS = { duration: { id: testUuid(0x1c01), durationKind: 'ROUND', amount: 10 } }
const EACH_TURN_END = { lifecycle: { recurringKind: 'END_OF_TURN' } }

/** No plan the compiler builds holds the action: the aspect's own plans decide. */
const NO_COMPILER_PLAN: Dnd5eLifetimeCandidates = {
  sequential: () => null,
  attachedObject: () => null,
  repeatSave: () => null,
  timed: () => null,
  relationship: () => null
}

/** An action authored from core options: `outcome` on `pathCode` of one result block `block` extends. */
function authoredAction(
  trigger: Record<string, unknown>,
  pathCode: string,
  outcome: Record<string, unknown>,
  block: Record<string, unknown> = {},
  furtherBlocks: readonly Record<string, unknown>[] = []
): EffectAuthored {
  return {
    id: ACTION_EFFECT_ID,
    order: 1,
    invocation: {
      kind: 'ACTION',
      activation: { code: ACTIVATION_CODE.ACTION, amount: 1 },
      range: {
        id: testUuid(0x1c02),
        rangeKind: RANGE_KIND.DISTANCE,
        amount: 30,
        unit: MEASUREMENT_UNIT_CODE.FEET
      },
      targeting: {
        selectionKind: TARGET_SELECTION_KIND.SINGLE_TARGET,
        dispositionKind: TARGET_DISPOSITION_KIND.ANY
      },
      ...trigger
    },
    paths: [
      {
        id: testUuid(0x1c03),
        order: 1,
        pathCode,
        groupType: PATH_GROUP_TYPE.SINGLE,
        originKind: 'SOURCE',
        selectionKind: 'FIXED',
        results: [
          { id: testUuid(0x1c04), order: 1, resultKind: 'SINGLE', outcomes: [outcome], ...block },
          ...furtherBlocks.map((further, index) => ({
            id: testUuid(0x1c10 + index),
            order: index + 2,
            resultKind: 'SINGLE',
            ...further
          }))
        ]
      }
    ]
  } as EffectAuthored
}

const SAVING_THROW = {
  triggerCode: TRIGGER.SAVING_THROW,
  savingThrow: {
    id: testUuid(0x1c05),
    dcMethod: 'FIXED_DC',
    abilityDefinitionId: SRD_ABILITY_DEFINITION_IDS.DEXTERITY,
    baseDc: 13
  }
}
const THREE_FIRE = {
  id: testUuid(0x1c06),
  effectKind: EFFECT_KIND.DAMAGE,
  damageTypeId: FIRE_ID,
  valueKind: 'FIXED',
  scalingKind: 'NONE',
  amount: 3
}

/** The action as discovery pins it: its save's ability and the System's conditions. */
function pinned(compiled: ReturnType<typeof compileEffect>) {
  return {
    ...characterActionDescriptor(compiled),
    savingThrowAbilityDefinitionId: SRD_ABILITY_DEFINITION_IDS.DEXTERITY,
    conditionDefinitionIds: SRD_CONDITION_TYPES.map(({ id }) => id)
  }
}

/** A failed save that burns again at the end of each of the target's turns for 10 rounds. */
const burning = pinned(
  compileEffect(
    authoredAction(SAVING_THROW, PATH_CODE.ON_SAVE_FAIL, THREE_FIRE, {
      ...TEN_ROUNDS,
      ...EACH_TURN_END
    })
  )
)
const hide = catalogueBasicActionEffect(SRD_BASIC_ACTION_IDS.HIDE)
const grappleEffect = catalogueBasicActionEffect(SRD_BASIC_ACTION_IDS.GRAPPLE)
const grapple = pinned(compileEffect(grappleEffect))
const [grappleHold] = grappleEffect.paths.flatMap((path) =>
  path.selectionKind === 'FIXED' ? path.results[0].outcomes : []
)

function lasting(lifetime: Dnd5eLifetime | null) {
  if (!lifetime) throw new Error('Expected the action to hold a lifetime.')
  return lifetime
}

/** The burn's recurring plan, as the aspect builds it when no compiler plan holds the action. */
function burningPlan() {
  return lasting(dnd5eLifetime(burning, NO_COMPILER_PLAN)).plan
}

describe('the lifetime aspect chooses one plan for what an action leaves behind (QUALITY-15.T1c)', () => {
  it('holds a failed save that recurs each turn in a recurring plan frozen as its failure node', () => {
    const { kind, plan } = lasting(dnd5eLifetime(burning, NO_COMPILER_PLAN))
    expect(kind).toBe('RECURRING')
    expect(plan).toMatchObject({
      frozenGraphNodeId: 'proposal-on_save_fail',
      recurrenceStage: 'END_OF_TURN',
      initialRemaining: 10,
      maintenance: null
    })
  })

  // RULES-6.T1d (d): a recurrence timed in minutes was dropped, and its result fired once.
  it.each([
    { name: 'a minute', durationKind: 'MINUTE', amount: 1, turns: 10 },
    { name: 'three turns', durationKind: 'TURN', amount: 3, turns: 3 },
    { name: 'an hour', durationKind: 'HOUR', amount: 1, turns: 600 }
  ])(
    'holds a recurrence that lasts $name for its $turns turns',
    ({ durationKind, amount, turns }) => {
      for (const [trigger, pathCode] of [
        [SAVING_THROW, PATH_CODE.ON_SAVE_FAIL],
        [{ triggerCode: TRIGGER.ACTIVATED }, PATH_CODE.ON_USE]
      ] as const) {
        const action = pinned(
          compileEffect(
            authoredAction(trigger, pathCode, THREE_FIRE, {
              duration: { id: testUuid(0x1c01), durationKind, amount },
              ...EACH_TURN_END
            })
          )
        )
        expect(lasting(dnd5eLifetime(action, NO_COMPILER_PLAN))).toMatchObject({
          kind: 'RECURRING',
          plan: { recurrenceStage: 'END_OF_TURN', initialRemaining: turns }
        })
      }
    }
  )

  it.each([
    { name: 'has no duration', block: {} },
    {
      name: 'outlasts what an encounter counts',
      block: { duration: { id: testUuid(0x1c01), durationKind: 'DAY', amount: 30 } }
    },
    {
      name: 'lasts until dispelled',
      block: { duration: { id: testUuid(0x1c01), durationKind: 'UNTIL_DISPELLED' } }
    }
  ])('refuses a recurrence that $name, which would fire once and stop', ({ block }) => {
    const action = pinned(
      compileEffect(
        authoredAction(SAVING_THROW, PATH_CODE.ON_SAVE_FAIL, THREE_FIRE, {
          ...block,
          ...EACH_TURN_END
        })
      )
    )
    expect(() => dnd5eLifetime(action, NO_COMPILER_PLAN)).toThrow(UNCOUNTED_RECURRENCE)
  })

  it('holds a Hide in an unmaintained concealment, and nothing for an instant result', () => {
    const { kind, plan } = lasting(
      dnd5eLifetime(characterActionDescriptor(compileEffect(hide)), NO_COMPILER_PLAN)
    )
    expect(kind).toBe('CONCEALMENT')
    expect(plan).toMatchObject({ frozenGraphNodeId: 'conceal', maintenance: null })
    const instant = characterActionDescriptor(
      compileEffect(authoredAction(SAVING_THROW, PATH_CODE.ON_SAVE_FAIL, THREE_FIRE))
    )
    expect(dnd5eLifetime(instant, NO_COMPILER_PLAN)).toBeNull()
  })

  it('prefers a repeated save to a duration, and asks for no duration once it has one', () => {
    const repeat = burningPlan()
    const lifetime = dnd5eLifetime(burning, {
      ...NO_COMPILER_PLAN,
      repeatSave: () => repeat,
      timed: () => {
        throw new Error('A repeated save leaves no duration to plan.')
      }
    })
    expect(lifetime?.kind).toBe('REPEAT_SAVE')
  })

  it('prefers a plan the compiler builds to a recurrence of the same result', () => {
    const timed = burningPlan()
    expect(dnd5eLifetime(burning, { ...NO_COMPILER_PLAN, timed: () => timed })?.kind).toBe('TIMED')
  })

  it('holds a relationship in its own graph, and refuses a save or duration plan beside it', () => {
    const hold = relationshipPlan(grapple)
    const relationshipOnly = { ...NO_COMPILER_PLAN, relationship: () => hold }
    const { kind, plan } = lasting(dnd5eLifetime(grapple, relationshipOnly))
    expect(kind).toBe('RELATIONSHIP')
    expect(plan).toBe(hold)
    const timed = burningPlan()
    for (const beside of [{ timed: () => timed }, { repeatSave: () => timed }])
      expect(() => dnd5eLifetime(grapple, { ...relationshipOnly, ...beside })).toThrow(
        'D&D relationship cannot share an action with another lasting effect.'
      )
  })

  it('holds an entry lifetime in every plan but a relationship, whose hold ends on its own release', () => {
    const plan = burningPlan()
    const hold = relationshipPlan(grapple)
    if (!hold) throw new Error('Expected Grapple to hold its target.')
    expect(holdsEntryLifetime(null)).toBe(false)
    expect(holdsEntryLifetime({ kind: 'RELATIONSHIP', plan: hold })).toBe(false)
    for (const kind of ['REPEAT_SAVE', 'TIMED', 'RECURRING', 'CONCEALMENT'] as const)
      expect(holdsEntryLifetime({ kind, plan })).toBe(true)
  })

  it('holds a recurrence, or a hold that is the only result, as one graph, and nothing else', () => {
    const plan = burningPlan()
    const hold = relationshipPlan(grapple)
    if (!hold) throw new Error('Expected Grapple to hold its target.')
    expect(holdsWholeGraph(burning, { kind: 'RECURRING', plan })).toBe(true)
    expect(holdsWholeGraph(grapple, { kind: 'RELATIONSHIP', plan: hold })).toBe(true)
    expect(holdsWholeGraph(burning, { kind: 'RELATIONSHIP', plan: hold })).toBe(false)
    expect(holdsWholeGraph(burning, { kind: 'TIMED', plan })).toBe(false)
    expect(holdsWholeGraph(burning, null)).toBe(false)
  })
})

describe('the compiler holds lifetimes by the aspect (QUALITY-15.T1c admissions)', () => {
  const plainHide = characterActionDescriptor(compileEffect(hide))
  const published = dnd5eCharacterRuleActionSystemAdapter.compile({ action: plainHide })

  it('plans a Hide as a concealment with no maintenance link', () => {
    const [plan] =
      dnd5eCharacterRuleActionSystemAdapter.activeEffectPlans?.({ action: plainHide, published }) ??
      []
    expect(plan?.concealmentContribution).toBeDefined()
    expect(plan?.maintenance).toBeNull()
  })

  it('refuses a Hide under Concentration, whose check would settle the concealment unmaintained', () => {
    const action = characterActionDescriptor({
      ...compileEffect(hide),
      requiresConcentration: true
    })
    expect(() =>
      dnd5eCharacterRuleActionSystemAdapter.activeEffectPlans?.({ action, published })
    ).toThrow(MAINTAINED_CONCEALMENT)
    expect(() => dnd5eCharacterRuleActionSystemAdapter.compile({ action })).toThrow(
      MAINTAINED_CONCEALMENT
    )
  })

  // RULES-6.T1d (c): the second recurrence was left unbound, and planning the action threw.
  it('refuses a second result of one test that fires again each turn, with a reason', () => {
    const recurs = (id: number, label: string, rounds: number) => ({
      outcomes: [
        { id: testUuid(id), effectKind: EFFECT_KIND.CONDITION, conditionId: srdCondition(label) }
      ],
      duration: { id: testUuid(id + 1), durationKind: 'ROUND', amount: rounds },
      ...EACH_TURN_END
    })
    const [first, second] = [recurs(0x1c20, 'Frightened', 10), recurs(0x1c30, 'Poisoned', 2)]
    const failedSave = (furtherBlocks: Record<string, unknown>[]) => {
      const { outcomes, ...block } = first
      return pinned(
        compileEffect(
          authoredAction(SAVING_THROW, PATH_CODE.ON_SAVE_FAIL, outcomes[0]!, block, furtherBlocks)
        )
      )
    }
    const { compile, activeEffectPlans } = dnd5eCharacterRuleActionSystemAdapter

    expect(() => compile({ action: failedSave([second]) })).toThrow(ONE_RECURRENCE)
    // One recurrence beside a condition that only lasts stays two plans.
    const { lifecycle: _lifecycle, ...lasts } = second
    const action = failedSave([lasts])
    expect(activeEffectPlans?.({ action, published: compile({ action }) })).toHaveLength(2)
  })

  it('refuses a used hold whose result block authors a recurrence its relationship plan drops', () => {
    if (!grappleHold) throw new Error('Grapple holds no relationship.')
    const held = (block: Record<string, unknown>) =>
      pinned(
        compileEffect(
          authoredAction({ triggerCode: TRIGGER.ACTIVATED }, PATH_CODE.ON_USE, grappleHold, block)
        )
      )
    expect(() => dnd5eCharacterRuleActionSystemAdapter.compile({ action: held({}) })).not.toThrow()
    expect(() =>
      dnd5eCharacterRuleActionSystemAdapter.compile({
        action: held({ ...TEN_ROUNDS, ...EACH_TURN_END })
      })
    ).toThrow(ONE_RESULT)
  })
})

describe('a save repeated against a derived DC, 8 + bonuses (RULES-7)', () => {
  const { compile, activeEffectPlans } = dnd5eCharacterRuleActionSystemAdapter
  /** "DC 8 + your proficiency bonus + your Constitution modifier", or with `more`, 2 higher. */
  const derivedSave = (seed: number, ability: 'DEXTERITY' | 'WISDOM', more = false) => ({
    id: testUuid(seed),
    dcMethod: 'DERIVED_DC',
    abilityDefinitionId: SRD_ABILITY_DEFINITION_IDS[ability],
    baseDc: 8,
    bonuses: [
      { id: testUuid(seed + 1), bonusKind: 'PROFICIENCY_BONUS' },
      {
        id: testUuid(seed + 2),
        bonusKind: 'ABILITY_MODIFIER',
        abilityDefinitionId: SRD_ABILITY_DEFINITION_IDS.CONSTITUTION
      },
      ...(more ? [{ id: testUuid(seed + 3), bonusKind: 'STATIC_BONUS', amount: 2 }] : [])
    ]
  })
  const DERIVED_SAVING_THROW = {
    triggerCode: TRIGGER.SAVING_THROW,
    savingThrow: derivedSave(0x1c40, 'DEXTERITY')
  }
  const plansOf = (action: ReturnType<typeof pinned>) =>
    activeEffectPlans?.({ action, published: compile({ action }) }) ?? []
  /** The DC is the use's to settle: the plan names the fact and holds no DC of its own. */
  const FROZEN_AT_USE = { castSaveDcFactKey: DND5E_SAVE_DC_FACT_KEY }

  it('holds the action’s own recurring save for the DC its use settles', () => {
    const [plan, ...others] = plansOf(
      pinned(
        compileEffect(
          authoredAction(DERIVED_SAVING_THROW, PATH_CODE.ON_SAVE_FAIL, THREE_FIRE, {
            ...TEN_ROUNDS,
            ...EACH_TURN_END
          })
        )
      )
    )
    expect(others).toEqual([])
    expect(plan).toMatchObject({ ...FROZEN_AT_USE, frozenGraphNodeId: 'proposal-on_save_fail' })
    expect(plan?.adapterFacts).not.toHaveProperty(DND5E_SAVE_DC_FACT_KEY)
  })

  /** A failed save paralyses for a minute; the target saves again at the end of each of its turns. */
  const held = (repeat: ReturnType<typeof derivedSave>) =>
    pinned(
      compileEffect(
        authoredAction(DERIVED_SAVING_THROW, PATH_CODE.ON_SAVE_FAIL, THREE_FIRE, {
          resultKind: 'SEQUENCE',
          duration: { id: testUuid(0x1c50), durationKind: 'MINUTE', amount: 1 },
          outcomes: [
            {
              id: testUuid(0x1c51),
              effectKind: EFFECT_KIND.CONDITION,
              conditionId: srdCondition('Paralyzed')
            },
            {
              id: testUuid(0x1c52),
              effectKind: EFFECT_KIND.FOLLOW_UP_SAVE,
              timing: 'TARGET_TURN_END',
              savingThrow: repeat,
              attempts: { kind: 'ONCE', repeatOnFailure: true },
              onSuccess: { kind: 'END' },
              onFailure: { kind: 'CONTINUE' }
            }
          ]
        })
      )
    )

  it('holds a failed save’s repeat for that DC, whichever ability the repeat is made with', () => {
    for (const ability of ['DEXTERITY', 'WISDOM'] as const) {
      const [plan, ...others] = plansOf(held(derivedSave(0x1c60, ability)))
      expect(others).toEqual([])
      expect(plan).toMatchObject({ ...FROZEN_AT_USE, frozenGraphNodeId: 'repeat-save-test' })
      expect(plan?.adapterFacts).toMatchObject({
        [DND5E_ACTIVE_EFFECT_SAVE_ABILITY_DEFINITION_FACT_KEY]: SRD_ABILITY_DEFINITION_IDS[ability]
      })
      expect(plan?.adapterFacts).not.toHaveProperty(DND5E_SAVE_DC_FACT_KEY)
    }
  })

  it('holds no repeat against a derived DC the action’s use does not settle', () => {
    const settled = held(derivedSave(0x1c60, 'DEXTERITY'))
    expect(repeatSaveEffectPlan(settled, settled.compiledEffect.entries)).not.toBeNull()
    const higher = held(derivedSave(0x1c60, 'DEXTERITY', true))
    expect(repeatSaveEffectPlan(higher, higher.compiledEffect.entries)).toBeNull()
  })
})

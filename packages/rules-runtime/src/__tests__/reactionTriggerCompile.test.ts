import { describe, expect, it } from 'vitest'

import { compileEffect, spellEffectsAsCast } from '@artificer-toolkit/shared/compilers'
import type {
  EffectAuthored,
  ReactionTriggerBindingAuthored
} from '@artificer-toolkit/shared/authored'
import {
  ACTIVATION_CODE,
  MEASUREMENT_UNIT_CODE,
  PATH_CODE,
  RANGE_KIND,
  TARGET_DISPOSITION_KIND,
  TARGET_SELECTION_KIND,
  TRIGGER
} from '@artificer-toolkit/shared/core'
import { BARDIC_INSPIRATION_CHARGE_ID } from '@artificer-toolkit/source-data/srd/classes/bard.js'
import { cuttingWordsReaction } from '@artificer-toolkit/source-data/srd/classes/college-of-lore.js'
import { hunterConclave } from '@artificer-toolkit/source-data/srd/classes/hunter.js'
import { protectionReactionEffect } from '@artificer-toolkit/source-data/srd/classes/mechanics.js'
import { counterspell } from '@artificer-toolkit/source-data/srd/spells/counterspell.js'
import { fireBolt } from '@artificer-toolkit/source-data/srd/spells/fire-bolt.js'
import { hellishRebuke } from '@artificer-toolkit/source-data/srd/spells/hellish-rebuke.js'
import { shield } from '@artificer-toolkit/source-data/srd/spells/shield.js'
import { SRD_ABILITY_DEFINITION_IDS } from '@artificer-toolkit/source-data/srd/vocabulary.js'

import { CharacterRuleActionUnsupportedCompilationError } from '../characterRuleActionSystemAdapter.js'
import { buildCompiledActionCompilerSource } from '../encounterActionEntryPointCompiler.js'
import { dnd5eCharacterRuleActionSystemAdapter } from '../systems/dnd5e/effectActionCompiler.js'
import { absorbElementsSpell } from '../testing/absorbElementsSpell.js'
import {
  ACTION_EFFECT_ID,
  characterActionDescriptor
} from '../testing/characterActionDescriptor.js'

const MODIFIER_GRANT_OPERATION_KEY = 'dnd5e.modifier-grant-proposal'
const CANCEL_TRIGGERING_EVENT_OPERATION_KEY = 'dnd5e.cancel-triggering-event-proposal'
const SUBTRACT_FROM_TRIGGERING_ROLL_OPERATION_KEY = 'dnd5e.subtract-from-triggering-roll-proposal'
const IMPOSE_ROLL_MODE_ON_TRIGGERING_ROLL_OPERATION_KEY =
  'dnd5e.impose-roll-mode-on-triggering-roll-proposal'
const MANUAL_ADJUDICATION_OPERATION_KEY = 'dnd5e.manual-adjudication-proposal'

/** Every operation key the compiled output names, wherever it nests. */
function operationKeys(value: unknown): string[] {
  if (typeof value !== 'object' || value === null) return []
  const own =
    'operation' in value &&
    typeof value.operation === 'object' &&
    value.operation !== null &&
    'key' in value.operation &&
    typeof value.operation.key === 'string'
      ? [value.operation.key]
      : []
  return [...own, ...Object.values(value).flatMap(operationKeys)]
}

function shieldEffect(): EffectAuthored {
  const effect = spellEffectsAsCast(shield)[0]
  if (!effect) throw new Error('Shield has no authored effect.')
  return { ...effect, id: ACTION_EFFECT_ID }
}

function compile(effect: EffectAuthored) {
  return dnd5eCharacterRuleActionSystemAdapter.compile({
    action: characterActionDescriptor(compileEffect(effect))
  })
}

describe('a reaction authored with the ATTACKED_SELF trigger compiles through the dnd5e adapter', () => {
  it('carries the real SRD Shield trigger onto its compiled invocation', () => {
    const { invocation } = compileEffect(shieldEffect())
    expect(invocation).toMatchObject({
      activation: { code: 'REACTION', amount: 1 },
      reactionTrigger: { kind: 'ATTACKED_SELF' }
    })
  })

  it('compiles the real SRD Shield, a self reaction, to the modifier grant proposal', () => {
    expect(operationKeys(compile(shieldEffect()))).toContain(MODIFIER_GRANT_OPERATION_KEY)
  })

  it('refuses a REACTION activation that names no trigger as an unsupported action shape', () => {
    const effect = shieldEffect()
    const { reactionTrigger: _trigger, ...invocation } = effect.invocation as Record<
      string,
      unknown
    >
    expect(() => compile({ ...effect, invocation } as EffectAuthored)).toThrow(
      CharacterRuleActionUnsupportedCompilationError
    )
  })
})

describe('a reaction authored with the DAMAGE_TAKEN trigger compiles through the dnd5e adapter', () => {
  function absorbElementsEffect(): EffectAuthored {
    const [effect] = spellEffectsAsCast(absorbElementsSpell(['FIRE', 'COLD']))
    if (!effect) throw new Error('The fixture has no authored effect.')
    return { ...effect, id: ACTION_EFFECT_ID }
  }

  it('carries the chosen damage types onto the compiled invocation', () => {
    const { invocation } = compileEffect(absorbElementsEffect())
    expect(invocation).toMatchObject({
      activation: { code: 'REACTION', amount: 1 },
      reactionTrigger: {
        kind: 'DAMAGE_TAKEN',
        damageTypeIds: [expect.any(String), expect.any(String)]
      }
    })
  })

  it('compiles a user-authored Absorb Elements, cast with a slot, to the modifier grant proposal', () => {
    const cast = characterActionDescriptor(compileEffect(absorbElementsEffect()), 2)
    expect(
      operationKeys(dnd5eCharacterRuleActionSystemAdapter.compile({ action: cast }))
    ).toContain(MODIFIER_GRANT_OPERATION_KEY)
  })

  it('refuses the slot-scaled grant until a cast level has fixed its amount', () => {
    expect(() => compile(absorbElementsEffect())).toThrow(
      CharacterRuleActionUnsupportedCompilationError
    )
  })
})

describe('a reaction authored with the ATTACK_ROLL_BY_OTHER trigger compiles through the dnd5e adapter', () => {
  function cuttingWordsEffect(): EffectAuthored {
    return { ...cuttingWordsReaction, id: ACTION_EFFECT_ID }
  }

  it('carries the authored Cutting Words trigger, charge and restrictions onto its compiled invocation', () => {
    expect(compileEffect(cuttingWordsEffect()).invocation).toMatchObject({
      activation: { code: 'REACTION', amount: 1 },
      resourceUse: { chargeId: BARDIC_INSPIRATION_CHARGE_ID, cost: 1 },
      reactionTrigger: { kind: 'ATTACK_ROLL_BY_OTHER' },
      targeting: {
        targetRequirements: [
          { kind: 'SIGHT', direction: 'ACTOR_SEES_TARGET' },
          { kind: 'LACKS_CONDITION', conditionIds: [expect.any(String)] },
          { kind: 'NOT_IMMUNE_TO_CONDITION', conditionIds: [expect.any(String)] }
        ]
      }
    })
  })

  it('compiles the authored Cutting Words to the subtract-from-triggering-roll proposal', () => {
    expect(operationKeys(compile(cuttingWordsEffect()))).toContain(
      SUBTRACT_FROM_TRIGGERING_ROLL_OPERATION_KEY
    )
  })

  it('refuses the subtract outcome on a reaction to any other trigger', () => {
    const effect = cuttingWordsEffect()
    expect(() =>
      compile({
        ...effect,
        invocation: { ...effect.invocation, reactionTrigger: { kind: 'ATTACKED_SELF' } }
      } as EffectAuthored)
    ).toThrow(CharacterRuleActionUnsupportedCompilationError)
  })

  it('compiles a homebrew variant, a larger die, a shorter reach and fewer restrictions, the same way', () => {
    const homebrew = structuredClone(cuttingWordsEffect()) as unknown as {
      invocation: { range: { amount: number }; targeting: { targetRequirements: unknown[] } }
      paths: { results: { outcomes: { die: Record<string, unknown> }[] }[] }[]
    }
    homebrew.invocation.range.amount = 30
    homebrew.invocation.targeting.targetRequirements.splice(1)
    const outcome = homebrew.paths[0]!.results[0]!.outcomes[0]!
    outcome.die = { ...outcome.die, diceConfig: '1d8', diceScaling: undefined }
    expect(operationKeys(compile(homebrew as unknown as EffectAuthored))).toContain(
      SUBTRACT_FROM_TRIGGERING_ROLL_OPERATION_KEY
    )
  })
})

describe('a reaction authored with the ATTACK_ON_OTHER trigger (SPELLS-31.T4k1, D217)', () => {
  const id = (entry: number) => `7e57a000-0000-4000-8000-${entry.toString(16).padStart(12, '0')}`
  const protection = (): EffectAuthored =>
    protectionReactionEffect({
      effect: ACTION_EFFECT_ID,
      range: id(1),
      path: id(2),
      result: id(3),
      outcome: id(4)
    })

  it('carries the trigger and its predicates onto the compiled invocation', () => {
    expect(compileEffect(protection()).invocation).toMatchObject({
      activation: { code: 'REACTION', amount: 1 },
      reactionTrigger: {
        kind: 'ATTACK_ON_OTHER',
        requiresSight: true,
        targetWithin: { amount: 5, unit: 'FEET' },
        holderEquippedCategory: 'SHIELD'
      }
    })
  })

  it('compiles the real SRD Protection to the impose-roll-mode-on-triggering-roll proposal', () => {
    expect(operationKeys(compile(protection()))).toContain(
      IMPOSE_ROLL_MODE_ON_TRIGGERING_ROLL_OPERATION_KEY
    )
  })

  it('refuses the roll-mode outcome on a reaction to any other trigger', () => {
    const effect = protection()
    expect(() =>
      compile({
        ...effect,
        invocation: { ...effect.invocation, reactionTrigger: { kind: 'ATTACKED_SELF' } }
      } as EffectAuthored)
    ).toThrow(CharacterRuleActionUnsupportedCompilationError)
  })

  // QUALITY-8.T1b (D219): a homebrew reaction whose own save gates the outcome that resumes the
  // attack it answered.
  const savedProtection = (trigger: 'ATTACK_ON_OTHER' | 'ATTACKED_SELF'): EffectAuthored => {
    const effect = protection()
    const reactionTrigger: ReactionTriggerBindingAuthored =
      trigger === 'ATTACK_ON_OTHER'
        ? { kind: trigger, requiresSight: true, targetWithin: { amount: 5, unit: 'FEET' } }
        : { kind: trigger }
    return {
      ...effect,
      invocation: {
        kind: 'ACTION',
        triggerCode: TRIGGER.SAVING_THROW,
        savingThrow: {
          id: id(5),
          dcMethod: 'DERIVED_DC',
          abilityDefinitionId: SRD_ABILITY_DEFINITION_IDS.WISDOM,
          baseDc: 8,
          bonuses: [{ id: id(6), bonusKind: 'PROFICIENCY_BONUS', order: 1 }]
        },
        activation: { code: ACTIVATION_CODE.REACTION, amount: 1 },
        reactionTrigger,
        range: {
          id: id(1),
          rangeKind: RANGE_KIND.DISTANCE,
          amount: 30,
          unit: MEASUREMENT_UNIT_CODE.FEET
        },
        targeting: {
          selectionKind: TARGET_SELECTION_KIND.SINGLE_TARGET,
          dispositionKind: TARGET_DISPOSITION_KIND.ANY,
          self: 'WARN'
        }
      },
      paths: effect.paths.map((path) => ({ ...path, pathCode: PATH_CODE.ON_SAVE_FAIL }))
    }
  }
  const savePlan = (effect: EffectAuthored) => {
    const action = characterActionDescriptor(compileEffect(effect))
    return dnd5eCharacterRuleActionSystemAdapter.compileExecutionPlan?.({
      action,
      compilerSource: buildCompiledActionCompilerSource(action)
    })
  }

  it('compiles the roll-mode outcome behind the reaction’s own save, on the failed-save path', () => {
    const plan = savePlan(savedProtection('ATTACK_ON_OTHER'))
    if (plan?.kind !== 'TEST_OUTCOME') throw new Error('The reaction is not a test action.')
    expect(plan.outcomes.map(({ pathCode }) => pathCode)).toEqual(['ON_SAVE_FAIL'])
    const failed = dnd5eCharacterRuleActionSystemAdapter.specializeOutcomeTemplate?.({
      compilerSource: plan.compilerSource,
      testTemplate: plan.test,
      selectedPath: 'ON_SAVE_FAIL',
      facts: {},
      testRollMode: 'NORMAL'
    })
    expect(operationKeys(failed?.published)).toEqual([
      IMPOSE_ROLL_MODE_ON_TRIGGERING_ROLL_OPERATION_KEY
    ])
  })

  it('refuses the roll-mode outcome behind the save of a reaction to any other trigger', () => {
    expect(() => savePlan(savedProtection('ATTACKED_SELF'))).toThrow(
      CharacterRuleActionUnsupportedCompilationError
    )
  })
})

describe('a reaction authored with the ATTACK_RESOLVED_ON_SELF trigger (D217)', () => {
  // A reaction attack that carries its own outcomes: the real SRD Fire Bolt, made as a reaction to
  // an attack resolved on its user.
  function reactionAttack(reactionTrigger: Record<string, unknown>): EffectAuthored {
    const effect = spellEffectsAsCast(fireBolt)[0]
    if (!effect) throw new Error('Fire Bolt has no authored effect.')
    return {
      ...effect,
      id: ACTION_EFFECT_ID,
      invocation: {
        ...effect.invocation,
        activation: { code: 'REACTION', amount: 1 },
        reactionTrigger
      }
    } as EffectAuthored
  }
  const attackResolvedOnSelf = {
    kind: 'ATTACK_RESOLVED_ON_SELF',
    outcome: 'ANY',
    requiresSight: true,
    attackerWithin: { amount: 5, unit: 'FEET' },
    attackerSize: { minimumSizeCode: 'LARGE' }
  }

  it('carries the trigger and its predicates onto the compiled invocation', () => {
    expect(compileEffect(reactionAttack(attackResolvedOnSelf)).invocation).toMatchObject({
      activation: { code: 'REACTION', amount: 1 },
      reactionTrigger: attackResolvedOnSelf
    })
  })

  // QUALITY-15.T3p: the real SRD Stand Against the Tide, a GM ruling that answers a missed melee attack.
  function standAgainstTheTide(): EffectAuthored {
    const effect = hunterConclave.features
      ?.find(({ label }) => label === "Superior Hunter's Defense")
      ?.options?.find(({ label }) => label === 'Stand Against the Tide')?.effects?.[0]
    if (!effect) throw new Error('The SRD Hunter has no Stand Against the Tide.')
    return { ...effect, id: ACTION_EFFECT_ID }
  }

  it('carries the real SRD Stand Against the Tide melee-miss trigger onto its compiled invocation', () => {
    expect(compileEffect(standAgainstTheTide()).invocation).toMatchObject({
      activation: { code: 'REACTION', amount: 1 },
      reactionTrigger: { kind: 'ATTACK_RESOLVED_ON_SELF', outcome: 'MISS', attackRange: 'MELEE' }
    })
  })

  it('compiles the real SRD Stand Against the Tide to its GM ruling', () => {
    expect(operationKeys(compile(standAgainstTheTide()))).toContain(
      MANUAL_ADJUDICATION_OPERATION_KEY
    )
  })

  it('compiles the reaction attack to a test and its on-hit outcome', () => {
    // A cantrip's damage scales with its user's level, so the Character names one.
    const action = characterActionDescriptor(
      compileEffect(reactionAttack(attackResolvedOnSelf)),
      undefined,
      1
    )
    const plan = dnd5eCharacterRuleActionSystemAdapter.compileExecutionPlan?.({
      action,
      compilerSource: buildCompiledActionCompilerSource(action)
    })
    if (plan?.kind !== 'TEST_OUTCOME') throw new Error('The reaction attack is not a test action.')
    expect(plan.outcomes.map(({ pathCode }) => pathCode)).toContain('ON_HIT')
  })
})

describe('a reaction authored with the SPELL_CAST trigger compiles through the dnd5e adapter', () => {
  function counterspellEffect(): EffectAuthored {
    const effect = spellEffectsAsCast(counterspell)[0]
    if (!effect) throw new Error('Counterspell has no authored effect.')
    return { ...effect, id: ACTION_EFFECT_ID }
  }

  it('carries the real SRD Counterspell trigger onto its compiled invocation', () => {
    expect(compileEffect(counterspellEffect()).invocation).toMatchObject({
      activation: { code: 'REACTION', amount: 1 },
      reactionTrigger: {
        kind: 'SPELL_CAST',
        higherLevelCheck: { ability: 'SPELLCASTING', baseDc: 10 }
      }
    })
  })

  it('compiles the real SRD Counterspell to the cancel-triggering-event proposal', () => {
    expect(operationKeys(compile(counterspellEffect()))).toContain(
      CANCEL_TRIGGERING_EVENT_OPERATION_KEY
    )
  })

  it('refuses the cancel outcome on a reaction to any other trigger', () => {
    const effect = counterspellEffect()
    expect(() =>
      compile({
        ...effect,
        invocation: { ...effect.invocation, reactionTrigger: { kind: 'ATTACKED_SELF' } }
      } as EffectAuthored)
    ).toThrow(CharacterRuleActionUnsupportedCompilationError)
  })
})

describe('a reaction authored with the DAMAGED_BY_CREATURE trigger (RULES-8)', () => {
  function hellishRebukeEffect(): EffectAuthored {
    const effect = spellEffectsAsCast(hellishRebuke)[0]
    if (!effect) throw new Error('Hellish Rebuke has no authored effect.')
    return { ...effect, id: ACTION_EFFECT_ID }
  }

  it('carries the real SRD Hellish Rebuke trigger onto its compiled invocation', () => {
    expect(compileEffect(hellishRebukeEffect()).invocation).toMatchObject({
      activation: { code: 'REACTION', amount: 1 },
      reactionTrigger: {
        kind: 'DAMAGED_BY_CREATURE',
        requiresSight: true,
        damagerWithin: { amount: 60, unit: 'FEET' }
      }
    })
  })

  it('compiles the real SRD Hellish Rebuke to a save and its outcomes', () => {
    const action = characterActionDescriptor(compileEffect(hellishRebukeEffect()), undefined, 1)
    const plan = dnd5eCharacterRuleActionSystemAdapter.compileExecutionPlan?.({
      action,
      compilerSource: buildCompiledActionCompilerSource(action)
    })
    if (plan?.kind !== 'TEST_OUTCOME') throw new Error('Hellish Rebuke is not a test action.')
    expect(plan.outcomes.map(({ pathCode }) => pathCode)).toEqual(
      expect.arrayContaining(['ON_SAVE_FAIL', 'ON_SAVE_SUCCESS'])
    )
  })
})

import { describe, expect, it, vi } from 'vitest'
import {
  ACTIVATION_CODE,
  EFFECT_KIND,
  PATH_CODE,
  PATH_GROUP_TYPE,
  RANGE_KIND,
  TRIGGER
} from '@artificer-toolkit/shared/core'
import { checksumRuleDocument } from '@artificer-toolkit/shared/rules'
import { adultBlackDragon } from '@artificer-toolkit/source-data/srd/creatures/adult-black-dragon.js'
import type { EncounterRunActorState } from '@artificer-toolkit/schema/projections/encounterRunState'
import { encounterActionPendingContextDtoSchema } from '@artificer-toolkit/schema/shared/encounterActionPending'

import { advanceNativeActionGraphs } from '../encounterActionAdvance.js'
import { resolveNativeActionFailedSaveChoice } from '../encounterActionFailedSaveChoice.js'
import { failedSaveFeatureCharge } from '../encounterFailedSaveSuccesses.js'
import { createPlatformRulesRuntime } from '../platformRulesRuntime.js'
import { SRD, srdByLabel } from '../testing/dnd5eSrdCharacter.js'
import { creatureFeature, srdCreatureActor } from '../testing/dnd5eSrdEncounter.js'
import { discoverCreatureFailedSave } from '../testing/failedSaveSuccess.js'
import {
  creatureActor,
  prepareCreatureAction,
  srdAbilityId,
  srdDamageTypeId,
  type CreatureFeature
} from './encounterCreatureAction.js'

const SOURCE_ID = '00000000-0000-4000-8000-0000000d1001'
const DRAGON_ID = '00000000-0000-4000-8000-0000000d1002'
const FEATURE_ID = '00000000-0000-4000-8000-0000000d1003'
const OCCURRENCE_ID = '00000000-0000-4000-8000-0000000d1004'
const FAILED = 0
const SAVED = 19

const runtime = createPlatformRulesRuntime({
  definitions: {
    async requireCurrent() {
      throw new Error('Definitions are not used by sealed graphs.')
    }
  }
})

const legendaryResistanceFeature = (() => {
  const feature = adultBlackDragon.features?.find((entry) =>
    entry.grants?.modifiers?.some(
      ({ valueDomainCode }) => valueDomainCode === 'FAILED_SAVE_SUCCESS'
    )
  )
  if (!feature) throw new Error('SRD Legendary Resistance is missing.')
  return feature
})()

/** A DC 13 Dexterity save of one target: 9 acid damage on a failure, 4 on a success. */
const acidSpray: CreatureFeature = {
  id: FEATURE_ID,
  label: 'Acid Spray',
  description: 'Fixture: a single-target saving-throw action.',
  order: 1,
  effects: [
    {
      id: '00000000-0000-4000-8000-0000000d1010',
      order: 1,
      invocation: {
        kind: 'ACTION',
        triggerCode: TRIGGER.SAVING_THROW,
        savingThrow: {
          id: '00000000-0000-4000-8000-0000000d1011',
          dcMethod: 'FIXED_DC',
          abilityDefinitionId: srdAbilityId('DEXTERITY'),
          baseDc: 13
        },
        activation: { code: ACTIVATION_CODE.ACTION, amount: 1 },
        range: { id: '00000000-0000-4000-8000-0000000d1012', rangeKind: RANGE_KIND.UNLIMITED },
        targeting: { selectionKind: 'SINGLE_TARGET', dispositionKind: 'ANY' }
      },
      paths: [
        { code: PATH_CODE.ON_SAVE_FAIL, amount: 9 },
        { code: PATH_CODE.ON_SAVE_SUCCESS, amount: 4 }
      ].map(({ code, amount }, index) => {
        const id = `00000000-0000-4000-8000-0000000d102${index}`
        return {
          id,
          order: index + 1,
          pathCode: code,
          groupType: PATH_GROUP_TYPE.SINGLE,
          originKind: 'SOURCE' as const,
          selectionKind: 'FIXED' as const,
          results: [
            {
              id: `${id}__result`,
              order: 1,
              resultKind: 'SINGLE' as const,
              outcomes: [
                {
                  id,
                  effectKind: EFFECT_KIND.DAMAGE,
                  damageTypeId: srdDamageTypeId('ACID'),
                  scalingKind: 'NONE' as const,
                  valueKind: 'FIXED' as const,
                  amount
                }
              ]
            }
          ]
        }
      })
    }
  ]
}

function dragon(used = 0) {
  return creatureActor({
    id: DRAGON_ID,
    label: 'Dragon',
    features: [legendaryResistanceFeature],
    hitPoints: 100,
    ...(used > 0 ? { featureChargesUsed: { [legendaryResistanceFeature.id]: used } } : {})
  })
}

const source = () => creatureActor({ id: SOURCE_ID, label: 'Sprayer', features: [acidSpray] })

/** Real discovery of the SRD Legendary Resistance on the dragon's current pool. */
const discoverOn = (target: EncounterRunActorState, answering = false) =>
  discoverCreatureFailedSave(target, { actors: [source(), target], answering })

async function prepared(target: EncounterRunActorState) {
  return prepareCreatureAction({
    actor: source(),
    target,
    featureId: FEATURE_ID,
    overridable: true
  })
}

function scripted(naturalIndexes: number[]) {
  return (maximum: number) => {
    const value = naturalIndexes.shift()
    if (value === undefined || value >= maximum) throw new Error('Unexpected random call.')
    return value
  }
}

async function advance(input: {
  target: EncounterRunActorState
  discover: () => ReturnType<typeof discoverOn>
  face: number
}) {
  const action = await prepared(input.target)
  return advanceNativeActionGraphs({
    runtime,
    adapter: action.adapter,
    plan: action.plan,
    occurrenceId: OCCURRENCE_ID,
    binding: action.binding,
    autoRoll: { SOURCE: true, TARGET: true },
    afterTest: async () => undefined,
    random: scripted([input.face]),
    failedSaveChoice: {
      discover: input.discover,
      targetStateChecksum: checksumRuleDocument(input.target)
    }
  })
}

describe('a failed single-target save against a creature with Legendary Resistance', () => {
  it('holds the action for the creature’s choice without running the OUTCOME', async () => {
    const target = dragon()
    const execution = await advance({ target, discover: () => discoverOn(target), face: FAILED })
    if (execution.kind !== 'PENDING') throw new Error('Expected the held choice.')
    expect(execution.roller).toBe('TARGET')
    expect(execution.d20Policy).toBeNull()
    expect(execution.twoPhase?.phase).toBe('TEST')
    expect(execution.pause).toMatchObject({
      kind: 'FAILED_SAVE_CHOICE',
      payload: {
        pin: {
          targetActorId: DRAGON_ID,
          options: [
            {
              label: legendaryResistanceFeature.label,
              source: {
                kind: 'CREATURE_FEATURE',
                ownerFeatureId: legendaryResistanceFeature.id
              },
              remaining: 3
            }
          ],
          character: null
        }
      }
    })
    const offer = execution.pause?.kind === 'FAILED_SAVE_CHOICE' ? execution.pause.payload : null
    expect(offer?.originalD20).toMatchObject({
      resultPath: 'ON_SAVE_FAIL'
    })
    expect(execution).not.toHaveProperty('phaseReceipts')
  })

  it('continues to the failure OUTCOME when the creature has no Legendary Resistance', async () => {
    const execution = await advance({ target: dragon(), discover: async () => null, face: FAILED })
    if (execution.kind !== 'COMPLETE') throw new Error('Expected the completed action.')
    expect(execution.phaseReceipts?.map((receipt) => receipt.phase)).toEqual(['TEST', 'OUTCOME'])
    expect(execution.d20).toMatchObject({ resultPath: 'ON_SAVE_FAIL' })
  })

  it('does not look for a Legendary Resistance after a successful save', async () => {
    const discover = vi.fn(async () => null)
    const execution = await advance({ target: dragon(), discover, face: SAVED })
    expect(discover).not.toHaveBeenCalled()
    if (execution.kind !== 'COMPLETE') throw new Error('Expected the completed action.')
    expect(execution.d20).toMatchObject({ resultPath: 'ON_SAVE_SUCCESS' })
  })
})

describe('a creature Feature that turns a failed save into a success (RULES-9.T3)', () => {
  const HOMEBREW_ID = '00000000-0000-4000-8000-0000000d1030'
  const { grants, charges } = legendaryResistanceFeature
  const homebrew = (stated: Pick<CreatureFeature, 'grants' | 'charges'>): CreatureFeature => ({
    id: HOMEBREW_ID,
    label: 'Stubborn Hide (2/Day)',
    description: 'Homebrew: the modifier and its uses, naming no rule record.',
    order: 1,
    ...stated
  })
  const offered = (feature: CreatureFeature) =>
    discoverOn(
      creatureActor({ id: DRAGON_ID, label: 'Homebrew', features: [feature], hitPoints: 100 })
    )

  it('offers the choice for the modifier a homebrew Feature grants with its own uses', async () => {
    const uses = {
      id: `${HOMEBREW_ID}-uses`,
      limitKind: 'FIXED_AMOUNT' as const,
      scalingKind: 'NONE' as const,
      resetKind: 'LONG_REST' as const,
      amount: 2
    }
    expect(await offered(homebrew({ grants, charges: uses }))).toMatchObject({
      targetActorId: DRAGON_ID,
      uses: [{ source: { ownerFeatureId: HOMEBREW_ID }, used: 0, maximum: 2 }]
    })
  })

  it('offers nothing for uses without the modifier, or the modifier without uses', async () => {
    expect(await offered(homebrew({ charges }))).toBeNull()
    expect(await offered(homebrew({ grants }))).toBeNull()
  })
})

describe('answering the held Legendary Resistance offer', () => {
  async function held() {
    const target = dragon()
    const execution = await advance({ target, discover: () => discoverOn(target), face: FAILED })
    if (execution.kind !== 'PENDING' || execution.pause?.kind !== 'FAILED_SAVE_CHOICE')
      throw new Error('Expected the held choice.')
    return {
      twoPhase: execution.twoPhase,
      action: await prepared(target),
      offer: execution.pause.payload,
      candidate: (await discoverOn(target))!,
      targetStateChecksum: checksumRuleDocument(target)
    }
  }

  const answer = (
    state: Awaited<ReturnType<typeof held>>,
    selection: Parameters<typeof resolveNativeActionFailedSaveChoice>[0]['selection'],
    overrides: Partial<Parameters<typeof resolveNativeActionFailedSaveChoice>[0]> = {}
  ) =>
    resolveNativeActionFailedSaveChoice({
      runtime,
      adapter: state.action.adapter,
      plan: state.action.plan,
      occurrenceId: OCCURRENCE_ID,
      binding: state.action.binding,
      autoRoll: { SOURCE: true, TARGET: true },
      afterTest: async () => undefined,
      offer: state.offer,
      candidate: state.candidate,
      targetStateChecksum: state.targetStateChecksum,
      selection,
      outcome: null,
      random: scripted([]),
      ...overrides
    })

  it('turns the failure into a success when used, charging one use', async () => {
    const state = await held()
    const { execution, failedSave } = await answer(state, {
      kind: 'OPTION',
      optionId: state.offer.pin.options[0]!.useOptionId
    })
    if (execution.kind !== 'COMPLETE') throw new Error('Expected the completed action.')
    expect(execution.applications).toMatchObject([{ kind: 'DAMAGE', appliedAmount: 4 }])
    expect(failedSaveFeatureCharge(DRAGON_ID, failedSave.use!)).toMatchObject({
      ownerActorId: DRAGON_ID,
      cost: 1,
      afterUsed: 1
    })
  })

  it('keeps the failure when declined, charging nothing', async () => {
    const state = await held()
    const { execution, failedSave } = await answer(state, { kind: 'DECLINE' })
    if (execution.kind !== 'COMPLETE') throw new Error('Expected the completed action.')
    expect(execution.applications).toMatchObject([{ kind: 'DAMAGE', appliedAmount: 9 }])
    expect(failedSave).toMatchObject({ record: { selection: 'DECLINE', use: false }, use: null })
  })

  it('seals the offer in the pending context only for the resisting creature’s held TEST', async () => {
    const state = await held()
    const context = {
      kind: 'ENCOUNTER_ACTION' as const,
      schemaVersion: 1 as const,
      commandJson: '{}',
      commandFingerprint: 'a'.repeat(64),
      initiatorUserId: SOURCE_ID,
      rollerActorId: DRAGON_ID,
      currentnessChecksum: 'b'.repeat(64),
      d20Policy: null,
      twoPhase: state.twoPhase,
      pause: { kind: 'FAILED_SAVE_CHOICE' as const, payload: state.offer }
    }
    const parses = (value: unknown) =>
      encounterActionPendingContextDtoSchema.safeParse(value).success
    expect(parses(context)).toBe(true)
    expect(parses({ ...context, rollerActorId: SOURCE_ID })).toBe(false)
    expect(parses({ ...context, twoPhase: null })).toBe(false)
    expect(parses({ ...context, d20Policy: state.offer.d20 })).toBe(false)
  })

  const useFirst = (state: Awaited<ReturnType<typeof held>>) => ({
    kind: 'OPTION' as const,
    optionId: state.offer.pin.options[0]!.useOptionId
  })

  it('spends from the pool as it is when some of it went since the offer', async () => {
    const state = await held()
    const candidate = (await discoverOn(dragon(1)))!
    const { failedSave } = await answer(state, useFirst(state), { candidate })
    expect(failedSave).toMatchObject({ record: { selection: 'USE', use: true } })
    expect(failedSaveFeatureCharge(DRAGON_ID, failedSave.use!)).toMatchObject({
      beforeUsed: 1,
      afterUsed: 2,
      afterRemaining: 1
    })
  })

  it('completes with the failure, saying why, when the last use went since the offer', async () => {
    const state = await held()
    expect(await discoverOn(dragon(3))).toBeNull()
    const candidate = (await discoverOn(dragon(3), true))!
    const { execution, failedSave } = await answer(state, useFirst(state), { candidate })
    if (execution.kind !== 'COMPLETE') throw new Error('Expected the completed action.')
    expect(execution.applications).toMatchObject([{ kind: 'DAMAGE', appliedAmount: 9 }])
    expect(failedSave).toMatchObject({
      record: {
        selection: 'UNAVAILABLE',
        use: false,
        chosen: { label: legendaryResistanceFeature.label }
      },
      use: null
    })
  })

  it('refuses a creature whose state changed since the offer', async () => {
    const state = await held()
    await expect(
      answer(state, { kind: 'DECLINE' }, { targetStateChecksum: 'b'.repeat(64) })
    ).rejects.toThrow('The failed-save choice evidence is stale.')
  })

  it('refuses a candidate whose pin differs from the offer', async () => {
    const state = await held()
    const candidate = { ...state.candidate, targetActorId: SOURCE_ID }
    await expect(answer(state, { kind: 'DECLINE' }, { candidate })).rejects.toThrow(
      'The failed-save choice evidence is stale.'
    )
  })
})

describe('a hit whose follow-up save fails', () => {
  const wolf = srdByLabel(SRD.creatures, 'Wolf')
  const bite = creatureFeature(wolf, 'Bite')
  /** Hits with a 15, then saves with a natural 1, rolling 3 on every damage die. */
  const hitThenFail = () => {
    const d20s = [14, FAILED]
    return (maximum: number) => {
      if (maximum !== 20) return 2
      const index = d20s.shift()
      if (index === undefined) throw new Error('A settled d20 was rolled again.')
      return index
    }
  }

  async function bitten(target: EncounterRunActorState) {
    const attacker = srdCreatureActor({ id: SOURCE_ID, creature: wolf })
    const action = await prepareCreatureAction({
      actor: attacker,
      target,
      featureId: bite.id,
      overridable: true
    })
    const source = {
      runtime,
      adapter: action.adapter,
      plan: action.plan,
      occurrenceId: OCCURRENCE_ID,
      binding: action.binding,
      autoRoll: { SOURCE: true, TARGET: true },
      afterTest: async () => undefined
    }
    const execution = await advanceNativeActionGraphs({
      ...source,
      random: hitThenFail(),
      failedSaveChoice: {
        discover: () => discoverOn(target),
        targetStateChecksum: checksumRuleDocument(target)
      }
    })
    return { source, execution }
  }

  async function heldBite() {
    const target = dragon()
    const { source, execution } = await bitten(target)
    if (execution.kind !== 'PENDING' || execution.pause?.kind !== 'FAILED_SAVE_CHOICE')
      throw new Error('Expected the held choice.')
    const outcome = execution.twoPhase
    if (outcome?.phase !== 'OUTCOME')
      throw new Error('Expected the OUTCOME the save was rolled in.')
    const offer = execution.pause.payload
    return {
      offer,
      outcome,
      answer: async (
        selection: Parameters<typeof resolveNativeActionFailedSaveChoice>[0]['selection']
      ) =>
        resolveNativeActionFailedSaveChoice({
          ...source,
          offer,
          outcome,
          candidate: (await discoverOn(target))!,
          targetStateChecksum: checksumRuleDocument(target),
          selection,
          random: () => {
            throw new Error('A rolled die was rolled again.')
          }
        })
    }
  }

  const kinds = (applications: readonly { kind: string }[]) =>
    applications.map(({ kind }) => kind).sort()

  it('holds for the creature’s choice with the roll it failed', async () => {
    const { offer, outcome } = await heldBite()
    expect(offer.originalD20.resultPath).toBe('ON_HIT')
    expect(offer.followUp?.d20).toMatchObject({ selectedNatural: 1, resultPath: 'ON_SAVE_FAIL' })
    expect(
      encounterActionPendingContextDtoSchema.safeParse({
        kind: 'ENCOUNTER_ACTION',
        schemaVersion: 1,
        commandJson: '{}',
        commandFingerprint: 'a'.repeat(64),
        initiatorUserId: SOURCE_ID,
        rollerActorId: DRAGON_ID,
        currentnessChecksum: 'b'.repeat(64),
        d20Policy: null,
        twoPhase: outcome,
        pause: { kind: 'FAILED_SAVE_CHOICE', payload: offer }
      }).error
    ).toBeUndefined()
  })

  it('keeps the hit’s damage and drops what the failure does when used', async () => {
    const { offer, answer: answerBite } = await heldBite()
    const { execution, failedSave } = await answerBite({
      kind: 'OPTION',
      optionId: offer.pin.options[0]!.useOptionId
    })
    if (execution.kind !== 'COMPLETE') throw new Error('Expected the completed action.')
    expect(kinds(execution.applications)).toEqual(['DAMAGE'])
    expect(execution.applications).toMatchObject([{ appliedAmount: 8 }])
    expect(execution.nestedD20).toMatchObject({
      selectedNatural: 1,
      resultPath: 'ON_SAVE_SUCCESS'
    })
    expect(failedSave).toMatchObject({
      record: { selection: 'USE', followUpD20: { resultPath: 'ON_SAVE_FAIL' } },
      use: { source: { ownerFeatureId: legendaryResistanceFeature.id } }
    })
  })

  it('knocks it prone when declined, on the same dice', async () => {
    const { answer: answerBite } = await heldBite()
    const { execution, failedSave } = await answerBite({ kind: 'DECLINE' })
    if (execution.kind !== 'COMPLETE') throw new Error('Expected the completed action.')
    expect(kinds(execution.applications)).toEqual(['CONDITION_APPLY', 'DAMAGE'])
    expect(failedSave.use).toBeNull()
  })

  it('goes straight on when the creature has no use left', async () => {
    const { execution } = await bitten(dragon(3))
    if (execution.kind !== 'COMPLETE') throw new Error('Expected the completed action.')
    expect(kinds(execution.applications)).toEqual(['CONDITION_APPLY', 'DAMAGE'])
  })
})

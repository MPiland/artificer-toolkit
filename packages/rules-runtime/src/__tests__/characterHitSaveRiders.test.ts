import { describe, expect, it } from 'vitest'

import type { FeatureAuthored } from '@artificer-toolkit/shared/authored'
import type { SpellAuthored } from '@artificer-toolkit/shared/subjects/authored'
import { compileSpell } from '@artificer-toolkit/shared/subjects/compilers'
import { spellEffectsAsCast } from '@artificer-toolkit/shared/compilers'
import { blight } from '@artificer-toolkit/source-data/srd/spells/blight.js'
import { guidingBolt } from '@artificer-toolkit/source-data/srd/spells/guiding-bolt.js'
import { conditionSave } from '@artificer-toolkit/source-data/srd/creatures/shared.js'
import { SRD_ABILITY_DEFINITION_IDS } from '@artificer-toolkit/source-data/srd/vocabulary.js'

import { judgeAuthoredEffectAutomation } from '../authoredEffectAutomation.js'
import { parsePublicationDocument } from '../authoredPublicationRead.js'
import { prepareNativeCharacterActionState } from '../character/characterNativeActionResources.js'
import { buildCharacterSpellActionRuleFacts } from '../character/characterSpellActionRuleFacts.js'
import { advanceNativeActionGraphs } from '../encounterActionAdvance.js'
import { prepareEncounterActionEffectPlans } from '../encounterActionEffectPlans.js'
import { buildCompiledActionCompilerSource } from '../encounterActionEntryPointCompiler.js'
import { resolveNativeActionOnHit } from '../encounterActionOnHit.js'
import type { EncounterOnHitCandidate } from '../encounterOnHitChoice.js'
import { dnd5eCharacterRuleActionSystemAdapter } from '../systems/dnd5e/effectActionCompiler.js'
import { DND5E_SAVE_DC_FACT_KEY } from '../systems/dnd5e/effectActionContracts.js'
import { solePlan } from '../testing/solePlan.js'
import { evaluateDnd5e2014CharacterActions } from '../systems/dnd5e/characterActions.js'
import { SRD, evaluateSrdCharacter, srdByLabel } from '../testing/dnd5eSrdCharacter.js'
import { compiledTestSpellCast } from '../testing/plannedTimedCondition.js'
import { SRD_VOCABULARY, srdCondition, testUuid } from '../testing/dnd5eSrdEncounter.js'
import { storedCompilationOf } from '../testing/storedCompilations.js'
import {
  dreadMace,
  FRIGHTENED_FOR_A_MINUTE,
  type DreadStrikeBlock
} from '../testing/dreadStrike.js'
import {
  OPTIONAL_POOL_STRIKE_CHARGE_ID,
  OPTIONAL_POOL_STRIKE_EFFECT_ID,
  optionalPoolStrike
} from '../testing/optionalSmite.js'
import {
  HIT,
  NATURAL_20,
  SMITE_OCCURRENCE_ID,
  SMITE_TARGET_ID,
  damage,
  scriptedRolls,
  smiteRuntime,
  smiteTargetBinding,
  smiter,
  smiterWeaponAttack
} from './optionalSmiteAttack.js'

/**
 * RULES-7: a Character's hit calls a saving throw, written from core options alone. The save rides
 * the hit as a passive Feature's rider (a manoeuvre the attacker pays for, a weapon property that
 * always applies) or is the weapon's own, held in a second result of its hit path.
 */

const PRONE = srdCondition('Prone')
type Strike = ReturnType<typeof smiterWeaponAttack>

/**
 * "The target must succeed on a Strength saving throw (DC 8 + your proficiency bonus + your Strength
 * modifier) or be knocked prone": DC 14 for the level 5 Fighter with Strength 16.
 */
const proneSave = (seed: number, repeats = false) => ({
  ...conditionSave({
    id: testUuid(seed),
    savingThrowId: testUuid(seed + 1),
    ability: 'STRENGTH',
    dc: 8,
    conditionOutcomeId: testUuid(seed + 2),
    conditionId: PRONE,
    repeatsAtTurnEnd: repeats
  }),
  savingThrow: {
    id: testUuid(seed + 1),
    dcMethod: 'DERIVED_DC' as const,
    abilityDefinitionId: SRD_ABILITY_DEFINITION_IDS.STRENGTH,
    baseDc: 8,
    bonuses: [
      { id: testUuid(seed + 3), bonusKind: 'PROFICIENCY_BONUS' as const },
      {
        id: testUuid(seed + 4),
        bonusKind: 'ABILITY_MODIFIER' as const,
        abilityDefinitionId: SRD_ABILITY_DEFINITION_IDS.STRENGTH
      }
    ]
  }
})

type HitSave = ReturnType<typeof conditionSave>

/**
 * "...or be knocked prone", against the spell save DC of whoever makes the attack; with `repeats`,
 * the target repeats the save at the end of each of its turns.
 */
const spellDcSave = (seed: number, repeats = false): HitSave => ({
  ...conditionSave({
    id: testUuid(seed),
    savingThrowId: testUuid(seed + 1),
    ability: 'STRENGTH',
    dc: 8,
    conditionOutcomeId: testUuid(seed + 2),
    conditionId: PRONE,
    repeatsAtTurnEnd: repeats
  }),
  savingThrow: {
    id: testUuid(seed + 1),
    dcMethod: 'SOURCE_SAVE_DC',
    abilityDefinitionId: SRD_ABILITY_DEFINITION_IDS.STRENGTH
  }
})

type RiderEffect = NonNullable<FeatureAuthored['effects']>[number]
type HitPath = Extract<NonNullable<RiderEffect['paths']>[number], { selectionKind: 'FIXED' }>

/** The homebrew pool strike's one Effect and its one hit path. */
function poolStrike(): { feature: FeatureAuthored; effect: RiderEffect; path: HitPath } {
  const feature = optionalPoolStrike({
    maximum: 4,
    cost: 1,
    diceConfig: '1d8',
    damageTypeCode: 'PIERCING'
  })
  const [effect] = feature.effects ?? []
  const [path] = effect?.paths ?? []
  if (!effect || path?.selectionKind !== 'FIXED') throw new Error('The pool strike has a hit path.')
  return { feature, effect, path }
}

/**
 * A manoeuvre (audit row 31): spend 1 die of the pool on a hit to add it to the damage, and a Large
 * or smaller target makes the save or falls prone. The save is its own hit path, limited by size.
 */
function trippingStrike(): FeatureAuthored {
  const { feature, effect, path } = poolStrike()
  return {
    ...feature,
    effects: [
      {
        ...effect,
        paths: [
          path,
          {
            ...path,
            id: testUuid(0xe120),
            order: 2,
            restrictions: {
              id: testUuid(0xe121),
              groups: [
                {
                  id: testUuid(0xe122),
                  order: 1,
                  contexts: [
                    {
                      id: testUuid(0xe123),
                      order: 1,
                      subject: 'CREATURE',
                      authoringModeKind: 'ALL',
                      conditions: [
                        {
                          id: testUuid(0xe124),
                          order: 1,
                          kind: 'PREDICATE',
                          predicateCode: 'CREATURE_SIZE',
                          constraint: 'INCLUDE',
                          authoringModeKind: 'SELECTED',
                          sizes: ['TINY', 'SMALL', 'MEDIUM', 'LARGE']
                        }
                      ]
                    }
                  ]
                }
              ]
            },
            results: [
              {
                id: testUuid(0xe125),
                order: 1,
                resultKind: 'SINGLE',
                outcomes: [proneSave(0xe130)]
              }
            ]
          }
        ]
      }
    ]
  }
}

/**
 * A weapon mastery (audit row 57): every hit calls the save, with no choice and no cost.
 */
function topplingStrike(save: HitSave = proneSave(0xe140)): FeatureAuthored {
  const { feature, effect, path } = poolStrike()
  if (!('optionalOnHit' in effect.invocation)) throw new Error('The pool strike has a cost.')
  const { optionalOnHit: _cost, ...invocation } = effect.invocation
  const { charges: _pool, attributes: _limited, ...unlimited } = feature
  return {
    ...unlimited,
    effects: [
      {
        ...effect,
        invocation,
        paths: [
          {
            ...path,
            results: [
              {
                id: testUuid(0xe125),
                order: 1,
                resultKind: 'SINGLE',
                outcomes: [save]
              }
            ]
          }
        ]
      }
    ]
  }
}

/** A homebrew mace whose hit deals 2 psychic damage, then calls the save from a second result. */
function trippingMace(
  save: HitSave = proneSave(0xe160),
  lasting: readonly DreadStrikeBlock[] = []
) {
  const mace = dreadMace(lasting)
  const [effect] = mace.effects ?? []
  const [path] = effect?.paths ?? []
  if (!effect || path?.selectionKind !== 'FIXED') throw new Error('The mace has a hit path.')
  return {
    ...mace,
    effects: [
      {
        ...effect,
        paths: [
          {
            ...path,
            results: [
              ...path.results,
              {
                id: testUuid(0xe150),
                order: 2,
                resultKind: 'SINGLE' as const,
                outcomes: [save]
              }
            ]
          }
        ]
      }
    ]
  }
}

/** The strike against a target of `size` whose Strength and Constitution saves have no modifier. */
function strike(
  attack: Pick<Strike, 'plan' | 'actionMechanic'>,
  rolls: readonly number[],
  size: string
) {
  const scripted = scriptedRolls(rolls)
  const binding = smiteTargetBinding(attack.actionMechanic)
  const source = {
    runtime: smiteRuntime(),
    adapter: dnd5eCharacterRuleActionSystemAdapter,
    plan: attack.plan,
    occurrenceId: SMITE_OCCURRENCE_ID,
    autoRoll: { SOURCE: true, TARGET: true },
    binding: {
      ...binding,
      targetDerivedFacts: {
        ...binding.targetDerivedFacts,
        size,
        incomingDamage: { halved: false, saveForHalf: [], reductions: [] },
        savingThrowDefinitions: (['STRENGTH', 'CONSTITUTION'] as const).map((ability) => ({
          abilityDefinitionId: SRD_ABILITY_DEFINITION_IDS[ability],
          modifier: 0,
          rollMode: 'NORMAL' as const,
          contributors: []
        }))
      }
    },
    afterTest: async () => undefined,
    random: scripted.next
  }
  return { source, scripted }
}

/** The strike settled with no choice held. */
async function settle(
  attack: Pick<Strike, 'plan' | 'actionMechanic'>,
  rolls: readonly number[],
  size = 'MEDIUM'
) {
  const { source, scripted } = strike(attack, rolls, size)
  const execution = await advanceNativeActionGraphs({ ...source, onHitCandidates: [] })
  if (execution.kind !== 'COMPLETE') throw new Error('The action must settle.')
  expect(scripted.remaining()).toEqual([])
  return execution
}

const TRIP_DIE: EncounterOnHitCandidate = {
  kind: 'RESOURCE_POOL',
  riderId: OPTIONAL_POOL_STRIKE_EFFECT_ID,
  riderLabel: 'Optional Pool Strike',
  poolId: OPTIONAL_POOL_STRIKE_CHARGE_ID,
  cost: 1
}

/** The Longsword hit with the tripping die spent on it. */
async function trip(rolls: readonly number[], size: string) {
  const attack = smiterWeaponAttack(
    'Longsword',
    { attackKind: 'MELEE', grip: 'ONE_HANDED', activation: 'ACTION' },
    smiter('Longsword', trippingStrike())
  )
  const { source, scripted } = strike(attack, rolls, size)
  const held = await advanceNativeActionGraphs({ ...source, onHitCandidates: [TRIP_DIE] })
  if (held.kind !== 'PENDING' || held.pause?.kind !== 'ON_HIT')
    throw new Error('The hit must be held for the on-hit choice.')
  const { execution } = await resolveNativeActionOnHit({
    ...source,
    candidates: [TRIP_DIE],
    offer: held.pause.payload,
    selection: { kind: 'OPTION', optionId: held.pause.payload.options[0]!.useOptionId }
  })
  if (execution.kind !== 'COMPLETE') throw new Error('The action must settle.')
  expect(scripted.remaining()).toEqual([])
  return execution
}

describe('a save a Character’s hit calls, from core options (RULES-7)', () => {
  it('adds a paid manoeuvre’s die and knocks a Large target prone on a failed save', async () => {
    // attack d20, longsword d8, the manoeuvre's d8, then the target's save (1 against DC 14).
    const execution = await trip([HIT, 2, 4, 0], 'LARGE')
    expect(damage(execution).map(({ requested }) => requested)).toEqual([6, 5])
    expect(execution.nestedD20).toMatchObject({ resultPath: 'ON_SAVE_FAIL' })
    expect(JSON.stringify(execution.applications)).toContain(PRONE)
    expect(
      execution.execution.evidence.trace.find((step) => step.nodeId === 'nested-save-test')?.inputs
        .threshold
    ).toBe(14)
  })

  it('leaves the manoeuvre’s target standing on a save that meets the DC', async () => {
    const execution = await trip([HIT, 2, 4, 13], 'LARGE')
    expect(execution.nestedD20).toMatchObject({ resultPath: 'ON_SAVE_SUCCESS' })
    expect(JSON.stringify(execution.applications)).not.toContain(PRONE)
  })

  it('adds the manoeuvre’s die to a Huge target and asks it for no save', async () => {
    const execution = await trip([HIT, 2, 4], 'HUGE')
    expect(damage(execution).map(({ requested }) => requested)).toEqual([6, 5])
    expect(execution.nestedD20).toBeNull()
    expect(JSON.stringify(execution.applications)).not.toContain(PRONE)
  })

  it('calls a weapon mastery’s save on every hit, with no choice held', async () => {
    const attack = smiterWeaponAttack(
      'Longsword',
      { attackKind: 'MELEE', grip: 'ONE_HANDED', activation: 'ACTION' },
      smiter('Longsword', topplingStrike())
    )
    const execution = await settle(attack, [HIT, 2, 0])
    expect(damage(execution).map(({ requested }) => requested)).toEqual([6])
    expect(execution.nestedD20).toMatchObject({ resultPath: 'ON_SAVE_FAIL' })
    expect(JSON.stringify(execution.applications)).toContain(PRONE)
  })

  it.each([
    ['fails', 0, 'ON_SAVE_FAIL', true],
    ['is made', 13, 'ON_SAVE_SUCCESS', false]
  ] as const)(
    'plays a weapon whose hit holds its save in a second result: the save %s',
    async (_label, saveFace, resultPath, prone) => {
      const mace = trippingMace()
      const attack = smiterWeaponAttack(
        mace.label,
        { attackKind: 'MELEE', grip: 'ONE_HANDED', activation: 'ACTION' },
        evaluateSrdCharacter({
          abilities: { STRENGTH: 16, DEXTERITY: 16 },
          classes: [{ label: 'Fighter', level: 5 }],
          extraEquipment: [mace],
          items: [{ label: mace.label, equipped: true }]
        })
      )
      const execution = await settle(attack, [HIT, saveFace])
      expect(damage(execution).map(({ requested }) => requested)).toEqual([5])
      expect(execution.nestedD20).toMatchObject({ resultPath })
      expect(JSON.stringify(execution.applications).includes(PRONE)).toBe(prone)
    }
  )
})

/** A level 5 Character of `classLabel` with Strength, Dexterity and Wisdom 16, wielding `weapon`. */
function wielder(
  classLabel: string,
  weapon: string | ReturnType<typeof trippingMace>,
  rider?: FeatureAuthored
) {
  const characterClass = srdByLabel(SRD.classes, classLabel)
  const label = typeof weapon === 'string' ? weapon : weapon.label
  return evaluateSrdCharacter({
    abilities: { STRENGTH: 16, DEXTERITY: 16, WISDOM: 16 },
    classes: [{ label: classLabel, level: 5 }],
    ...(typeof weapon === 'string' ? {} : { extraEquipment: [weapon] }),
    items: [{ label, equipped: true }],
    ...(rider && {
      extraFeatures: [rider],
      features: [
        {
          acquisitionId: 'acquired:hit-save-rider',
          featureId: rider.id,
          source: { kind: 'CLASS', classId: characterClass.id, classLevel: 1 },
          timing: { kind: 'CLASS_LEVEL', classId: characterClass.id, classLevel: 1 }
        }
      ]
    })
  })
}

const ONE_HANDED = { attackKind: 'MELEE', grip: 'ONE_HANDED', activation: 'ACTION' } as const

/** The DC the hit's save was rolled against. */
function saveDc(execution: Awaited<ReturnType<typeof settle>>) {
  return execution.execution.evidence.trace.find((step) => step.nodeId === 'nested-save-test')
    ?.inputs.threshold
}

/**
 * A homebrew spell: Guiding Bolt's attack and damage (4d6 radiant, 1d6 more per slot level above
 * 1st), then the save against the caster's spell save DC in a second result of the hit.
 */
function topplingBolt(): SpellAuthored {
  const [effect] = spellEffectsAsCast(guidingBolt)
  const [path] = effect?.paths ?? []
  const [damageResult] = (path?.selectionKind === 'FIXED' && path.results) || []
  if (!effect || path?.selectionKind !== 'FIXED' || !damageResult)
    throw new Error('Guiding Bolt has a hit path.')
  return {
    ...guidingBolt,
    id: testUuid(0xe170),
    label: 'Toppling Bolt',
    effects: [
      {
        ...effect,
        paths: [
          {
            ...path,
            results: [
              damageResult,
              {
                id: testUuid(0xe171),
                order: 2,
                resultKind: 'SINGLE',
                outcomes: [spellDcSave(0xe180)]
              }
            ]
          }
        ]
      }
    ]
  }
}

/** The level 5 Cleric (spell attack +6, spell save DC 14) casts `spell` with a slot of `castLevel`. */
function spellCast(spell: SpellAuthored, castLevel: number) {
  const cleric = wielder('Cleric', 'Mace')
  const { spellcasting } = cleric.output.derivedStats
  if (!spellcasting) throw new Error('The Cleric casts spells.')
  const sourceInstanceId = `class-${spell.id}`
  const cast = {
    sequence: 0,
    candidateId: `CLASS:${sourceInstanceId}:${spell.id}:level:${castLevel}`,
    spellId: spell.id,
    source: { spellId: spell.id, sourceKind: 'CLASS' as const, sourceInstanceId },
    spellLevel: spell.level,
    castMode: 'SPELL_SLOT' as const,
    castLevel,
    baseEntry: castLevel === spell.level,
    resourceOwnerKey: null,
    slotPoolCode: null
  }
  const { spellCastMechanics } = evaluateDnd5e2014CharacterActions({
    candidates: [],
    abilityDefinitions: cleric.facts.abilityDefinitions,
    spellCandidates: [cast],
    spellSlots: [],
    spellEffects: buildCharacterSpellActionRuleFacts({
      spellIds: [spell.id],
      spells: [compileSpell(spell)]
    }).spellActionFacts,
    spellMechanics: [
      {
        source: cast.source,
        attackBonus: spellcasting.attackBonus.effective,
        saveDc: spellcasting.saveDc.effective,
        damageBonus: 0
      }
    ],
    spellcastingLocked: false,
    proficiencies: [],
    itemAdjustments: [],
    activeSourceIds: [],
    activeEquipmentInstanceIds: [],
    resources: [],
    modifierGroups: [],
    totalLevel: 5,
    classLevels: [],
    proficiencyBonus: cleric.output.derivedStats.proficiencyBonus.effective,
    abilities: cleric.output.derivedStats.abilities.map(({ abilityId, modifier }) => ({
      abilityId,
      modifier: modifier.effective
    })),
    skills: [],
    spellcasting: null
  })
  const compiled = compiledTestSpellCast({
    spell,
    cast,
    decision: {
      status: 'AVAILABLE',
      reasonCode: 'SPELL_SLOT_REMAINING',
      slotKey: `STANDARD:${castLevel}`
    },
    spellCastMechanics
  })
  const { actionMechanic } = prepareNativeCharacterActionState({
    entry: compiled.entry,
    candidate: compiled.candidate,
    policyOutput: {
      ...cleric.output,
      ...compiled.policyOutput,
      grantFold: cleric.output.grantFold,
      derivedStats: cleric.output.derivedStats,
      actionDecisions: compiled.decisions
    },
    resourceUsage: [],
    inventory: [],
    itemUsage: [],
    characterId: 'srd-character',
    expectedStreamVersion: 0,
    classLevels: cleric.facts.grantFoldFacts.base.classes,
    automationMode: 'MANUAL',
    trackAmmunition: false,
    ammunition: null,
    overridable: false
  })
  const plan = dnd5eCharacterRuleActionSystemAdapter.compileExecutionPlan?.({
    action: compiled.descriptor,
    compilerSource: buildCompiledActionCompilerSource(compiled.descriptor)
  })
  if (!plan) throw new Error(`${spell.label} has no execution plan.`)
  return { plan, actionMechanic }
}

describe('a hit’s save against the attacker’s spell save DC (RULES-7)', () => {
  it('binds the wielder’s spell save DC to an item’s save', async () => {
    const mace = trippingMace(spellDcSave(0xe160))
    const attack = smiterWeaponAttack(mace.label, ONE_HANDED, wielder('Cleric', mace))
    // The Cleric's spell save DC: 8 + proficiency 3 + Wisdom 3.
    const failed = await settle(attack, [HIT, 12])
    expect(saveDc(failed)).toBe(14)
    expect(failed.nestedD20).toMatchObject({ resultPath: 'ON_SAVE_FAIL', defenseOrDc: 14 })
    expect(JSON.stringify(failed.applications)).toContain(PRONE)
    const made = await settle(attack, [HIT, 13])
    expect(made.nestedD20).toMatchObject({ resultPath: 'ON_SAVE_SUCCESS' })
  })

  it('binds the Character’s spell save DC to a class Feature’s save', async () => {
    const attack = smiterWeaponAttack(
      'Mace',
      ONE_HANDED,
      wielder('Cleric', 'Mace', topplingStrike(spellDcSave(0xe140)))
    )
    const execution = await settle(attack, [HIT, 2, 12])
    expect(saveDc(execution)).toBe(14)
    expect(execution.nestedD20).toMatchObject({ resultPath: 'ON_SAVE_FAIL' })
  })

  it('refuses the hit of a wielder who has no spell save DC, and binds no DC', async () => {
    const mace = trippingMace(spellDcSave(0xe160))
    const attack = smiterWeaponAttack(mace.label, ONE_HANDED, wielder('Fighter', mace))
    expect(attack.actionMechanic.save).toMatchObject({ dc: null })
    await expect(settle(attack, [HIT, 0])).rejects.toThrow(
      'D&D nested save needs the save DC of its source, which has none.'
    )
  })

  it('binds the caster’s spell save DC to a spell’s save, after damage of the slot’s level', async () => {
    // attack d20, 4d6 radiant at 1st level, then the save (13 against DC 14).
    const execution = await settle(spellCast(topplingBolt(), 1), [HIT, 0, 1, 2, 3, 12])
    expect(damage(execution).map(({ requested }) => requested)).toEqual([10])
    expect(saveDc(execution)).toBe(14)
    expect(execution.nestedD20).toMatchObject({ resultPath: 'ON_SAVE_FAIL' })
    expect(JSON.stringify(execution.applications)).toContain(PRONE)
  })

  it('doubles the dice of the highest slot on a critical hit, and still calls the save', async () => {
    // 12d6 at 9th level, doubled: the largest roll the spell can ask for.
    const execution = await settle(spellCast(topplingBolt(), 9), [
      NATURAL_20,
      ...Array<number>(24).fill(5),
      13
    ])
    expect(damage(execution).map(({ requested }) => requested)).toEqual([144])
    expect(execution.nestedD20).toMatchObject({ resultPath: 'ON_SAVE_SUCCESS', defenseOrDc: 14 })
    expect(JSON.stringify(execution.applications)).not.toContain(PRONE)
  })
  it.each([
    ['its source’s spell save DC', 'Cleric', spellDcSave(0xe160, true)],
    // DC 8 + proficiency 3 + Strength 3, worked out once: the repeats never work it out again.
    ['a derived DC', 'Fighter', proneSave(0xe1c0, true)]
  ] as const)(
    'repeats a failed save at the end of the target’s turns against the DC frozen at the hit: %s',
    async (_name, classLabel, save) => {
      const mace = trippingMace(save)
      const attack = smiterWeaponAttack(mace.label, ONE_HANDED, wielder(classLabel, mace))
      const settled = await settle(attack, [HIT, 12])
      // The hit rolled against Armor Class 11; its save, and every repeat of it, against DC 14.
      expect(settled.d20).toMatchObject({ defenseOrDc: 11 })
      expect(settled.nestedD20).toMatchObject({ resultPath: 'ON_SAVE_FAIL', defenseOrDc: 14 })
      const { recurringEffect } = prepareEncounterActionEffectPlans({
        encounterId: testUuid(0xe190),
        occurrenceId: SMITE_OCCURRENCE_ID,
        commandId: testUuid(0xe191),
        sourceActorId: testUuid(0xe192),
        sourceLabel: mace.label,
        sourceHidden: false,
        currentActorId: null,
        target: {
          actorId: SMITE_TARGET_ID,
          conditionIds: [],
          effectiveSize: 'MEDIUM',
          lifetimeScope: 'ENCOUNTER',
          activeEffects: []
        },
        activeEffectsByActorId: new Map(),
        activeEffectPlan: solePlan(attack.entry.compilation.activeEffectPlans),
        published: settled.published,
        execution: settled.execution,
        d20: settled.d20,
        nestedD20: settled.nestedD20,
        applications: settled.applications
      })
      expect(recurringEffect?.definition.recurrence).toMatchObject({
        recurrenceStage: 'END_OF_TURN',
        anchor: 'HOLDER'
      })
      expect(recurringEffect?.definition.adapterFacts).toMatchObject({
        [DND5E_SAVE_DC_FACT_KEY]: 14
      })
    }
  )
})

describe('a Character’s save spell whose failed result names its targets (RULES-7)', () => {
  /** Blight, whose 8d8 on a failed save only a Large creature takes; a made save still halves it. */
  function largeOnlyBlight(): SpellAuthored {
    const [effect] = spellEffectsAsCast(blight)
    if (!effect) throw new Error('Blight has an effect.')
    return {
      ...blight,
      id: testUuid(0xe1a0),
      label: 'Selective Blight',
      effects: [
        {
          ...effect,
          paths: effect.paths?.map((path) =>
            path.pathCode === 'ON_SAVE_FAIL'
              ? {
                  ...path,
                  restrictions: {
                    id: testUuid(0xe1a1),
                    groups: [
                      {
                        id: testUuid(0xe1a2),
                        order: 1,
                        contexts: [
                          {
                            id: testUuid(0xe1a3),
                            order: 1,
                            subject: 'CREATURE' as const,
                            authoringModeKind: 'ALL' as const,
                            conditions: [
                              {
                                id: testUuid(0xe1a4),
                                order: 1,
                                kind: 'PREDICATE' as const,
                                predicateCode: 'CREATURE_SIZE' as const,
                                constraint: 'INCLUDE' as const,
                                authoringModeKind: 'SELECTED' as const,
                                sizes: ['LARGE']
                              }
                            ]
                          }
                        ]
                      }
                    ]
                  }
                }
              : path
          )
        }
      ]
    }
  }

  it('deals the failed save’s damage to the creature it names and nothing to another', async () => {
    const cast = spellCast(largeOnlyBlight(), 4)
    // The save d20 (1 against DC 14), then 8d8 of ones.
    const named = await settle(cast, [0, ...Array<number>(8).fill(0)], 'LARGE')
    expect(named.d20).toMatchObject({ resultPath: 'ON_SAVE_FAIL', defenseOrDc: 14 })
    expect(damage(named).map(({ requested }) => requested)).toEqual([8])
    const other = await settle(cast, [0], 'MEDIUM')
    expect(other.d20).toMatchObject({ resultPath: 'ON_SAVE_FAIL' })
    expect(other.applications).toEqual([])
  })
})

describe('a hit that leaves a lasting effect beside its save (RULES-7, not run)', () => {
  /** The Effects of the mace that Activate tells its author the game cannot run. */
  function unautomated(mace: ReturnType<typeof trippingMace>) {
    const subject = parsePublicationDocument('EQUIPMENT', mace)
    const judged = judgeAuthoredEffectAutomation({
      subject,
      vocabulary: SRD_VOCABULARY,
      compilation: storedCompilationOf(subject)
    })
    expect(judged.failures).toEqual([])
    return judged.unautomatedEffects.map(({ effectId }) => effectId)
  }

  it('names the Effect to its author on Activate, and not the same hit without the lasting effect', () => {
    const lasting = trippingMace(proneSave(0xe160), [FRIGHTENED_FOR_A_MINUTE])
    expect(unautomated(lasting)).toEqual([lasting.effects[0]!.id])
    expect(unautomated(trippingMace())).toEqual([])
  })
})

import { describe, expect, it } from 'vitest'
import { movementPassageOfModifiers } from '../encounterMovementPassagePolicy.js'
import { DND5E_SYSTEM_ID } from '../systems/dnd5e/identity.js'
import { ATTACK_DOMAIN_CODE } from '@artificer-toolkit/shared/core'
import { createCharacterMechanicSourceKey } from '@artificer-toolkit/shared/character'
import type { ActiveRuleEffectRecord } from '@artificer-toolkit/schema/projections/activeRuleEffectPersistence'
import { RAGE_EFFECT_ID } from '@artificer-toolkit/source-data/srd/classes/barbarian.js'
import {
  SRD_ABILITY_DEFINITION_IDS,
  SRD_DAMAGE_TYPES,
  SRD_SPEEDS
} from '@artificer-toolkit/source-data/srd/vocabulary.js'
import { heldConcentrationVulnerabilityRing } from '../testing/heldConcentrationVulnerabilityRing.js'

import { resolveCharacterRulePolicyRollModes } from '../systems/dnd5e/characterRuleRollProjection.js'
import { withCharacterActiveGrants } from '../character/characterRuleEvaluation.js'
import { encounterAttackAgainstContributors } from '../encounterActiveGrants.js'
import { encounterAttackSightContributors } from '../encounterAttackPerception.js'
import { withEncounterConditionMechanics } from '../encounterConditionMechanics.js'
import { encounterHolderState, withEncounterHolderDefense } from '../encounterHolderDefense.js'
import { buildMovementTarget, type MovementTarget } from '../encounterMovementTargets.js'
import { evaluateDnd5e2014CharacterPolicy } from '../systems/dnd5e/characterPolicy.js'
import {
  CAMPAIGN_ID,
  SRD_SYSTEM_ID,
  characterActor,
  creatureActor,
  creatureRuleFacts,
  srdCondition,
  srdCreatureActor,
  srdDefinitions,
  testUuid
} from '../testing/dnd5eSrdEncounter.js'
import { dodgeEffect, protectionFromEnergyEffect, rageEffect } from './antitoxinEffectFixture.js'
import {
  SRD,
  evaluateSrdCharacter,
  srdByLabel,
  srdFeature,
  vocabulary,
  type SrdCharacter
} from '../testing/dnd5eSrdCharacter.js'

const HOLDER_ID = testUuid(0xd5a1)
const DODGE_ID = testUuid(0xd5a2)
const RAGE_ID = testUuid(0xd5a5)
const { DEXTERITY } = SRD_ABILITY_DEFINITION_IDS
const ATTACK_DOMAINS = Object.values(ATTACK_DOMAIN_CODE)
const WALK_ID = SRD_SPEEDS.find((speed) => speed.code === 'WALK')?.id ?? ''
const DODGE_SOURCE_ID = createCharacterMechanicSourceKey({
  kind: 'ACTIVE_EFFECT',
  activeEffectId: DODGE_ID
})

const dodge = () => dodgeEffect({ id: DODGE_ID, holderActorId: HOLDER_ID })
const ogre = srdByLabel(SRD.creatures, 'Ogre')

function creatureHolder(conditionIds: readonly string[] = []) {
  return buildMovementTarget({
    actor: srdCreatureActor({ id: HOLDER_ID, creature: ogre, conditionIds }),
    activeEffects: [dodge()],
    gameSystemId: SRD_SYSTEM_ID,
    campaignId: CAMPAIGN_ID,
    characterFacts: null
  })
}

const defend = (target: MovementTarget) =>
  withEncounterHolderDefense({
    target,
    gameSystemId: SRD_SYSTEM_ID,
    definitions: srdDefinitions,
    speedDefinitions: SRD_SPEEDS,
    runEffectsByActorId: new Map(),
    readTurnMovedFeet: async () => 0,
    readHeldConcentrationCount: async () => 0
  })

const dexteritySave = (target: MovementTarget) =>
  (
    target.targetDerivedFacts.savingThrowDefinitions as unknown as readonly Record<
      string,
      unknown
    >[]
  ).find((row) => row.abilityDefinitionId === DEXTERITY && row.conditionTypeId === undefined)

describe('ATTACKS_AGAINST on a Creature holder', () => {
  it('gives attacks of every attack domain disadvantage that needs the holder to see the attacker', async () => {
    const defended = await defend(creatureHolder())
    expect(
      defended.attackAgainstContributors.map(({ attackDomain }) => attackDomain).sort()
    ).toEqual([...ATTACK_DOMAINS].sort())
    for (const entry of defended.attackAgainstContributors) {
      expect(entry).toMatchObject({
        requiresHolderSeesAttacker: true,
        contributor: {
          sourceId: DODGE_SOURCE_ID,
          domainKey: `active-grant:${HOLDER_ID}`,
          influence: 'DISADVANTAGE'
        }
      })
    }
  })

  it('keeps the contributor while the holder sees the attacker and drops it when it does not', async () => {
    const { attackAgainstContributors } = await defend(creatureHolder())
    const melee = attackAgainstContributors.filter(({ attackDomain }) => attackDomain === 'MELEE')
    const sight = (targetSeesAttacker: 'SEES' | 'UNSEEN') =>
      encounterAttackSightContributors({
        gameSystemId: DND5E_SYSTEM_ID,
        perception: {
          targetSeesAttacker,
          attackerSeesTarget: 'SEES',
          targetSenseLabels: [],
          attackerSenseLabels: [],
          attackerSenseDefinitionIds: []
        },
        attacksAgainst: melee
      }).map(({ sourceId }) => sourceId)
    expect(sight('SEES')).toEqual([DODGE_SOURCE_ID])
    expect(sight('UNSEEN')).not.toContain(DODGE_SOURCE_ID)
  })

  it('adds advantage to the Dexterity save only', async () => {
    const defended = await defend(creatureHolder())
    expect(dexteritySave(defended)).toMatchObject({
      rollMode: 'ADVANTAGE',
      contributors: [{ sourceId: DODGE_SOURCE_ID, influence: 'ADVANTAGE' }]
    })
    const other = (
      defended.targetDerivedFacts.savingThrowDefinitions as readonly {
        abilityDefinitionId: string
        rollMode: string
      }[]
    ).filter((row) => row.abilityDefinitionId !== DEXTERITY)
    expect(other.every((row) => row.rollMode === 'NORMAL')).toBe(true)
  })

  it('applies nothing without an active grant', async () => {
    const bare = buildMovementTarget({
      actor: srdCreatureActor({ id: HOLDER_ID, creature: ogre }),
      activeEffects: [],
      gameSystemId: SRD_SYSTEM_ID,
      campaignId: CAMPAIGN_ID,
      characterFacts: null
    })
    expect(await defend(bare)).toBe(bare)
  })
})

/** The Character target the Encounter builds: its policy folds the holder's active grants. */
function characterHolder(
  character: SrdCharacter,
  activeEffects: ActiveRuleEffectRecord[],
  conditionIds: readonly string[] = []
): MovementTarget {
  const effectiveRulePolicyOutput = resolveCharacterRulePolicyRollModes(
    evaluateDnd5e2014CharacterPolicy(withCharacterActiveGrants(character.facts, activeEffects)),
    vocabulary
  )
  return {
    characterFacts: null,
    actor: characterActor({ id: HOLDER_ID, characterId: testUuid(0xd5a3) }),
    activeEffects,
    state: { current: 10, temporary: 0, conditions: [...conditionIds], deathSaves: null },
    initialConditionRows: null,
    effectiveMaximumHitPoints: 10,
    damageInterceptions: [],
    baseScalarValues: {},
    effectiveScalarValues: {},
    baseRulePolicyOutput: null,
    perceptionSenses: [],
    effectiveRulePolicyOutput,
    targetDerivedFacts: { ...effectiveRulePolicyOutput },
    defenses: [],
    incomingDamage: { halved: false, saveForHalf: [], reductions: [] },
    sourceDefenses: [],
    conditionImmunityIds: [],
    sourceConditionImmunities: [],
    sourceSaves: [],
    spellSchoolImmunityIds: [],
    characterCurrentness: null,
    attackAgainstContributors: [],
    sourceSightSaves: [],
    conditionDefinitions: [],
    conditionMechanics: [],
    grantedAttackTraits: [],
    movementPassage: movementPassageOfModifiers(DND5E_SYSTEM_ID, []),
    featureModifiers: [],
    innateConditionIds: []
  }
}

describe('ATTACKS_AGAINST on a Character holder', () => {
  const fighter = evaluateSrdCharacter({
    race: 'Human',
    abilities: { DEXTERITY: 14 },
    classes: [{ label: 'Fighter', level: 1 }]
  })

  const holder = (conditionIds: readonly string[] = []) =>
    characterHolder(fighter, [dodge()], conditionIds)

  it("does not fold the restricted grants into the Character's own policy", () => {
    const { effectiveRulePolicyOutput } = holder()
    expect(dexteritySave(holder())).toMatchObject({ rollMode: 'NORMAL', contributors: [] })
    expect(effectiveRulePolicyOutput?.rollModes.attacks).toMatchObject({
      MELEE: 'NORMAL',
      RANGED: 'NORMAL'
    })
  })

  it('gives attacks against it disadvantage and its Dexterity save advantage', async () => {
    const defended = await defend(holder())
    expect(
      defended.attackAgainstContributors.map(({ attackDomain }) => attackDomain).sort()
    ).toEqual([...ATTACK_DOMAINS].sort())
    expect(dexteritySave(defended)).toMatchObject({
      rollMode: 'ADVANTAGE',
      contributors: [{ sourceId: DODGE_SOURCE_ID, influence: 'ADVANTAGE' }]
    })
  })

  it('applies nothing while it cannot act', async () => {
    const defended = await defend(holder([srdCondition('Incapacitated')]))
    expect(defended.attackAgainstContributors).toEqual([])
    expect(dexteritySave(defended)).toMatchObject({ rollMode: 'NORMAL' })
  })
})

describe('holder-state predicate HOLDER_ACTIVE_EFFECT (Mindless Rage)', () => {
  const berserker = evaluateSrdCharacter({
    classes: [{ label: 'Barbarian', level: 6, subclass: 'Path of the Berserker' }],
    features: [
      srdFeature({
        owner: 'SUBCLASS',
        classLabel: 'Barbarian',
        subclassLabel: 'Path of the Berserker',
        featureLabel: 'Mindless Rage',
        level: 6
      })
    ]
  })
  /** Rage as the Encounter holds it: the active effect keeps its authored effect id. */
  const rage = () => {
    const effect = rageEffect({ id: RAGE_ID, holderActorId: HOLDER_ID })
    return { ...effect, definition: { ...effect.definition, authoredEffectId: RAGE_EFFECT_ID } }
  }
  const immunities = async (activeEffects: ActiveRuleEffectRecord[]) =>
    (await defend(characterHolder(berserker, activeEffects))).sourceConditionImmunities
      .map(({ conditionTypeId }) => conditionTypeId)
      .sort()

  it('reads the authored ids of the effects the holder carries', async () => {
    const state = await encounterHolderState({
      target: characterHolder(berserker, [rage()]),
      gameSystemId: SRD_SYSTEM_ID,
      definitions: srdDefinitions,
      speedDefinitions: SRD_SPEEDS,
      runEffectsByActorId: new Map(),
      readTurnMovedFeet: async () => 0,
      readHeldConcentrationCount: async () => 0
    })
    expect(state.activeAuthoredEffectIds).toEqual([RAGE_EFFECT_ID])
  })

  it('makes the raging Berserker immune to charm and fright, and only while raging', async () => {
    expect(await immunities([rage()])).toEqual(
      [srdCondition('Charmed'), srdCondition('Frightened')].sort()
    )
    expect(await immunities([])).toEqual([])
    // Another effect the holder carries is not Rage.
    expect(await immunities([dodge()])).toEqual([])
  })
})

describe('holder-state predicate HOLDER_CONCENTRATION_COUNT (the double-Concentration ring)', () => {
  const PSYCHIC = SRD_DAMAGE_TYPES.find((type) => type.code === 'PSYCHIC')?.id ?? ''
  const ring = heldConcentrationVulnerabilityRing({
    number: 930,
    label: 'Ring Of Two Minds',
    damageTypeCode: 'PSYCHIC',
    min: 2
  })
  const wearer = (equipped: boolean) =>
    evaluateSrdCharacter({
      classes: [{ label: 'Wizard', level: 5 }],
      items: [{ label: ring.label, equipped }],
      extraEquipment: [ring]
    })
  const vulnerabilities = async (character: SrdCharacter, heldConcentrationCount: number) =>
    (
      await withEncounterHolderDefense({
        target: characterHolder(character, []),
        gameSystemId: SRD_SYSTEM_ID,
        definitions: srdDefinitions,
        speedDefinitions: SRD_SPEEDS,
        runEffectsByActorId: new Map(),
        readTurnMovedFeet: async () => 0,
        readHeldConcentrationCount: async () => heldConcentrationCount
      })
    ).defenses.filter(({ kind }) => kind === 'VULNERABILITY')

  it('does not fold the count-gated vulnerability into the Character itself', () => {
    expect(characterHolder(wearer(true), []).defenses).toEqual([])
  })

  it('gives vulnerability only while the holder keeps two Concentrations', async () => {
    expect(await vulnerabilities(wearer(true), 0)).toEqual([])
    expect(await vulnerabilities(wearer(true), 1)).toEqual([])
    expect(await vulnerabilities(wearer(true), 2)).toEqual([
      { kind: 'VULNERABILITY', damageTypeId: PSYCHIC }
    ])
  })

  it('gives nothing while the ring is not worn', async () => {
    expect(await vulnerabilities(wearer(false), 2)).toEqual([])
  })

  it('honors an upper bound on the count', async () => {
    const capped = heldConcentrationVulnerabilityRing({
      number: 931,
      label: 'Ring Of Exactly Two',
      damageTypeCode: 'PSYCHIC',
      min: 2,
      max: 2
    })
    const holder = evaluateSrdCharacter({
      classes: [{ label: 'Wizard', level: 5 }],
      items: [{ label: capped.label, equipped: true }],
      extraEquipment: [capped]
    })
    expect(await vulnerabilities(holder, 2)).toHaveLength(1)
    expect(await vulnerabilities(holder, 3)).toEqual([])
  })

  it('reads the count from the holder state', async () => {
    const state = await encounterHolderState({
      target: characterHolder(wearer(true), []),
      gameSystemId: SRD_SYSTEM_ID,
      definitions: srdDefinitions,
      speedDefinitions: SRD_SPEEDS,
      runEffectsByActorId: new Map(),
      readTurnMovedFeet: async () => 0,
      readHeldConcentrationCount: async () => 2
    })
    expect(state.heldConcentrationCount).toBe(2)
  })
})

describe("an active effect's damage defense that its holder's state decides (RULES-9.T10)", () => {
  const FIRE = SRD_DAMAGE_TYPES.find((type) => type.code === 'FIRE')?.id ?? ''
  /** Protection from Energy's resistance, held only while Dodge's own restrictions hold. */
  const guardedResistance = (): ActiveRuleEffectRecord => {
    const [restrictions] = dodge().definition.stateContributions.flatMap((contribution) =>
      contribution.kind === 'MODIFIER_GRANT'
        ? contribution.modifiers.map((modifier) => modifier.restrictions)
        : []
    )
    if (!restrictions?.length) throw new Error('Dodge restricts its grants to the holder state.')
    const effect = protectionFromEnergyEffect({
      id: testUuid(0xd5a6),
      holderActorId: HOLDER_ID,
      energyLabel: 'Fire'
    })
    return {
      ...effect,
      definition: {
        ...effect.definition,
        stateContributions: effect.definition.stateContributions.map((contribution) =>
          contribution.kind === 'MODIFIER_GRANT'
            ? {
                ...contribution,
                modifiers: contribution.modifiers.map((modifier) => ({ ...modifier, restrictions }))
              }
            : contribution
        )
      }
    }
  }
  const fighter = evaluateSrdCharacter({ classes: [{ label: 'Fighter', level: 1 }] })
  const holders = {
    Creature: (conditionIds: readonly string[]) =>
      buildMovementTarget({
        actor: srdCreatureActor({ id: HOLDER_ID, creature: ogre, conditionIds }),
        activeEffects: [guardedResistance()],
        gameSystemId: SRD_SYSTEM_ID,
        campaignId: CAMPAIGN_ID,
        characterFacts: null
      }),
    Character: (conditionIds: readonly string[]) =>
      characterHolder(fighter, [guardedResistance()], conditionIds)
  }

  it.each(['Creature', 'Character'] as const)(
    'gives a %s the defense only while the restriction holds',
    async (kind) => {
      expect(holders[kind]([]).defenses).toEqual([])
      expect((await defend(holders[kind]([]))).defenses).toEqual([
        { kind: 'RESISTANCE', damageTypeId: FIRE }
      ])
      expect((await defend(holders[kind]([srdCondition('Incapacitated')]))).defenses).toEqual([])
    }
  )
})

describe('holder-state predicates CAN_ACT and SPEED_ABOVE_ZERO', () => {
  const state = (conditionIds: readonly string[]) =>
    encounterHolderState({
      target: creatureHolder(conditionIds),
      gameSystemId: SRD_SYSTEM_ID,
      definitions: srdDefinitions,
      speedDefinitions: SRD_SPEEDS,
      runEffectsByActorId: new Map(),
      readTurnMovedFeet: async () => 0,
      readHeldConcentrationCount: async () => 0
    })

  it('CAN_ACT fails once a condition suppresses the actor-action capability', async () => {
    expect(await state([])).toMatchObject({ canAct: true })
    expect(await state([srdCondition('Incapacitated')])).toMatchObject({ canAct: false })
    expect(await state([srdCondition('Stunned')])).toMatchObject({ canAct: false })
  })

  it('SPEED_ABOVE_ZERO fails when condition mechanics set every speed to 0', async () => {
    expect(await state([])).toMatchObject({ speedAboveZero: true })
    const restrained = await defend(
      await withEncounterConditionMechanics({
        target: creatureHolder([srdCondition('Restrained')]),
        gameSystemId: SRD_SYSTEM_ID,
        definitions: srdDefinitions
      })
    )
    expect(restrained.attackAgainstContributors).toEqual([])
    // Restrained gives Dexterity saves disadvantage itself; Dodge's advantage is not among them.
    expect(dexteritySave(restrained)).toMatchObject({ rollMode: 'DISADVANTAGE' })
    expect(
      (
        (dexteritySave(restrained) ?? { contributors: [] }).contributors as readonly {
          sourceId: string
        }[]
      ).map(({ sourceId }) => sourceId)
    ).not.toContain(DODGE_SOURCE_ID)
  })

  it('fails the read on a Creature speed that is not a typed length', async () => {
    const scores = {
      STRENGTH: 11,
      DEXTERITY: 12,
      CONSTITUTION: 12,
      INTELLIGENCE: 10,
      WISDOM: 10,
      CHARISMA: 10
    }
    const malformed = (speeds: unknown[]) =>
      buildMovementTarget({
        actor: creatureActor({
          id: HOLDER_ID,
          currentHitPoints: 7,
          maxHitPoints: 11,
          tempHitPoints: 0,
          conditions: [],
          snapshot: {
            payload: {
              size: 'MEDIUM',
              naturalArmorBonus: 1,
              abilityScores: scores,
              speeds,
              senses: [],
              damageDefenses: [],
              conditionImmunities: []
            },
            ruleFacts: creatureRuleFacts(scores)
          }
        }),
        activeEffects: [],
        gameSystemId: SRD_SYSTEM_ID,
        campaignId: CAMPAIGN_ID,
        characterFacts: null
      })
    // The target reads its speeds when built, so building it is part of the read.
    const read = async (speeds: unknown[]) =>
      encounterHolderState({
        target: malformed(speeds),
        gameSystemId: SRD_SYSTEM_ID,
        definitions: srdDefinitions,
        speedDefinitions: SRD_SPEEDS,
        runEffectsByActorId: new Map(),
        readTurnMovedFeet: async () => 0,
        readHeldConcentrationCount: async () => 0
      })
    await expect(read([{ speedId: WALK_ID, amount: 30, unit: 'FEET' }])).resolves.toMatchObject({
      speedAboveZero: true
    })
    await expect(read([{ speedId: WALK_ID, amount: 'fast', unit: 'FEET' }])).rejects.toThrow(
      /amount/
    )
    await expect(read([{ speedId: WALK_ID, amount: 30, unit: 'FURLONGS' }])).rejects.toThrow(/unit/)
    await expect(read([{ speedId: testUuid(0xd5a4), amount: 30, unit: 'FEET' }])).rejects.toThrow(
      `Speed ${testUuid(0xd5a4)} is not in the System speed vocabulary.`
    )
  })

  it('a restriction with a condition other than the holder-state ones fails closed', () => {
    const [activeEffect] = [dodge()]
    const closed = activeEffect.definition.stateContributions.map((contribution) =>
      contribution.kind === 'MODIFIER_GRANT'
        ? {
            ...contribution,
            modifiers: contribution.modifiers.map((modifier) => ({
              ...modifier,
              restrictions: modifier.restrictions.map((group) => ({
                ...group,
                conditions: [
                  ...group.conditions,
                  { ...group.conditions[0]!, kind: 'UNSUPPORTED' as const }
                ]
              }))
            }))
          }
        : contribution
    )
    const effects = [
      { ...activeEffect, definition: { ...activeEffect.definition, stateContributions: closed } }
    ]
    expect(
      encounterAttackAgainstContributors({
        holderActorId: HOLDER_ID,
        effects: effects,
        grantFold: null,
        holderState: {
          kind: 'CHARACTER',
          creatureTypeIds: [],
          canAct: true,
          speedAboveZero: true,
          freeHand: true,
          stowableHeldItemInstanceId: null,
          turnMovement: { usedFeet: 0, speedFeet: 30 },
          activeAuthoredEffectIds: [],
          heldConcentrationCount: 0
        }
      })
    ).toEqual([])
    expect(
      encounterAttackAgainstContributors({
        holderActorId: HOLDER_ID,
        effects: [activeEffect],
        grantFold: null,
        holderState: {
          kind: 'CHARACTER',
          creatureTypeIds: [],
          canAct: true,
          speedAboveZero: true,
          freeHand: true,
          stowableHeldItemInstanceId: null,
          turnMovement: { usedFeet: 0, speedFeet: 30 },
          activeAuthoredEffectIds: [],
          heldConcentrationCount: 0
        }
      })
    ).toHaveLength(ATTACK_DOMAINS.length)
  })

  it('an INCLUDE predicate holds only while the state is true', () => {
    const [activeEffect] = [dodge()]
    const holds = (canAct: boolean, speedAboveZero: boolean) =>
      encounterAttackAgainstContributors({
        holderActorId: HOLDER_ID,
        effects: [activeEffect!],
        grantFold: null,
        holderState: {
          kind: 'CHARACTER',
          creatureTypeIds: [],
          canAct,
          speedAboveZero,
          freeHand: true,
          stowableHeldItemInstanceId: null,
          turnMovement: { usedFeet: 0, speedFeet: 30 },
          activeAuthoredEffectIds: [],
          heldConcentrationCount: 0
        }
      }).length > 0
    expect(holds(true, true)).toBe(true)
    expect(holds(false, true)).toBe(false)
    expect(holds(true, false)).toBe(false)
  })
})

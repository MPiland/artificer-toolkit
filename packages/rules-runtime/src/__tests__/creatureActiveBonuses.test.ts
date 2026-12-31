import { describe, expect, it } from 'vitest'
import type { ActiveRuleEffectRecord } from '@artificer-toolkit/schema/projections/activeRuleEffectPersistence'
import { systemAuthoredDtoSchema } from '@artificer-toolkit/schema/vocabulary/system'
import type { EffectAuthored } from '@artificer-toolkit/shared/authored'
import { greatclub } from '@artificer-toolkit/source-data/srd/equipment/greatclub.js'
import { spellEffectsAsCast } from '@artificer-toolkit/shared/compilers'
import { bless } from '@artificer-toolkit/source-data/srd/spells/bless.js'
import { divineFavor } from '@artificer-toolkit/source-data/srd/spells/divine-favor.js'
import { guidance } from '@artificer-toolkit/source-data/srd/spells/guidance.js'
import { magicWeapon } from '@artificer-toolkit/source-data/srd/spells/magic-weapon.js'
import { slow } from '@artificer-toolkit/source-data/srd/spells/slow.js'
import { wardingBond } from '@artificer-toolkit/source-data/srd/spells/warding-bond.js'
import {
  SRD_ABILITY_DEFINITION_IDS,
  SRD_ATHLETICS_SKILL_ID,
  SRD_SPEEDS,
  SRD_SYSTEM_ID,
  srdSystemRecord
} from '@artificer-toolkit/source-data/srd/vocabulary.js'

import { withCharacterActiveGrants } from '../character/characterRuleEvaluation.js'
import { freezeEncounterActorCheck } from '../encounterBasicActionCheck.js'
import { snapshotCreatureEquipmentItems } from '../encounterCreatureEquipmentSources.js'
import { buildMovementTarget } from '../encounterMovementTargets.js'
import { evaluateDnd5e2014CharacterPolicy } from '../systems/dnd5e/characterPolicy.js'
import {
  SRD,
  damageExpression,
  evaluateSrdCharacter,
  itemAction,
  srdByLabel
} from '../testing/dnd5eSrdCharacter.js'
import {
  CAMPAIGN_ID,
  creatureActor,
  creatureFeature,
  creatureRuleFacts,
  srdCreatureActor,
  testUuid
} from '../testing/dnd5eSrdEncounter.js'
import { withGrantModifiers } from '../testing/modifierGrantFixture.js'
import { blessEffect, plannedGrantEffect } from './antitoxinEffectFixture.js'
import {
  QUILL_VOLLEY_ID,
  creatureActor as quillBeast,
  prepareCreatureAction,
  quillVolley,
  settleCreatureAction
} from './encounterCreatureAction.js'

/**
 * RULES-7: a flat bonus or penalty an Active Effect gives to saves, ability checks, attack rolls or
 * damage reaches a Creature's rolls through the fold and readers a Character's rolls use.
 */
const system = systemAuthoredDtoSchema.parse(srdSystemRecord)
const HOLDER_ID = testUuid(0xcb01)
const TARGET_ID = testUuid(0xcb02)
const WALK_SPEED_ID = SRD_SPEEDS.find(({ code }) => code === 'WALK')?.id
const ABILITY_CODES = Object.keys(SRD_ABILITY_DEFINITION_IDS) as Array<
  keyof typeof SRD_ABILITY_DEFINITION_IDS
>
const scores = {
  STRENGTH: 14,
  DEXTERITY: 12,
  CONSTITUTION: 12,
  INTELLIGENCE: 10,
  WISDOM: 10,
  CHARISMA: 10
}
const FLAT_TWO = { modifierKind: 'BONUS', payload: { valueKind: 'FIXED', amount: 2 } } as const

/** `effect` as the real compiler plans its grant, held by the Creature. */
function held(effect: EffectAuthored | undefined, index: number, sourceLabel: string) {
  return plannedGrantEffect({
    id: testUuid(0xcb10 + index),
    holderActorId: HOLDER_ID,
    effect,
    sourceLabel
  })
}
const wardingBondHeld = (index = 0) =>
  held(spellEffectsAsCast(wardingBond)[0], index, wardingBond.label)
const slowHeld = () => held(spellEffectsAsCast(slow)[0], 2, slow.label)
/** Homebrew: Bless authored as a flat +2 to attack rolls where the spell rolls a d4. */
const warChant = () =>
  held(withGrantModifiers(spellEffectsAsCast(bless)[0], FLAT_TWO), 3, 'War Chant')
/** Homebrew: Warding Bond authored at +2, its copies adding when the author says so. */
const twinWard = (index: number, stacking?: 'ADDITIVE') =>
  held(
    withGrantModifiers(spellEffectsAsCast(wardingBond)[0], {
      payload: { valueKind: 'FIXED', amount: 2 },
      ...(stacking && { stacking })
    }),
    index,
    'Twin Ward'
  )
/** Homebrew: Divine Favor authored as a flat +2 damage where the spell rolls a d4. */
const keenEdge = () =>
  held(withGrantModifiers(spellEffectsAsCast(divineFavor)[0], FLAT_TWO), 5, 'Keen Edge')
/** Homebrew: Guidance authored as a flat +2 where the cantrip rolls a d4 (any ability check). */
const steadyHand = () =>
  held(withGrantModifiers(spellEffectsAsCast(guidance)[0], FLAT_TWO), 6, 'Steady Hand')

const npc = creatureActor({
  id: HOLDER_ID,
  currentHitPoints: 11,
  maxHitPoints: 11,
  tempHitPoints: 0,
  conditions: [],
  snapshot: {
    payload: {
      size: 'MEDIUM',
      naturalArmorBonus: 1,
      abilityScores: scores,
      speeds: [{ speedId: WALK_SPEED_ID, amount: 30, unit: 'FEET' }],
      senses: [],
      damageVulnerabilities: [],
      damageResistances: [],
      damageImmunities: [],
      conditionImmunities: []
    },
    ruleFacts: {
      ...creatureRuleFacts(scores),
      checkTotals: { [SRD_ATHLETICS_SKILL_ID]: 4 }
    }
  }
})

function npcTarget(activeEffects: ActiveRuleEffectRecord[]) {
  return buildMovementTarget({
    actor: npc,
    activeEffects,
    gameSystemId: SRD_SYSTEM_ID,
    campaignId: CAMPAIGN_ID,
    characterFacts: null
  })
}

/** The NPC's flat save modifier per ability code, read from its plain saving throw rows. */
function npcSaves(activeEffects: ActiveRuleEffectRecord[]) {
  const rows = npcTarget(activeEffects).targetDerivedFacts.savingThrowDefinitions as {
    abilityDefinitionId: string
    modifier: number
    conditionIds?: readonly string[]
  }[]
  return Object.fromEntries(
    ABILITY_CODES.map((code) => [
      code,
      rows.find(
        (row) =>
          row.abilityDefinitionId === SRD_ABILITY_DEFINITION_IDS[code] &&
          (row.conditionIds ?? []).length === 0
      )?.modifier
    ])
  )
}
const npcStatBlock = (activeEffects: ActiveRuleEffectRecord[]) =>
  npcTarget(activeEffects).targetDerivedFacts.statBlock as {
    armorClass?: number
    speeds?: { speedId: string; amount: number }[]
  }

const fighter = evaluateSrdCharacter({
  abilities: { STRENGTH: 16 },
  classes: [{ label: 'Fighter', level: 1 }],
  items: [{ label: 'Longsword' }, { label: 'Longbow' }]
})
/** The Fighter holding `effects`: its evaluated policy and its actions. */
function fighterWith(effects: readonly ActiveRuleEffectRecord[]) {
  const facts = withCharacterActiveGrants(fighter.facts, effects)
  return { ...fighter, facts, output: evaluateDnd5e2014CharacterPolicy(facts) }
}
function fighterSaves(effects: readonly ActiveRuleEffectRecord[]) {
  const { savingThrows } = fighterWith(effects).output.derivedStats
  return Object.fromEntries(savingThrows.map((save) => [save.abilityId, save.total.effective]))
}
/** What `effects` add to each of the Fighter's saves. */
function fighterSaveDeltas(effects: readonly ActiveRuleEffectRecord[]) {
  const plain = fighterSaves([])
  const changed = fighterSaves(effects)
  return Object.fromEntries(ABILITY_CODES.map((code) => [code, changed[code]! - plain[code]!]))
}
function npcSaveDeltas(effects: ActiveRuleEffectRecord[]) {
  const plain = npcSaves([])
  const changed = npcSaves(effects)
  return Object.fromEntries(ABILITY_CODES.map((code) => [code, changed[code]! - plain[code]!]))
}
/** The Fighter's attack bonus and damage expression with `label`, holding `effects`. */
function fighterAttack(
  label: string,
  attackKind: 'MELEE' | 'RANGED',
  effects: readonly ActiveRuleEffectRecord[]
) {
  const { decision } = itemAction(fighterWith(effects), label, {
    attackKind,
    ...(attackKind === 'MELEE' && { grip: 'ONE_HANDED' as const })
  })
  return { attack: decision.mechanic.attackBonus, damage: damageExpression(decision) }
}

describe('a Creature’s saving throws under a flat save grant', () => {
  it('adds Warding Bond’s +1 to every save of an NPC, as it does to a Character’s', () => {
    expect(npcSaves([])).toEqual({
      STRENGTH: 2,
      DEXTERITY: 1,
      CONSTITUTION: 1,
      INTELLIGENCE: 0,
      WISDOM: 0,
      CHARISMA: 0
    })
    expect(npcSaves([wardingBondHeld()])).toEqual({
      STRENGTH: 3,
      DEXTERITY: 2,
      CONSTITUTION: 2,
      INTELLIGENCE: 1,
      WISDOM: 1,
      CHARISMA: 1
    })
    expect(npcSaveDeltas([wardingBondHeld()])).toEqual(fighterSaveDeltas([wardingBondHeld()]))
  })

  it('raises the armor class by Warding Bond’s +1 once: the save reader takes no AC grant', () => {
    expect(npcStatBlock([]).armorClass).toBe(12)
    expect(npcStatBlock([wardingBondHeld()]).armorClass).toBe(13)
  })

  it('takes Slow’s -2 from Dexterity saves only, with its AC and speed changes applied once', () => {
    const slowed = [slowHeld()]
    expect(npcSaveDeltas(slowed)).toEqual({
      STRENGTH: 0,
      DEXTERITY: -2,
      CONSTITUTION: 0,
      INTELLIGENCE: 0,
      WISDOM: 0,
      CHARISMA: 0
    })
    expect(npcSaveDeltas(slowed)).toEqual(fighterSaveDeltas(slowed))
    expect(npcStatBlock(slowed).armorClass).toBe(10)
    expect(npcStatBlock(slowed).speeds).toMatchObject([{ speedId: WALK_SPEED_ID, amount: 15 }])
  })

  it('counts one effect held twice once, and the other still counts when one ends', () => {
    const twice = [wardingBondHeld(0), wardingBondHeld(1)]
    expect(npcSaves(twice).WISDOM).toBe(1)
    expect(npcSaves([twice[1]!]).WISDOM).toBe(1)
    expect(npcSaveDeltas(twice)).toEqual(fighterSaveDeltas(twice))
  })

  it('leaves a rolled die to the dice: Bless adds its d4 and no flat bonus', () => {
    const blessed = blessEffect({ id: testUuid(0xcb20), holderActorId: HOLDER_ID })
    expect(npcSaves([blessed])).toEqual(npcSaves([]))
    expect(npcSaves([blessed, wardingBondHeld()]).WISDOM).toBe(1)
    expect(
      npcTarget([blessed, wardingBondHeld()]).targetDerivedFacts.savingThrowAddedDice
    ).toMatchObject({
      [SRD_ABILITY_DEFINITION_IDS.WISDOM]: [{ label: 'Bless', count: 1, faces: 4, sign: 'ADD' }]
    })
  })

  it('reads an authored homebrew flat save bonus, and adds copies the author marks additive', () => {
    expect(npcSaveDeltas([twinWard(3)])).toEqual(fighterSaveDeltas([twinWard(3)]))
    expect(npcSaveDeltas([twinWard(3)]).CHARISMA).toBe(2)
    const additive = [twinWard(3, 'ADDITIVE'), twinWard(4, 'ADDITIVE')]
    expect(npcSaveDeltas(additive).CHARISMA).toBe(4)
    expect(npcSaveDeltas(additive)).toEqual(fighterSaveDeltas(additive))
  })
})

describe('a Creature’s ability checks under a flat check grant', () => {
  const frozenModifier = (
    check: { checkKind: 'ABILITY' | 'SKILL'; checkDefinitionId: string },
    activeEffects: ActiveRuleEffectRecord[]
  ) =>
    freezeEncounterActorCheck({
      gameSystemId: SRD_SYSTEM_ID,
      system,
      check,
      actor: npcTarget(activeEffects)
    }).d20.modifier
  const STRENGTH_CHECK = {
    checkKind: 'ABILITY' as const,
    checkDefinitionId: SRD_ABILITY_DEFINITION_IDS.STRENGTH
  }
  const ATHLETICS_CHECK = { checkKind: 'SKILL' as const, checkDefinitionId: SRD_ATHLETICS_SKILL_ID }

  it('adds a flat check bonus to a plain ability check and to a stated skill total', () => {
    expect(frozenModifier(STRENGTH_CHECK, [])).toBe(2)
    expect(frozenModifier(STRENGTH_CHECK, [steadyHand()])).toBe(4)
    expect(frozenModifier(ATHLETICS_CHECK, [])).toBe(4)
    expect(frozenModifier(ATHLETICS_CHECK, [steadyHand()])).toBe(6)
  })

  it('adds what the same grant adds to a Character’s Strength check', () => {
    const strengthCheck = (effects: readonly ActiveRuleEffectRecord[]) =>
      fighterWith(effects).output.derivedStats.abilities.find(
        ({ abilityId }) => abilityId === 'STRENGTH'
      )!.check.effective
    expect(strengthCheck([steadyHand()]) - strengthCheck([])).toBe(2)
  })

  it('leaves a save grant and a rolled check die out of the flat check modifier', () => {
    const guided = held(spellEffectsAsCast(guidance)[0], 7, guidance.label)
    expect(frozenModifier(STRENGTH_CHECK, [wardingBondHeld(), guided])).toBe(2)
  })
})

describe('a Creature’s attack under a flat attack or damage grant', () => {
  const ogre = srdByLabel(SRD.creatures, 'Ogre')

  /** A +5 ranged Quill Volley (3 piercing on a hit) at the Ogre (AC 11), under `effects`. */
  async function quillShot(effects: readonly ActiveRuleEffectRecord[], rolls: number[]) {
    const prepared = await prepareCreatureAction({
      actor: quillBeast({
        id: HOLDER_ID,
        label: 'Quill Beast',
        features: [quillVolley({ charges: 1, cost: 1, rangeFeet: 80 })]
      }),
      target: srdCreatureActor({ id: TARGET_ID, creature: ogre }),
      actorActiveEffects: effects,
      featureId: QUILL_VOLLEY_ID,
      overridable: true
    })
    return (await settleCreatureAction({ prepared, rolls })).execution
  }

  it('adds a flat attack bonus to the roll: a natural 4 + 5 + 2 = 11 hits AC 11', async () => {
    const plain = await quillShot([], [3])
    expect(plain.d20).toMatchObject({ rawFaces: [4], total: 9 })
    expect(plain.applications).toEqual([])

    const chanted = await quillShot([warChant()], [3])
    expect(chanted.d20).toMatchObject({ rawFaces: [4], total: 11 })
    expect(chanted.applications).toMatchObject([{ kind: 'DAMAGE', requestedAmount: 3 }])
    // The same grant adds the same +2 to a Character's ranged attack, and nothing to its damage.
    const bow = fighterAttack('Longbow', 'RANGED', [])
    expect(fighterAttack('Longbow', 'RANGED', [warChant()])).toEqual({
      attack: bow.attack! + 2,
      damage: bow.damage
    })
  })

  it('adds Bless’s d4 and the flat bonus each once: 4 + 5 + 2 + 3 = 14', async () => {
    const blessed = blessEffect({ id: testUuid(0xcb21), holderActorId: HOLDER_ID })
    const execution = await quillShot([blessed, warChant()], [3, 2])
    expect(execution.d20).toMatchObject({
      rawFaces: [4],
      total: 14,
      addedDice: [{ label: 'Bless', count: 1, faces: 4, sign: 'ADD', rolledFaces: [3] }]
    })
  })

  it('keeps a grant to its attack domain: a melee-only bonus leaves the ranged volley alone', async () => {
    const chant = warChant()
    const meleeOnly: ActiveRuleEffectRecord = {
      ...chant,
      definition: {
        ...chant.definition,
        stateContributions: chant.definition.stateContributions.map((contribution) =>
          contribution.kind === 'MODIFIER_GRANT'
            ? {
                ...contribution,
                modifiers: contribution.modifiers.filter(
                  ({ domain }) => domain.attackDomain === 'MELEE'
                )
              }
            : contribution
        )
      }
    }
    expect((await quillShot([meleeOnly], [3])).d20).toMatchObject({ rawFaces: [4], total: 9 })
    const sword = fighterAttack('Longsword', 'MELEE', [])
    const bow = fighterAttack('Longbow', 'RANGED', [])
    expect(fighterAttack('Longsword', 'MELEE', [meleeOnly]).attack).toBe(sword.attack! + 2)
    expect(fighterAttack('Longbow', 'RANGED', [meleeOnly]).attack).toBe(bow.attack)
  })

  describe('an item-bound grant (Magic Weapon)', () => {
    const ogreActor = srdCreatureActor({ id: HOLDER_ID, creature: ogre })
    const club = snapshotCreatureEquipmentItems(ogreActor).find(
      ({ source }) => source.compiled.id === greatclub.id
    )
    if (!club) throw new Error('The SRD Ogre holds no Greatclub.')

    /** Magic Weapon at 2nd level (+1), bound to `itemInstanceId`; unbound when null. */
    function magicWeaponOn(itemInstanceId: string | null): ActiveRuleEffectRecord {
      const planned = plannedGrantEffect({
        id: testUuid(0xcb30),
        holderActorId: HOLDER_ID,
        effect: spellEffectsAsCast(magicWeapon)[0],
        sourceLabel: magicWeapon.label,
        spellCastLevel: 2
      })
      if (itemInstanceId === null) return planned
      return {
        ...planned,
        definition: {
          ...planned.definition,
          stateContributions: planned.definition.stateContributions.map((contribution) =>
            contribution.kind === 'MODIFIER_GRANT'
              ? {
                  ...contribution,
                  boundItem: {
                    kind: 'EQUIPMENT_INSTANCE' as const,
                    equipmentId: greatclub.id,
                    itemInstanceId
                  }
                }
              : contribution
          )
        }
      }
    }

    /**
     * The Ogre's Greatclub (+6, 2d8 + 4) at a Goblin (AC 15) under `effects`: the d20 shows `face`,
     * and a hit rolls two damage faces of 1.
     */
    async function greatclubSwing(
      effects: readonly ActiveRuleEffectRecord[],
      face: number,
      hits: boolean
    ) {
      const prepared = await prepareCreatureAction({
        actor: ogreActor,
        target: srdCreatureActor({ id: TARGET_ID, creature: srdByLabel(SRD.creatures, 'Goblin') }),
        actorActiveEffects: effects,
        featureId: creatureFeature(ogre, 'Greatclub').id,
        overridable: true
      })
      const rolls = hits ? [face - 1, 0, 0] : [face - 1]
      return (await settleCreatureAction({ prepared, rolls })).execution
    }

    it('adds +1 to hit and damage with the bound weapon: 8 + 6 + 1 = 15, 2 + 4 + 1 = 7', async () => {
      const plain = await greatclubSwing([], 8, false)
      expect(plain.d20).toMatchObject({ rawFaces: [8], total: 14 })
      expect(plain.applications).toEqual([])

      const enchanted = await greatclubSwing([magicWeaponOn(club.entry.id)], 8, true)
      expect(enchanted.d20).toMatchObject({ rawFaces: [8], total: 15 })
      expect(enchanted.applications).toMatchObject([{ kind: 'DAMAGE', requestedAmount: 7 }])
    })

    it('adds a flat damage bonus to the hit and none to the roll: 2 + 4 + 2 = 8', async () => {
      const plain = await greatclubSwing([], 9, true)
      expect(plain.d20).toMatchObject({ rawFaces: [9], total: 15 })
      expect(plain.applications).toMatchObject([{ kind: 'DAMAGE', requestedAmount: 6 }])
      const edged = await greatclubSwing([keenEdge()], 9, true)
      expect(edged.d20).toMatchObject({ rawFaces: [9], total: 15 })
      expect(edged.applications).toMatchObject([{ kind: 'DAMAGE', requestedAmount: 8 }])
      // The same grant adds the same +2 to a Character's weapon damage, and nothing to its roll.
      const sword = fighterAttack('Longsword', 'MELEE', [])
      const [dice, bonus] = sword.damage.split(' + ')
      expect(fighterAttack('Longsword', 'MELEE', [keenEdge()])).toEqual({
        attack: sword.attack,
        damage: dice + ' + ' + (Number(bonus) + 2)
      })
    })

    it('adds nothing bound to another item, or bound to none (a source-scoped grant)', async () => {
      for (const effect of [magicWeaponOn('another-item'), magicWeaponOn(null)])
        expect((await greatclubSwing([effect], 8, false)).d20).toMatchObject({
          rawFaces: [8],
          total: 14
        })
      // A Character's unbound copy adds nothing to its weapon either.
      expect(fighterAttack('Longsword', 'MELEE', [magicWeaponOn(null)])).toEqual(
        fighterAttack('Longsword', 'MELEE', [])
      )
    })
  })
})

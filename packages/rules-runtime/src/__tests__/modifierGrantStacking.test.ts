import { describe, expect, it } from 'vitest'
import type { SpellAuthored } from '@artificer-toolkit/shared/subjects/authored'
import type { ActiveRuleEffectRecord } from '@artificer-toolkit/schema/projections/activeRuleEffectPersistence'
import { NO_DEATH_SAVES } from '@artificer-toolkit/schema/subjects/characterState'
import { spellEffectsAsCast } from '@artificer-toolkit/shared/compilers'
import { haste } from '@artificer-toolkit/source-data/srd/spells/haste.js'
import { huntersMark } from '@artificer-toolkit/source-data/srd/spells/hunters-mark.js'
import { passWithoutTrace } from '@artificer-toolkit/source-data/srd/spells/pass-without-trace.js'
import { shieldOfFaith } from '@artificer-toolkit/source-data/srd/spells/shield-of-faith.js'
import { slow } from '@artificer-toolkit/source-data/srd/spells/slow.js'
import {
  SRD_ATHLETICS_SKILL_ID,
  SRD_SPEEDS,
  SRD_STEALTH_SKILL_ID
} from '@artificer-toolkit/source-data/srd/vocabulary.js'

import {
  activeAttackRollDice,
  activeDamageDice,
  activeFixedGrantTotal,
  countingModifierGrants,
  createdHitPointMaximumRaise,
  effectiveHitPointMaximum
} from '../character/activeEffectGrantTotals.js'
import { withCharacterActiveGrants } from '../character/characterRuleEvaluation.js'
import { planEncounterMaintenanceOwner } from '../encounterActionMaintenance.js'
import {
  withActiveGrantSpeeds,
  withCreatureActiveGrantArmorClass,
  withCreatureActiveGrantSkillTotal
} from '../encounterActiveGrants.js'
import { evaluateDnd5e2014CharacterPolicy } from '../systems/dnd5e/characterPolicy.js'
import { evaluateSrdCharacter } from '../testing/dnd5eSrdCharacter.js'
import { testUuid } from '../testing/dnd5eSrdEncounter.js'
import { aidAtSecondLevel, withGrantModifiers } from '../testing/modifierGrantFixture.js'
import {
  blessEffect,
  plannedGrantEffect,
  shimmeringShieldEffect,
  speedFractionEffect
} from './antitoxinEffectFixture.js'

/**
 * The same effect held more than once from separate uses does not add to itself: the most potent
 * copy counts and another takes over when it ends. Every case runs a real SRD effect through the
 * real compiler and the folds the table reads; a varied copy changes only the value named.
 */

const HOLDER_ID = testUuid(0xd001)
const WALK_SPEED_ID = SRD_SPEEDS.find(({ code }) => code === 'WALK')?.id
const walking = (amount: number) => [{ speedId: WALK_SPEED_ID, amount, unit: 'FEET' }]

const held = (
  id: number,
  spell: Pick<SpellAuthored, 'label' | 'castingTime' | 'effects'>,
  sourceActorId?: string
) =>
  plannedGrantEffect({
    id: testUuid(id),
    holderActorId: HOLDER_ID,
    effect: spellEffectsAsCast(spell)[0],
    sourceLabel: spell.label,
    ...(sourceActorId && { sourceActorId })
  })
const shieldOfFaithFrom = (id: number) => held(id, shieldOfFaith)
const aidOf = (id: number, amount: number) =>
  plannedGrantEffect({
    id: testUuid(id),
    holderActorId: HOLDER_ID,
    effect: withGrantModifiers(aidAtSecondLevel(), { payload: { valueKind: 'FIXED', amount } }),
    sourceLabel: 'Aid'
  })

/** `effect` as another row, each of its modifier grants changed by `change`. */
function variedRow(
  effect: ActiveRuleEffectRecord,
  id: number,
  change: (
    grant: Extract<
      ActiveRuleEffectRecord['definition']['stateContributions'][number],
      { kind: 'MODIFIER_GRANT' }
    >
  ) => void
): ActiveRuleEffectRecord {
  const copy = { ...structuredClone(effect), id: testUuid(id) }
  for (const contribution of copy.definition.stateContributions)
    if (contribution.kind === 'MODIFIER_GRANT') change(contribution)
  return copy
}

const fighter = evaluateSrdCharacter({
  race: 'Human',
  abilities: { CONSTITUTION: 14 },
  classes: [{ label: 'Fighter', level: 1 }]
})
const characterPolicy = (effects: readonly ActiveRuleEffectRecord[]) =>
  evaluateDnd5e2014CharacterPolicy(withCharacterActiveGrants(fighter.facts, effects))
const characterArmorClass = (effects: readonly ActiveRuleEffectRecord[]) =>
  characterPolicy(effects).derivedStats.armorClass.effective
const characterWalk = (effects: readonly ActiveRuleEffectRecord[]) =>
  characterPolicy(effects).movement.speeds.find(({ speedId }) => speedId === WALK_SPEED_ID)?.amount

describe('one effect held twice from separate uses', () => {
  it('raises a Creature and a Character armor class once under two Shield of Faith', () => {
    const twice = [shieldOfFaithFrom(1), shieldOfFaithFrom(2)]
    expect(withCreatureActiveGrantArmorClass(12, twice)).toBe(14)
    expect(characterArmorClass(twice)).toBe(characterArmorClass([]) + 2)
    // When one ends, the other still holds the bonus.
    expect(withCreatureActiveGrantArmorClass(12, [twice[1]!])).toBe(14)
    expect(characterArmorClass([twice[1]!])).toBe(characterArmorClass([]) + 2)
  })

  it('counts once a creature that one use named twice', () => {
    const caster = testUuid(0xd002)
    const named = [held(52, shieldOfFaith, caster), held(53, shieldOfFaith, caster)]
    expect(withCreatureActiveGrantArmorClass(12, named)).toBe(14)
    expect(characterArmorClass(named)).toBe(characterArmorClass([]) + 2)
  })

  it('counts every modifier of one row, and each once across two rows (Haste)', () => {
    const once = [held(3, haste)]
    const twice = [...once, held(4, haste)]
    for (const effects of [once, twice]) {
      expect(withCreatureActiveGrantArmorClass(12, effects)).toBe(14)
      expect(withActiveGrantSpeeds(walking(30), effects)).toEqual(walking(60))
      expect(characterArmorClass(effects)).toBe(characterArmorClass([]) + 2)
      expect(characterWalk(effects)).toBe((characterWalk([]) ?? 0) * 2)
    }
  })

  it('counts the larger flat amount whatever the order, and the other when it ends (Aid)', () => {
    const weaker = aidOf(5, 5)
    const stronger = aidOf(6, 10)
    expect(effectiveHitPointMaximum(12, [weaker, stronger], null)).toBe(22)
    expect(effectiveHitPointMaximum(12, [stronger, weaker], null)).toBe(22)
    expect(effectiveHitPointMaximum(12, [weaker], null)).toBe(17)
  })

  it('counts the fraction furthest from 1 of two copies of a speed multiplier', () => {
    const halved = speedFractionEffect({
      id: testUuid(7),
      holderActorId: HOLDER_ID,
      fraction: { numerator: 1, denominator: 2 }
    })
    const third = speedFractionEffect({
      id: testUuid(8),
      holderActorId: HOLDER_ID,
      fraction: { numerator: 1, denominator: 3 }
    })
    for (const effects of [
      [halved, third],
      [third, halved]
    ]) {
      expect(withActiveGrantSpeeds(walking(30), effects)).toEqual(walking(10))
      expect(characterWalk(effects)).toBe(Math.floor((characterWalk([]) ?? 0) / 3))
    }
    expect(withActiveGrantSpeeds(walking(30), [halved])).toEqual(walking(15))
  })

  it("adds the holder's ability modifier once under two copies of an ability modifier bonus", () => {
    const hardy = (
      id: number,
      modifierKind: 'ABILITY_MODIFIER_BONUS' | 'OPTIONAL_ABILITY_MODIFIER_BONUS'
    ) =>
      plannedGrantEffect({
        id: testUuid(id),
        holderActorId: HOLDER_ID,
        effect: withGrantModifiers(spellEffectsAsCast(shieldOfFaith)[0], {
          modifierKind,
          payload:
            modifierKind === 'ABILITY_MODIFIER_BONUS'
              ? { ability: 'CONSTITUTION' }
              : { abilities: ['CONSTITUTION'] }
        }),
        sourceLabel: 'Hardy Ward'
      })
    // The Fighter's Constitution is 14, a +2 modifier.
    for (const kind of ['ABILITY_MODIFIER_BONUS', 'OPTIONAL_ABILITY_MODIFIER_BONUS'] as const) {
      expect(characterArmorClass([hardy(50, kind)])).toBe(characterArmorClass([]) + 2)
      expect(characterArmorClass([hardy(50, kind), hardy(51, kind)])).toBe(
        characterArmorClass([]) + 2
      )
    }
  })

  it('rolls the dice with the highest average of two copies of a rolled die', () => {
    const d4 = blessEffect({ id: testUuid(9), holderActorId: HOLDER_ID })
    const d6 = variedRow(d4, 10, ({ modifiers }) => {
      for (const { payload } of modifiers)
        if (payload && 'faces' in payload && !('facesScaling' in payload)) payload.faces = 6
    })
    for (const effects of [
      [d4, d6],
      [d6, d4]
    ])
      expect(activeAttackRollDice(effects, 'MELEE', 'STRENGTH')).toMatchObject([
        { count: 1, faces: 6 }
      ])
    expect(activeAttackRollDice([d4], 'MELEE', 'STRENGTH')).toMatchObject([{ count: 1, faces: 4 }])
  })
})

describe('effects that still add', () => {
  it('adds different effects to one value (Shield of Faith and Shimmering Shield)', () => {
    const both = [
      shieldOfFaithFrom(11),
      shimmeringShieldEffect({ id: testUuid(12), holderActorId: HOLDER_ID })
    ]
    expect(withCreatureActiveGrantArmorClass(12, both)).toBe(16)
    expect(characterArmorClass(both)).toBe(characterArmorClass([]) + 4)
  })

  it('applies Haste and Slow on one creature, each in full', () => {
    const both = [held(13, haste), held(14, slow)]
    // +2 and -2 armor class; speed doubled, then halved.
    expect(withCreatureActiveGrantArmorClass(12, both)).toBe(12)
    expect(withActiveGrantSpeeds(walking(30), both)).toEqual(walking(30))
    expect(characterArmorClass(both)).toBe(characterArmorClass([]))
    expect(characterWalk(both)).toBe(characterWalk([]))
    expect(withCreatureActiveGrantArmorClass(12, [both[1]!])).toBe(10)
  })

  it('adds a modifier authored to add to itself, once for each use', () => {
    const additive = (id: number) =>
      plannedGrantEffect({
        id: testUuid(id),
        holderActorId: HOLDER_ID,
        effect: withGrantModifiers(spellEffectsAsCast(shieldOfFaith)[0], { stacking: 'ADDITIVE' }),
        sourceLabel: 'Layered Ward'
      })
    const twice = [additive(15), additive(16)]
    expect(withCreatureActiveGrantArmorClass(12, twice)).toBe(16)
    expect(characterArmorClass(twice)).toBe(characterArmorClass([]) + 4)
  })

  it('adds the copies of one grant that a pick resolved to different things', () => {
    const veilOn = (id: number, skillId: string, amount: number) =>
      plannedGrantEffect({
        id: testUuid(id),
        holderActorId: HOLDER_ID,
        effect: withGrantModifiers(spellEffectsAsCast(passWithoutTrace)[0], {
          domain: { skillId },
          payload: { valueKind: 'FIXED', amount }
        }),
        sourceLabel: passWithoutTrace.label
      })
    // The stronger copy is to another skill, so it never hides the weaker one on a Stealth check.
    const picks = [
      veilOn(17, SRD_ATHLETICS_SKILL_ID, 20),
      veilOn(18, SRD_STEALTH_SKILL_ID, 10),
      veilOn(19, SRD_STEALTH_SKILL_ID, 4)
    ]
    expect(withCreatureActiveGrantSkillTotal(1, SRD_STEALTH_SKILL_ID, picks)).toBe(11)
    expect(withCreatureActiveGrantSkillTotal(1, SRD_ATHLETICS_SKILL_ID, picks)).toBe(21)
  })

  it("adds each Ranger's Hunter's Mark die to that Ranger's own damage only", () => {
    const first = testUuid(0xd010)
    const second = testUuid(0xd011)
    const firstMark = held(20, huntersMark, first)
    // The second Ranger's die is the stronger; it never replaces the first Ranger's on their attack.
    const secondMark = variedRow(held(21, huntersMark, second), 21, ({ modifiers }) => {
      for (const { payload } of modifiers)
        if (payload && 'count' in payload && !('incomingDamageKind' in payload)) payload.count = 2
    })
    const diceOf = (dealerActorId: string) =>
      activeDamageDice({
        dealerActorId,
        dealerEffects: [],
        targetEffects: [secondMark, firstMark],
        attackDomain: 'MELEE'
      })
    expect(diceOf(first)).toMatchObject([{ count: 1, faces: 6 }])
    expect(diceOf(second)).toMatchObject([{ count: 2, faces: 6 }])
    expect(diceOf(testUuid(0xd012))).toEqual([])
  })
})

describe('what makes two modifiers copies of one another', () => {
  const armorClass = (effects: readonly ActiveRuleEffectRecord[]) =>
    activeFixedGrantTotal(effects, 'ARMOR_CLASS')
  const ward = shieldOfFaithFrom(30)
  const amount = (value: number) => (grant: { modifiers: { payload?: unknown }[] }) => {
    for (const modifier of grant.modifiers) modifier.payload = { valueKind: 'FIXED', amount: value }
  }

  it('keeps the first held of two equal copies', () => {
    const second = shieldOfFaithFrom(31)
    const counting = (effects: readonly ActiveRuleEffectRecord[]) =>
      countingModifierGrants(effects, () => true).flatMap(({ effect, modifiers }) =>
        modifiers.length > 0 ? [effect.id] : []
      )
    expect(counting([ward, second])).toEqual([ward.id])
    expect(counting([second, ward])).toEqual([second.id])
  })

  it('keeps a stronger copy with a restriction from hiding a weaker one without', () => {
    const restricted = variedRow(ward, 32, (grant) => {
      amount(5)(grant)
      for (const modifier of grant.modifiers) modifier.restrictions = [{ conditions: [] }]
    })
    expect(armorClass([restricted, ward])).toBe(7)
  })

  it('keeps copies bound to different items apart, and compares those bound to one item', () => {
    const boundTo = (id: number, item: number, value: number) =>
      variedRow(ward, id, (grant) => {
        amount(value)(grant)
        grant.boundItem = {
          kind: 'EQUIPMENT_INSTANCE',
          equipmentId: testUuid(0xd020),
          itemInstanceId: testUuid(item)
        }
      })
    expect(armorClass([boundTo(33, 0xd021, 1), boundTo(34, 0xd022, 3)])).toBe(4)
    expect(armorClass([boundTo(33, 0xd021, 1), boundTo(34, 0xd021, 3)])).toBe(3)
  })

  it("matches a row's nth copy of a modifier with another row's nth, never with its own", () => {
    const doubled = variedRow(ward, 35, (grant) => {
      amount(1)(grant)
      grant.modifiers.push(structuredClone(grant.modifiers[0]!))
    })
    const single = variedRow(ward, 36, amount(3))
    // The +3 beats the first +1; the second +1 has no rival and still counts.
    expect(armorClass([doubled])).toBe(2)
    expect(armorClass([doubled, single])).toBe(4)
  })
})

describe('Aid held twice', () => {
  const weaker = () => aidOf(40, 5)
  const stronger = () => aidOf(41, 10)

  it('raises current hit points only by what the new copy adds to the maximum', () => {
    expect(createdHitPointMaximumRaise([], [weaker()])).toBe(5)
    expect(createdHitPointMaximumRaise([weaker()], [aidOf(42, 5)])).toBe(0)
    expect(createdHitPointMaximumRaise([weaker()], [stronger()])).toBe(5)
    expect(createdHitPointMaximumRaise([stronger()], [weaker()])).toBe(0)
  })

  it('drops the maximum to the weaker copy when the stronger ends, capping current', () => {
    const planned = planEncounterMaintenanceOwner({
      owner: { kind: 'CHARACTER', characterId: HOLDER_ID },
      removed: [stronger()],
      remaining: [weaker()],
      actors: [],
      character: {
        currentStreamVersion: 3,
        beforeStreamVersion: 3,
        state: {
          conditions: [],
          hitpoints: { current: 22, temp: 0, hitDice: [], deathSaves: NO_DEATH_SAVES }
        },
        maximumHitPoints: 12
      }
    })
    expect(planned.character).toMatchObject({ hitpoints: { current: 17 }, changed: true })
  })
})

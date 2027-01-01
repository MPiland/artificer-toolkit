import { describe, expect, it } from 'vitest'

import type { FeatureAuthored } from '@artificer-toolkit/shared/authored'
import type { CharacterProficiencyLevel } from '@artificer-toolkit/shared/character'

import { SRD, srdByLabel } from '../testing/dnd5eSrdCharacter.js'
import { testUuid } from '../testing/dnd5eSrdEncounter.js'
import { evaluateSrdCharacter, srdFeature } from '../testing/dnd5eSrdCharacter.js'

/**
 * SPELLS-31.T5q-B: an ability check BONUS is a generic modifier domain with a proficiency gate and
 * a rounding. Jack of All Trades (half, down, unproficient) and Remarkable Athlete (half, up,
 * Strength, Dexterity and Constitution) are authored with it, on skills, plain checks and initiative.
 */

const jackOfAllTrades = srdFeature({
  owner: 'CLASS',
  classLabel: 'Bard',
  featureLabel: 'Jack of All Trades',
  level: 2
})

const remarkableAthlete = srdFeature({
  owner: 'SUBCLASS',
  classLabel: 'Fighter',
  subclassLabel: 'Champion',
  featureLabel: 'Remarkable Athlete',
  level: 7
})

/** A level 5 Bard (proficiency bonus +3) with a +2 Charisma and a half-orc's Intimidation. */
const bard = () =>
  evaluateSrdCharacter({
    race: 'Half-Orc',
    abilities: { CHARISMA: 14, DEXTERITY: 12 },
    classes: [{ label: 'Bard', level: 5 }],
    features: [jackOfAllTrades]
  }).output.derivedStats

/** A level 7 Champion (proficiency bonus +3) with Strength 14, Dexterity 12 and Wisdom 10. */
const champion = () =>
  evaluateSrdCharacter({
    abilities: { STRENGTH: 14, DEXTERITY: 12, WISDOM: 10 },
    classes: [{ label: 'Fighter', level: 7, subclass: 'Champion' }],
    features: [remarkableAthlete]
  }).output.derivedStats

/** The Sheet's skill total; derived skills are keyed by the lower-case, hyphenated skill code. */
const skillTotal = (stats: ReturnType<typeof bard>, code: string) =>
  stats.skills.find((skill) => skill.skillId === code.toLowerCase().replaceAll('_', '-'))?.total
    .effective

const checkOf = (stats: ReturnType<typeof bard>, code: string) =>
  stats.abilities.find((ability) => ability.abilityId === code)?.check.effective

describe('ability check bonus (Jack of All Trades)', () => {
  it('adds half the proficiency bonus, rounded down, to an unproficient skill', () => {
    // +2 Charisma, +1 (floor of 3 / 2).
    expect(skillTotal(bard(), 'PERSUASION')).toBe(3)
  })

  it('adds nothing to a skill the Character is proficient in', () => {
    // +2 Charisma, +3 proficiency, and no half bonus on top.
    expect(skillTotal(bard(), 'INTIMIDATION')).toBe(5)
  })

  it('adds to a plain ability check and to initiative, and leaves the ability modifier pure', () => {
    const stats = bard()
    expect(checkOf(stats, 'CHARISMA')).toBe(3)
    expect(
      stats.abilities.find((ability) => ability.abilityId === 'CHARISMA')?.modifier.effective
    ).toBe(2)
    expect(stats.initiative.effective).toBe(2)
  })
})

describe('Jack of All Trades under a Sheet proficiency override (RULES-10)', () => {
  const overridden = (
    value: CharacterProficiencyLevel,
    target: { family: 'SKILL'; skillId: string } | { family: 'SAVING_THROW'; ability: string }
  ) =>
    evaluateSrdCharacter({
      race: 'Half-Orc',
      abilities: { CHARISMA: 14, DEXTERITY: 12 },
      classes: [{ label: 'Bard', level: 5 }],
      features: [jackOfAllTrades],
      adjustments: [
        {
          id: testUuid(0xfd10),
          characterId: 'srd-character',
          createdBy: 'player',
          updatedBy: 'player',
          createdAt: '2027-01-01T00:00:00.000Z',
          updatedAt: '2027-01-01T00:00:00.000Z',
          field: 'PROFICIENCY_OVERRIDE',
          value,
          ...target
        }
      ]
    }).output.derivedStats

  // +2 Charisma, with a proficiency bonus of +3: halved it is +1, as Jack of All Trades adds.
  it.each([
    { value: 'HALF', total: 3 },
    { value: 'FULL', total: 5 },
    { value: 'DOUBLE', total: 8 },
    { value: 'NONE', total: 3 }
  ] as const)('never adds to a skill overridden to $value, save to none', ({ value, total }) => {
    for (const skillId of ['persuasion', 'intimidation'])
      expect(skillTotal(overridden(value, { family: 'SKILL', skillId }), skillId)).toBe(total)
  })

  // +1 Dexterity, a Bard's proficient save. Jack of All Trades never adds to one.
  it.each([
    { value: 'HALF', total: 2 },
    { value: 'FULL', total: 4 },
    { value: 'DOUBLE', total: 7 },
    { value: 'NONE', total: 1 }
  ] as const)('adds nothing to a save overridden to $value', ({ value, total }) => {
    const stats = overridden(value, { family: 'SAVING_THROW', ability: 'DEXTERITY' })
    expect(
      stats.savingThrows.find(({ abilityId }) => abilityId === 'DEXTERITY')?.total.effective
    ).toBe(total)
  })
})

describe('ability check bonus for proficient checks only (RULES-10)', () => {
  const training: FeatureAuthored = {
    id: testUuid(0xfd00),
    label: 'Training',
    description: 'Adds 5 to the checks you are proficient in.',
    order: 1,
    grants: {
      modifiers: [
        {
          id: testUuid(0xfd01),
          grantKind: 'MODIFIER_GRANT',
          selectionKind: 'GRANTED',
          valueDomainCode: 'ABILITY_CHECK',
          domain: { proficiency: 'PROFICIENT' },
          modifierKind: 'BONUS',
          payload: { valueKind: 'FIXED', amount: 5 },
          scope: 'GLOBAL',
          order: 1
        }
      ]
    }
  }
  const classId = srdByLabel(SRD.classes, 'Bard').id
  const stats = evaluateSrdCharacter({
    race: 'Half-Orc',
    abilities: { CHARISMA: 14 },
    classes: [{ label: 'Bard', level: 1 }],
    extraFeatures: [training],
    features: [
      {
        acquisitionId: 'acquired:training',
        featureId: training.id,
        source: { kind: 'CLASS', classId, classLevel: 1 },
        timing: { kind: 'CLASS_LEVEL', classId, classLevel: 1 }
      }
    ]
  }).output.derivedStats

  it('adds to a proficient skill, and to no other skill, plain check or initiative', () => {
    // +2 Charisma, +2 proficiency, +5.
    expect(skillTotal(stats, 'INTIMIDATION')).toBe(9)
    expect(skillTotal(stats, 'PERSUASION')).toBe(2)
    expect(checkOf(stats, 'CHARISMA')).toBe(2)
    expect(stats.initiative.effective).toBe(0)
  })
})

describe('ability check bonus (Remarkable Athlete)', () => {
  it('rounds half the proficiency bonus up, on Strength, Dexterity and Constitution only', () => {
    const stats = champion()
    expect(checkOf(stats, 'STRENGTH')).toBe(4)
    expect(checkOf(stats, 'DEXTERITY')).toBe(3)
    expect(checkOf(stats, 'WISDOM')).toBe(0)
  })

  it('adds to initiative, a Dexterity check', () => {
    expect(champion().initiative.effective).toBe(3)
  })

  it('adds to an unproficient skill of a covered ability only', () => {
    const stats = champion()
    expect(skillTotal(stats, 'STEALTH')).toBe(3)
    expect(skillTotal(stats, 'INSIGHT')).toBe(0)
  })

  it('stacks with Jack of All Trades on a covered check', () => {
    const stats = evaluateSrdCharacter({
      abilities: { STRENGTH: 14 },
      classes: [
        { label: 'Fighter', level: 7, subclass: 'Champion' },
        { label: 'Bard', level: 2 }
      ],
      features: [remarkableAthlete, jackOfAllTrades]
    }).output.derivedStats
    // Total level 9 gives a +4 proficiency bonus: +2 Strength, +2 rounded up, +2 rounded down.
    expect(checkOf(stats, 'STRENGTH')).toBe(6)
  })
})

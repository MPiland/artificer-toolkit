import { describe, expect, it } from 'vitest'

import {
  EQUIPMENT_CATEGORY_CODE,
  EQUIPMENT_PROPERTY_CODE,
  type EquipmentPropertyCode
} from '@artificer-toolkit/shared/core'
import type { EquipmentAuthored } from '@artificer-toolkit/shared/subjects/authored'
import {
  compileResolvedEquipment,
  resolveEquipmentAuthored
} from '@artificer-toolkit/shared/subjects/compilers'
import { club } from '@artificer-toolkit/source-data/srd/equipment/club.js'
import { dart } from '@artificer-toolkit/source-data/srd/equipment/dart.js'
import { javelin } from '@artificer-toolkit/source-data/srd/equipment/javelin.js'
import { longsword } from '@artificer-toolkit/source-data/srd/equipment/longsword.js'
import { shortbow } from '@artificer-toolkit/source-data/srd/equipment/shortbow.js'
import { shortsword } from '@artificer-toolkit/source-data/srd/equipment/shortsword.js'

import { buildCharacterSheetPanel } from '../character/sheetPanel.js'
import { resolveDnd5eCreatureWeaponBonuses } from '../systems/dnd5e/creatureFeatureGrantFold.js'
import {
  prepareFixtureBuilder,
  prepareFixtureSheet,
  readyFighterFixture
} from '../testing/characterContextFixtures.js'
import { damageExpression, evaluateSrdCharacter, itemAction } from '../testing/dnd5eSrdCharacter.js'
import { testUuid } from '../testing/dnd5eSrdEncounter.js'

const HOMEBREW_ID = testUuid(0x9a1)
const HOMEBREW_VARIANT_ID = testUuid(0x9a2)
const HOMEBREW_LABEL = 'Homebrew weapon'

/** `weapon` as the in-app flow authors it: its attack effects and properties, but no modifiers. */
function homebrew(
  weapon: EquipmentAuthored,
  changes: { properties?: EquipmentPropertyCode[]; modifiers?: EquipmentAuthored['modifiers'] } = {}
): EquipmentAuthored {
  return { ...weapon, modifiers: undefined, ...changes, id: HOMEBREW_ID, label: HOMEBREW_LABEL }
}

type Attack = { attackKind: string; activation?: string; grip?: 'ONE_HANDED' | 'TWO_HANDED' }

/** A level 1 Fighter's attack and damage with `label`. */
function fighterAttack(
  label: string,
  attack: Attack,
  abilities: { STRENGTH: number; DEXTERITY: number; CHARISMA?: number },
  extraEquipment: EquipmentAuthored[]
) {
  const { decision } = itemAction(
    evaluateSrdCharacter({
      abilities,
      classes: [{ label: 'Fighter', level: 1 }],
      items: [{ label, equipped: true }],
      extraEquipment
    }),
    label,
    attack
  )
  return { attack: decision.mechanic.attackBonus, damage: damageExpression(decision) }
}

const homebrewAttack = (
  weapon: EquipmentAuthored,
  attack: Attack,
  abilities: Parameters<typeof fighterAttack>[2]
) => fighterAttack(HOMEBREW_LABEL, attack, abilities, [weapon])

const MELEE = { attackKind: 'MELEE', activation: 'ACTION' }
const RANGED = { attackKind: 'RANGED' }
const STRONG = { STRENGTH: 16, DEXTERITY: 12 }
const NIMBLE = { STRENGTH: 12, DEXTERITY: 16 }

describe('a homebrew weapon that authors no ability modifier', () => {
  it('attacks in melee with Strength', () => {
    const weapon = homebrew(longsword)
    const melee = { ...MELEE, grip: 'ONE_HANDED' as const }
    expect(homebrewAttack(weapon, melee, STRONG)).toEqual({ attack: 5, damage: '1d8 + 3' })
    expect(homebrewAttack(weapon, melee, NIMBLE)).toEqual({ attack: 3, damage: '1d8 + 1' })
  })

  it('attacks at range with Dexterity', () => {
    const weapon = homebrew(shortbow)
    expect(homebrewAttack(weapon, RANGED, STRONG)).toEqual({ attack: 3, damage: '1d6 + 1' })
    expect(homebrewAttack(weapon, RANGED, NIMBLE)).toEqual({ attack: 5, damage: '1d6 + 3' })
  })

  it('attacks with the better of Strength and Dexterity when it is a finesse weapon', () => {
    const blade = homebrew(shortsword)
    expect(homebrewAttack(blade, MELEE, STRONG)).toEqual({ attack: 5, damage: '1d6 + 3' })
    expect(homebrewAttack(blade, MELEE, NIMBLE)).toEqual({ attack: 5, damage: '1d6 + 3' })
    const thrown = homebrew(dart)
    expect(homebrewAttack(thrown, RANGED, STRONG)).toEqual({ attack: 5, damage: '1d4 + 3' })
    expect(homebrewAttack(thrown, RANGED, NIMBLE)).toEqual({ attack: 5, damage: '1d4 + 3' })
  })

  it('keeps the melee attack’s Strength when it is thrown', () => {
    const weapon = homebrew(javelin)
    for (const attack of [MELEE, RANGED]) {
      expect(homebrewAttack(weapon, attack, STRONG)).toEqual({ attack: 5, damage: '1d6 + 3' })
      expect(homebrewAttack(weapon, attack, NIMBLE)).toEqual({ attack: 3, damage: '1d6 + 1' })
    }
  })

  it('reads melee or ranged from the attack itself, and proficiency only from the properties', () => {
    const blade = homebrew(shortsword, {
      properties: [EQUIPMENT_PROPERTY_CODE.FINESSE, EQUIPMENT_PROPERTY_CODE.LIGHT]
    })
    expect(homebrewAttack(blade, MELEE, NIMBLE)).toEqual({ attack: 3, damage: '1d6 + 3' })
    const bow = homebrew(shortbow, { properties: [] })
    expect(homebrewAttack(bow, RANGED, NIMBLE)).toEqual({ attack: 3, damage: '1d6 + 3' })
  })

  it('adds no positive modifier to its off-hand damage when it is Light', () => {
    const offHand = { attackKind: 'MELEE', activation: 'BONUS_ACTION' }
    for (const weapon of [club, shortsword]) {
      const [die] = fighterAttack(weapon.label, MELEE, STRONG, []).damage.split(' ')
      expect(homebrewAttack(homebrew(weapon), MELEE, STRONG)).toEqual({
        attack: 5,
        damage: `${die} + 3`
      })
      expect(homebrewAttack(homebrew(weapon), offHand, STRONG)).toEqual({ attack: 5, damage: die })
    }
    const weak = { STRENGTH: 8, DEXTERITY: 8 }
    expect(homebrewAttack(homebrew(club), offHand, weak)).toEqual({ attack: 1, damage: '1d4 - 1' })
  })

  it('passes its default ability to a variant of it', () => {
    const parent = homebrew(longsword)
    const variant: EquipmentAuthored = {
      kind: parent.kind,
      id: HOMEBREW_VARIANT_ID,
      label: 'Homebrew variant',
      description: null,
      category: EQUIPMENT_CATEGORY_CODE.VARIANT,
      parentEquipmentId: parent.id,
      rarityId: parent.rarityId,
      userId: parent.userId,
      systemId: parent.systemId
    }
    expect(
      fighterAttack(variant.label, { ...MELEE, grip: 'ONE_HANDED' }, STRONG, [parent, variant])
    ).toEqual({ attack: 5, damage: '1d8 + 3' })
  })

  it('shows its attack bonus and damage on the Character’s Sheet', async () => {
    const itemInstanceId = testUuid(0x9a3)
    const fixture = readyFighterFixture()
    const documents = {
      ...fixture.documents,
      EQUIPMENT: [...fixture.documents.EQUIPMENT, homebrew(longsword)]
    }
    const { character: built } = await prepareFixtureBuilder({ ...fixture, documents })
    const played = await prepareFixtureSheet({
      character: {
        ...built,
        state: {
          ...built.state,
          equipment: {
            ...built.state.equipment,
            inventory: [{ id: itemInstanceId, equipmentId: HOMEBREW_ID, quantity: 1 }]
          }
        }
      },
      documents
    })
    const strengthModifier = Math.floor(
      (played.ruleEvaluation.snapshot.abilities.STRENGTH! - 10) / 2
    )
    expect(strengthModifier).toBeGreaterThan(0)

    const rows = played.sheet.actions.items.filter(({ label }) => label.includes(HOMEBREW_LABEL))
    expect(rows).toHaveLength(2)
    // This fixture's Fighter has no weapon proficiency, so the bonus is the ability's alone.
    for (const row of rows) expect(row.mechanic).toMatchObject({ attackBonus: strengthModifier })

    const panel = buildCharacterSheetPanel({
      character: played.prepared.character,
      resolution: played.prepared.resolution,
      presentation: played.prepared.context.presentation,
      sheet: played.sheet,
      ruleProjection: played.ruleProjection,
      knownSpellEligibleIdsByClass: new Map(),
      adjustments: played.adjustments,
      movementDisplayPreference: played.sheetState.movementDisplayPreference,
      target: { kind: 'ITEM', itemInstanceId },
      editable: true
    })
    if (panel.kind !== 'ITEM') throw new Error('Expected an item panel.')
    expect(panel.facts).toContainEqual({ label: 'Attack bonus', value: `+${strengthModifier}` })
    expect(panel.facts).toContainEqual({
      label: 'Damage',
      value: `1d8 + ${strengthModifier} slashing / 1d10 + ${strengthModifier} slashing`
    })
  })
})

describe('an item whose attack ability is not defaulted', () => {
  it('keeps an authored ability and defaults only the roll it leaves out', () => {
    const authored = homebrew(longsword, {
      modifiers: (longsword.modifiers ?? []).flatMap((modifier) =>
        modifier.valueDomainCode === 'ATTACK_ROLL' &&
        modifier.modifierKind === 'ABILITY_MODIFIER_BONUS'
          ? [{ ...modifier, payload: { ability: 'CHARISMA' } }]
          : []
      )
    })
    expect(
      homebrewAttack(
        authored,
        { ...MELEE, grip: 'ONE_HANDED' },
        { STRENGTH: 12, DEXTERITY: 10, CHARISMA: 18 }
      )
    ).toEqual({ attack: 6, damage: '1d8 + 1' })
  })

  it('adds an SRD weapon’s ability once, and its +1 variant’s bonus once', () => {
    const melee = { ...MELEE, grip: 'ONE_HANDED' as const }
    expect(fighterAttack('Longsword', melee, STRONG, [])).toEqual({ attack: 5, damage: '1d8 + 3' })
    expect(fighterAttack('Longsword +1', melee, STRONG, [])).toEqual({
      attack: 6,
      damage: '1d8 + 4'
    })
  })

  it('gives an item that is not a weapon no attack', () => {
    const weapon = homebrew(club)
    if (weapon.category === EQUIPMENT_CATEGORY_CODE.VARIANT) throw new Error('Expected a weapon.')
    const gear: EquipmentAuthored = {
      ...weapon,
      category: EQUIPMENT_CATEGORY_CODE.ADVENTURING_GEAR
    }
    expect(homebrewAttack(gear, MELEE, STRONG)).toEqual({ attack: null, damage: '1d4' })
  })

  it('leaves a Creature’s attack its stat block’s ability', () => {
    const weapon = compileResolvedEquipment(
      resolveEquipmentAuthored(homebrew(longsword), () => undefined)
    )
    expect(
      resolveDnd5eCreatureWeaponBonuses({
        abilityScores: { STRENGTH: 16 },
        equipment: [{ id: 'weapon', useState: 'MAIN_HAND', compiled: weapon }],
        loadoutEntryId: 'weapon',
        attackKind: 'MELEE',
        grip: 'ONE_HANDED',
        activation: null
      })
    ).toEqual({ attack: 0, damage: 0 })
  })
})

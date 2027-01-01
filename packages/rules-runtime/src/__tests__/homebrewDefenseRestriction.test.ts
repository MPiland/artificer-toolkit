import type { FeatureAuthored, ModifierGrantAuthored } from '@artificer-toolkit/shared/authored'
import { defenseGrants } from '@artificer-toolkit/source-data/srd/defenseGrants.js'
import { grappler } from '@artificer-toolkit/source-data/srd/feats/grappler.js'
import { damageTypeId } from '@artificer-toolkit/source-data/srd/spells/shared.js'
import { describe, expect, it } from 'vitest'

import { damageDefensesAgainstSource } from '../grantedDefenses.js'
import { dnd5eCharacterAttackTraits } from '../systems/dnd5e/attackDamageDefenses.js'
import {
  SRD,
  evaluateSrdCharacter,
  itemAction,
  srdByLabel,
  type SrdCharacterInput
} from '../testing/dnd5eSrdCharacter.js'
import { testUuid } from '../testing/dnd5eSrdEncounter.js'

/**
 * RULES-9.T10: "resistance to slashing from nonmagical attacks that aren't silvered" is a modifier
 * with a restriction, so a homebrew feature, item or feat gives it to a Character as an SRD Creature
 * has it, and a real weapon attack decides it.
 */
const SLASHING = damageTypeId('SLASHING')
const fighter = srdByLabel(SRD.classes, 'Fighter')
const fighterAt1 = { kind: 'CLASS', classId: fighter.id, classLevel: 1 } as const

const resistance = defenseGrants(testUuid(0xe500), {
  damageDefenses: [
    { kind: 'RESISTANCE', damageTypeIds: [SLASHING], bypassedBy: ['MAGICAL', 'SILVERED'] }
  ]
})

/** A Fighter whose `label` feature grants `modifiers`. */
function fighterWith(
  label: string,
  modifiers: ModifierGrantAuthored[]
): Pick<SrdCharacterInput, 'classes' | 'extraFeatures' | 'features'> {
  const feature: FeatureAuthored = {
    id: testUuid(0xe510),
    label,
    description: `${label}.`,
    availableAtLevel: 1,
    order: 0,
    grants: { modifiers }
  }
  return {
    classes: [{ label: 'Fighter', level: 1 }],
    extraFeatures: [feature],
    features: [
      {
        acquisitionId: `acquired:${feature.id}`,
        featureId: feature.id,
        source: fighterAt1,
        timing: { kind: 'CLASS_LEVEL', classId: fighter.id, classLevel: 1 }
      }
    ]
  }
}

const shield = srdByLabel(SRD.equipment, 'Shield')
const wards: [string, SrdCharacterInput][] = [
  ['feature', fighterWith('Bark Skin', resistance)],
  [
    'item',
    {
      classes: [{ label: 'Fighter', level: 1 }],
      extraEquipment: [
        { ...shield, id: testUuid(0xe520), label: 'Ironbark Shield', modifiers: resistance }
      ],
      items: [{ label: 'Ironbark Shield', equipped: true }]
    }
  ],
  [
    'feat',
    {
      classes: [{ label: 'Fighter', level: 1 }],
      feats: [
        {
          ...grappler,
          id: testUuid(0xe530),
          label: 'Ironbark Adept',
          features: [],
          grants: { modifiers: resistance }
        }
      ]
    }
  ]
]

/** The traits of a real attack with the weapon, by a Fighter with the given feature. */
function attackTraits(weapon: string, modifiers: ModifierGrantAuthored[] = []) {
  const attacker = evaluateSrdCharacter({
    ...fighterWith('Weapon Rite', modifiers),
    items: [{ label: weapon, equipped: true }]
  })
  const traits = dnd5eCharacterAttackTraits({
    candidate: itemAction(attacker, weapon, { attackKind: 'MELEE', grip: 'ONE_HANDED' }).candidate,
    attackKind: 'MELEE',
    policy: attacker.output
  })
  return [
    ...(traits.magical ? ['MAGICAL'] : []),
    ...(traits.silvered ? ['SILVERED'] : []),
    ...(traits.adamantine ? ['ADAMANTINE'] : [])
  ]
}

const attackTrait = (trait: 'SILVERED' | 'ADAMANTINE'): ModifierGrantAuthored => ({
  id: testUuid(0xe540),
  order: 0,
  grantKind: 'MODIFIER_GRANT',
  modifierKind: 'ENABLE',
  scope: 'GLOBAL',
  selectionKind: 'GRANTED',
  valueDomainCode: 'ATTACK_TRAIT',
  domain: { trait }
})

describe.each(wards)('a homebrew %s that resists some attacks', (_source, input) => {
  const { output } = evaluateSrdCharacter(input)
  const resists = (traits: readonly string[], fromAttack = true) =>
    damageDefensesAgainstSource({
      defenses: output.defenses,
      sourceDefenses: output.sourceDefenses,
      source: { creatureTypeIds: [], traits },
      fromAttack,
      sourceContentId: null
    }).some(({ kind, damageTypeId: id }) => kind === 'RESISTANCE' && id === SLASHING)

  it('resists a plain and an adamantine weapon', () => {
    expect(resists(attackTraits('Longsword'))).toBe(true)
    expect(resists(attackTraits('Longsword', [attackTrait('ADAMANTINE')]))).toBe(true)
  })

  it('does not resist a magic or a silvered weapon', () => {
    expect(resists(attackTraits('Longsword +1'))).toBe(false)
    expect(resists(attackTraits('Longsword', [attackTrait('SILVERED')]))).toBe(false)
  })

  it('does not resist damage that is not from an attack', () => {
    expect(resists([], false)).toBe(false)
  })
})

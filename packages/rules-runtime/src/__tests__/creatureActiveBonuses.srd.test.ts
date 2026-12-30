import { describe, expect, it } from 'vitest'
import type { EffectAuthored } from '@artificer-toolkit/shared/authored'
import { srdBaselineContent } from '@artificer-toolkit/source-data/srd'
import { SRD_BASIC_ACTION_DEFINITIONS } from '@artificer-toolkit/source-data/srd/basicActions.js'
import { greatclub } from '@artificer-toolkit/source-data/srd/equipment/greatclub.js'

import { snapshotCreatureEquipmentItems } from '../encounterCreatureEquipmentSources.js'
import { resolveDnd5eCreatureActiveBonuses } from '../systems/dnd5e/creatureFeatureGrantFold.js'
import { SRD, srdByLabel } from '../testing/dnd5eSrdCharacter.js'
import { srdCreatureActor, testUuid } from '../testing/dnd5eSrdEncounter.js'
import { plannedGrantEffect } from './antitoxinEffectFixture.js'

/**
 * RULES-7: every SRD effect whose grant gives a flat bonus or penalty to saves, ability checks,
 * attack rolls or damage, and what a Creature holding it now adds to those rolls. Before this
 * slice a Creature added none of them, so each row below is a changed result; an effect that
 * appears with no bonus is one the Creature still adds nothing for.
 */
const HOLDER_ID = testUuid(0xcc01)
const FLAT_KINDS = ['BONUS', 'PENALTY', 'ABILITY_MODIFIER_BONUS', 'OPTIONAL_ABILITY_MODIFIER_BONUS']
const ROLL_DOMAINS = ['SAVING_THROW_MODIFIER', 'ABILITY_CHECK', 'ATTACK_ROLL', 'DAMAGE']
const ABILITIES = ['STRENGTH', 'DEXTERITY', 'CONSTITUTION', 'INTELLIGENCE', 'WISDOM', 'CHARISMA']
const scores = Object.fromEntries(ABILITIES.map((ability) => [ability, 14]))

const ogre = srdCreatureActor({ id: HOLDER_ID, creature: srdByLabel(SRD.creatures, 'Ogre') })
const equipment = snapshotCreatureEquipmentItems(ogre).map(({ entry, source }) => ({
  id: entry.id,
  useState: entry.useState,
  compiled: source.compiled
}))
const club = equipment.find(({ compiled }) => compiled.id === greatclub.id)
if (!club) throw new Error('The SRD Ogre holds no Greatclub.')

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** Whether `node` holds an APPLY_GRANT outcome granting a flat modifier to one of the four rolls. */
function grantsFlatRollModifier(node: unknown): boolean {
  if (Array.isArray(node)) return node.some(grantsFlatRollModifier)
  if (!isRecord(node)) return false
  if (node.effectKind === 'APPLY_GRANT' && isRecord(node.grants)) {
    const modifiers = Array.isArray(node.grants.modifiers) ? node.grants.modifiers : []
    if (
      modifiers.some(
        (modifier) =>
          isRecord(modifier) &&
          ROLL_DOMAINS.includes(String(modifier.valueDomainCode)) &&
          FLAT_KINDS.includes(String(modifier.modifierKind))
      )
    )
      return true
  }
  return Object.values(node).some(grantsFlatRollModifier)
}

interface FlatGrantEffect {
  owner: string
  effect: EffectAuthored
  /** The level of the Spell that owns the effect, which it is cast at. */
  spellLevel?: number
}

/** Every authored effect under `node` that grants one, with the labels of what owns it. */
function flatGrantEffects(
  node: unknown,
  labels: readonly string[] = [],
  spellLevel?: number
): FlatGrantEffect[] {
  if (Array.isArray(node))
    return node.flatMap((entry) => flatGrantEffects(entry, labels, spellLevel))
  if (!isRecord(node)) return []
  if (Array.isArray(node.paths) && isRecord(node.invocation))
    return grantsFlatRollModifier(node.paths)
      ? [{ owner: labels.join(' > '), effect: node as unknown as EffectAuthored, spellLevel }]
      : []
  const path = typeof node.label === 'string' ? [...labels, node.label] : labels
  const level = node.kind === 'SPELL' && typeof node.level === 'number' ? node.level : spellLevel
  return Object.values(node).flatMap((entry) => flatGrantEffects(entry, path, level))
}

/** What a Creature holding `effect`'s grant adds to its rolls, bound to its Greatclub when asked. */
function creatureBonuses({ owner, effect, spellLevel }: FlatGrantEffect, bound: boolean) {
  const planned = plannedGrantEffect({
    id: testUuid(0xcc02),
    holderActorId: HOLDER_ID,
    effect,
    sourceLabel: owner,
    ...(spellLevel !== undefined && spellLevel > 0 && { spellCastLevel: spellLevel })
  })
  const held = bound
    ? {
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
                    itemInstanceId: club!.id
                  }
                }
              : contribution
          )
        }
      }
    : planned
  const bonuses = resolveDnd5eCreatureActiveBonuses({ abilityScores: scores, effects: [held] })
  const attack = (
    attackKind: 'MELEE' | 'RANGED' | 'RANGED_SPELL',
    loadoutEntryId: string | null
  ) => {
    const { attack: toHit, damage } = bonuses.attack({
      attackKind,
      attackAbility: 'STRENGTH',
      activation: 'ACTION',
      grip: loadoutEntryId === null ? null : 'TWO_HANDED',
      equipment,
      loadoutEntryId
    })
    return [toHit, damage]
  }
  const changed = Object.entries({
    saves: ABILITIES.map((ability) => bonuses.savingThrow(ability)),
    checks: ABILITIES.map((ability) => bonuses.abilityCheck(ability)),
    'melee weapon attack, damage': attack('MELEE', club!.id),
    'melee natural attack, damage': attack('MELEE', null),
    'ranged attack, damage': attack('RANGED', null),
    'ranged spell attack, damage': attack('RANGED_SPELL', null)
  }).filter(([, values]) => values.some((value) => value !== 0))
  return Object.fromEntries(changed.map(([roll, values]) => [roll, values.join(' ')]))
}

describe('SRD effects that grant a flat roll bonus, held by a Creature', () => {
  it('lists what each adds to a Creature with 14 in every ability', () => {
    const rows = flatGrantEffects([srdBaselineContent, SRD_BASIC_ACTION_DEFINITIONS]).map(
      (found) => ({
        owner: found.owner,
        unbound: creatureBonuses(found, false),
        boundToItsWeapon: creatureBonuses(found, true)
      })
    )
    expect(rows).toMatchSnapshot()
  })
})

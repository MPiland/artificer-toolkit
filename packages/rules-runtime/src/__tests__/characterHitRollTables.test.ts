import { describe, expect, it } from 'vitest'

import type { EquipmentAuthored, FeatureAuthored } from '@artificer-toolkit/shared/authored'
import { conditionSave } from '@artificer-toolkit/source-data/srd/creatures/shared.js'
import {
  SRD_ABILITIES,
  SRD_CONDITION_TYPES,
  SRD_DAMAGE_TYPES,
  SRD_SYSTEM_ID
} from '@artificer-toolkit/source-data/srd/vocabulary.js'

import { discoverCharacterActionCapabilities } from '../characterActionCapabilityDiscovery.js'
import { advanceNativeActionGraphs } from '../encounterActionAdvance.js'
import { encounterActiveEffectPlans } from '../encounterActionEffects.js'
import { buildCompiledActionCompilerSource } from '../encounterActionEntryPointCompiler.js'
import { dnd5eCharacterRuleActionSystemAdapter } from '../systems/dnd5e/effectActionCompiler.js'
import {
  SRD,
  evaluateSrdCharacter,
  itemAction,
  srdByLabel,
  type SrdCharacter
} from '../testing/dnd5eSrdCharacter.js'
import { srdCondition, testUuid } from '../testing/dnd5eSrdEncounter.js'
import { dreadMace } from '../testing/dreadStrike.js'
import { optionalPoolStrike } from '../testing/optionalSmite.js'
import {
  HIT,
  MISS,
  NATURAL_20,
  SMITE_OCCURRENCE_ID,
  SMITE_TARGET_ID,
  damage,
  scriptedRolls,
  smiteRuntime,
  smiteTargetBinding,
  smiterWeaponAttack
} from './optionalSmiteAttack.js'

/**
 * RULES-7: a hit rolls on a table, written from core options alone ("on a hit, roll a d4 for the
 * type of the extra 1d6 damage"). The table is one more result of the hit, the weapon's own or a
 * passive Feature's rider: its die is rolled once, and the landed row's dice are the attack's damage.
 */

type WeaponEffect = NonNullable<EquipmentAuthored['effects']>[number]
type WeaponPath = NonNullable<WeaponEffect['paths']>[number]
type TablePath = Extract<WeaponPath, { selectionKind: 'ROLL_TABLE' }>
type TableRow = TablePath['results'][number]
type RowBlock = Extract<TableRow, { resolutionKind: 'RESULT' }>['resultBlocks'][number]

const ONE_HANDED = { attackKind: 'MELEE', grip: 'ONE_HANDED', activation: 'ACTION' } as const
const FIGHTER = srdByLabel(SRD.classes, 'Fighter')
const FRIGHTENED = srdCondition('Frightened')
const PRONE = srdCondition('Prone')

function damageType(code: string) {
  const type = SRD_DAMAGE_TYPES.find((candidate) => candidate.code === code)
  if (!type) throw new Error(`The SRD ${code} damage type is missing.`)
  return type.id
}

const ELEMENTS = ['FIRE', 'COLD', 'LIGHTNING', 'ACID'] as const

/** The row of `face` that deals `diceConfig` damage of one type. */
function damageRow(seed: number, face: number, typeCode: string, diceConfig = '1d6'): TableRow {
  return {
    id: testUuid(seed + face * 4),
    order: face,
    rollRange: [face, face],
    resolutionKind: 'RESULT',
    resultBlocks: [
      {
        id: testUuid(seed + face * 4 + 1),
        order: 1,
        resultKind: 'SINGLE',
        outcomes: [
          {
            id: testUuid(seed + face * 4 + 2),
            effectKind: 'DAMAGE',
            damageTypeId: damageType(typeCode),
            valueKind: 'DICE',
            scalingKind: 'NONE',
            diceConfig
          }
        ]
      }
    ]
  }
}

/** The row of `face` that leaves a condition for 1 minute. */
function lastingRow(seed: number, face: number, conditionId: string): TableRow {
  const block: RowBlock = {
    id: testUuid(seed + face * 4 + 1),
    order: 1,
    resultKind: 'SINGLE',
    duration: { id: testUuid(seed + face * 4 + 3), durationKind: 'MINUTE', amount: 1 },
    outcomes: [{ id: testUuid(seed + face * 4 + 2), effectKind: 'CONDITION', conditionId }]
  }
  return {
    id: testUuid(seed + face * 4),
    order: face,
    rollRange: [face, face],
    resolutionKind: 'RESULT',
    resultBlocks: [block]
  }
}

/** A d4 table of a hit: 1d6 fire, cold, lightning or acid unless other rows are given. */
function hitTable(
  seed: number,
  path: Partial<Pick<TablePath, 'order' | 'pathCode' | 'results'>> = {}
): TablePath {
  return {
    id: testUuid(seed),
    order: 2,
    pathCode: 'ON_HIT',
    groupType: 'SINGLE',
    originKind: 'SOURCE',
    selectionKind: 'ROLL_TABLE',
    rollTableKind: 'RANGE',
    dieConfig: '1d4',
    results: ELEMENTS.map((code, index) => damageRow(seed, index + 1, code)),
    ...path
  }
}

/**
 * A homebrew mace whose hit deals 2 psychic damage (5 with Strength 16) and then rolls on `tables`.
 * `own` replaces the hit's own paths.
 */
function tableMace(tables: readonly TablePath[], own?: readonly WeaponPath[]): EquipmentAuthored {
  const mace = dreadMace([])
  const [effect] = mace.effects ?? []
  if (!effect) throw new Error('The mace has an Effect.')
  return {
    ...mace,
    effects: [{ ...effect, paths: [...(own ?? effect.paths ?? []), ...tables] }]
  }
}

function maceWielder(mace: EquipmentAuthored) {
  return evaluateSrdCharacter({
    abilities: { STRENGTH: 16, DEXTERITY: 16 },
    classes: [{ label: 'Fighter', level: 5 }],
    extraEquipment: [mace],
    items: [{ label: mace.label, equipped: true }]
  })
}

/** A passive Feature whose every melee weapon hit rolls on `table`, acquired `times` over. */
function tableRiderWielder(table: TablePath, times = 1) {
  const feature = optionalPoolStrike({
    maximum: 4,
    cost: 1,
    diceConfig: '1d8',
    damageTypeCode: 'PIERCING'
  })
  const [effect] = feature.effects ?? []
  if (!effect || !('optionalOnHit' in effect.invocation))
    throw new Error('The pool strike has a cost.')
  const { optionalOnHit: _cost, ...invocation } = effect.invocation
  const { charges: _pool, attributes: _limited, ...unlimited } = feature
  const rider: FeatureAuthored = {
    ...unlimited,
    effects: [{ ...effect, invocation, paths: [{ ...table, order: 1 }] }]
  }
  return evaluateSrdCharacter({
    abilities: { STRENGTH: 16, DEXTERITY: 16 },
    classes: [{ label: 'Fighter', level: 5 }],
    items: [{ label: 'Longsword', equipped: true }],
    extraFeatures: [rider],
    features: Array.from({ length: times }, (_, index) => ({
      acquisitionId: `acquired:hit-table-rider-${index + 1}`,
      featureId: rider.id,
      source: { kind: 'CLASS' as const, classId: FIGHTER.id, classLevel: 1 },
      timing: { kind: 'CLASS_LEVEL' as const, classId: FIGHTER.id, classLevel: 1 }
    }))
  })
}

/**
 * The weapon's attack settled against Armor Class 11, every scripted roll used. With
 * `damageRerollAtOrBelow` the attacker rolls a damage die at or below that face once more.
 */
async function settle(
  character: SrdCharacter,
  weaponLabel: string,
  rolls: readonly number[],
  target: { resistantTo?: string; damageRerollAtOrBelow?: number } = {}
) {
  const attack = smiterWeaponAttack(weaponLabel, ONE_HANDED, character)
  const scripted = scriptedRolls(rolls)
  const binding = smiteTargetBinding(attack.actionMechanic, target)
  const execution = await advanceNativeActionGraphs({
    runtime: smiteRuntime(),
    adapter: dnd5eCharacterRuleActionSystemAdapter,
    plan: attack.plan,
    occurrenceId: SMITE_OCCURRENCE_ID,
    autoRoll: { SOURCE: true, TARGET: true },
    binding:
      target.damageRerollAtOrBelow === undefined
        ? binding
        : {
            ...binding,
            sourceDerivedFacts: {
              attackCriticalRules: {
                threshold: 20,
                extraDice: 0,
                damageRerollAtOrBelow: target.damageRerollAtOrBelow
              }
            }
          },
    afterTest: async () => undefined,
    random: scripted.next,
    onHitCandidates: []
  })
  if (execution.kind !== 'COMPLETE') throw new Error('The action must settle.')
  expect(scripted.remaining()).toEqual([])
  return execution
}

const dealt = (execution: Awaited<ReturnType<typeof settle>>) =>
  damage(execution).map(({ requested, damageTypeId }) => [requested, damageTypeId])

/** Compiles the mace's attack as the Sheet would, for the refusal its author is given. */
function compileAttack(mace: EquipmentAuthored) {
  const character = maceWielder(mace)
  const { candidate } = itemAction(character, mace.label, ONE_HANDED)
  const descriptor = discoverCharacterActionCapabilities({
    gameSystemId: SRD_SYSTEM_ID,
    candidates: character.facts.actionCandidates,
    conditionDefinitionIds: SRD_CONDITION_TYPES.map((condition) => condition.id).sort(),
    abilityDefinitions: SRD_ABILITIES.map(({ id, code }) => ({ id, code })),
    entryPoints: character.entryPoints
  })[character.facts.actionCandidates.indexOf(candidate)]
  if (!descriptor) throw new Error('The mace attack is discovered.')
  return dnd5eCharacterRuleActionSystemAdapter.compileExecutionPlan?.({
    action: descriptor,
    compilerSource: buildCompiledActionCompilerSource(descriptor)
  })
}

describe('a roll table on a Character’s hit, from core options (RULES-7)', () => {
  const mace = tableMace([hitTable(0xf100)])

  it('rolls the table once on a hit and deals the landed row’s dice as its damage type', async () => {
    // attack d20, the table's d4 (2: cold), the row's d6 (4).
    const execution = await settle(maceWielder(mace), mace.label, [HIT, 1, 3])
    expect(dealt(execution)).toEqual([
      [5, damageType('PSYCHIC')],
      [4, damageType('COLD')]
    ])
    // The table's die is among the dice the hit rolled, as a save's table die is.
    expect(
      execution.execution.evidence.trace.find(
        ({ nodeId }) => nodeId === 'outcome2-roll-table-die-1'
      )?.evidence
    ).toMatchObject({ kind: 'INTEGER_RANGE', value: 2 })
  })

  it('rolls no table on a miss', async () => {
    expect(dealt(await settle(maceWielder(mace), mace.label, [MISS]))).toEqual([])
  })

  it('halves the landed row’s damage for a target resistant to its type alone', async () => {
    const resistantTo = damageType('LIGHTNING')
    const landed = await settle(maceWielder(mace), mace.label, [HIT, 2, 5], { resistantTo })
    expect(damage(landed).map(({ requested, resolved }) => [requested, resolved])).toEqual([
      [5, 5],
      [6, 3]
    ])
    const other = await settle(maceWielder(mace), mace.label, [HIT, 0, 5], { resistantTo })
    expect(damage(other).map(({ resolved }) => resolved)).toEqual([5, 6])
  })

  it('doubles the landed row’s dice on a critical hit and rolls the table die once', async () => {
    // attack d20, the table's d4 (4: acid), then the row's d6 twice.
    const execution = await settle(maceWielder(mace), mace.label, [NATURAL_20, 3, 1, 4])
    expect(dealt(execution)).toEqual([
      [5, damageType('PSYCHIC')],
      [7, damageType('ACID')]
    ])
  })

  it('rolls a critical hit’s own table only on a critical hit, its dice not doubled', async () => {
    const critical = tableMace([hitTable(0xf200, { pathCode: 'ON_CRIT' })])
    expect(dealt(await settle(maceWielder(critical), critical.label, [HIT]))).toEqual([
      [5, damageType('PSYCHIC')]
    ])
    expect(dealt(await settle(maceWielder(critical), critical.label, [NATURAL_20, 0, 2]))).toEqual([
      [5, damageType('PSYCHIC')],
      [3, damageType('FIRE')]
    ])
  })

  it.each([1, 2])(
    'rolls a passive Feature’s table beside the weapon’s damage, once when acquired %i time(s)',
    async (times) => {
      // attack d20, longsword d8 (3, +3 Strength), the table's d4 (3: lightning), the row's d6 (2).
      const execution = await settle(tableRiderWielder(hitTable(0xf300), times), 'Longsword', [
        HIT,
        2,
        2,
        1
      ])
      expect(dealt(execution)).toEqual([
        [6, damageType('SLASHING')],
        [2, damageType('LIGHTNING')]
      ])
    }
  )

  it('rolls a low die of the landed row again for a damage die reroll, and of no other row', async () => {
    // attack d20, the longsword's d8 (1, rolled again: 7), the table's d4 (1: fire), the row's d6
    // (2, rolled again: 5).
    const execution = await settle(
      tableRiderWielder(hitTable(0xf300)),
      'Longsword',
      [HIT, 0, 6, 0, 1, 4],
      { damageRerollAtOrBelow: 2 }
    )
    expect(dealt(execution)).toEqual([
      [10, damageType('SLASHING')],
      [5, damageType('FIRE')]
    ])
  })

  it('rolls two tables of one hit, each on its own die', async () => {
    const two = tableMace([
      hitTable(0xf400),
      hitTable(0xf500, {
        order: 3,
        results: ['NECROTIC', 'RADIANT', 'THUNDER', 'POISON'].map((code, index) =>
          damageRow(0xf500, index + 1, code, '1d8')
        )
      })
    ])
    // attack d20, the first d4 (1: fire) and its d6 (6), the second d4 (3: thunder) and its d8 (8).
    const execution = await settle(maceWielder(two), two.label, [HIT, 0, 5, 2, 7])
    expect(dealt(execution)).toEqual([
      [5, damageType('PSYCHIC')],
      [6, damageType('FIRE')],
      [8, damageType('THUNDER')]
    ])
  })

  it('holds a row that lasts by its own plan, picked by the table’s roll among the hit’s results', async () => {
    const lasting = tableMace([
      hitTable(0xfb00, {
        results: [
          lastingRow(0xfb00, 1, FRIGHTENED),
          ...ELEMENTS.slice(1).map((code, index) => damageRow(0xfb00, index + 2, code))
        ]
      })
    ])
    const character = maceWielder(lasting)
    const { entry } = smiterWeaponAttack(lasting.label, ONE_HANDED, character)
    expect(entry.compilation.activeEffectPlans.map(({ rollTableRow }) => rollTableRow)).toEqual([
      { min: 1, max: 1 }
    ])
    const held = (execution: Awaited<ReturnType<typeof settle>>) =>
      encounterActiveEffectPlans(
        {
          source: { kind: 'CHARACTER_ACTION', entry },
          movementTargets: new Map(),
          target: { id: SMITE_TARGET_ID }
        } as unknown as Parameters<typeof encounterActiveEffectPlans>[0],
        execution.published,
        execution.execution.outputs
      ).length
    const frightened = await settle(character, lasting.label, [HIT, 0])
    expect(frightened.applications).toMatchObject([
      { kind: 'DAMAGE' },
      { kind: 'CONDITION_APPLY', conditionId: FRIGHTENED }
    ])
    expect(held(frightened)).toBe(1)
    const burned = await settle(character, lasting.label, [HIT, 1, 3])
    expect(dealt(burned)).toEqual([
      [5, damageType('PSYCHIC')],
      [4, damageType('COLD')]
    ])
    expect(held(burned)).toBe(0)
    expect(held(await settle(character, lasting.label, [MISS]))).toBe(0)
  })

  it('refuses a hit table that rolls itself again', () => {
    const repeating = tableMace([
      hitTable(0xf600, {
        results: [
          ...ELEMENTS.slice(0, 3).map((code, index) => damageRow(0xf600, index + 1, code)),
          {
            id: testUuid(0xf640),
            order: 4,
            rollRange: [4, 4],
            resolutionKind: 'REPEAT_TABLE',
            repeat: { count: 2, rerollValues: [{ id: testUuid(0xf641), order: 1, value: 4 }] }
          }
        ]
      })
    ])
    expect(() => compileAttack(repeating)).toThrow(
      'D&D roll table on a hit cannot roll itself again.'
    )
  })

  it('refuses a hit table beside a save the hit calls at once', () => {
    const [effect] = dreadMace([]).effects ?? []
    const [own] = effect?.paths ?? []
    if (own?.selectionKind !== 'FIXED') throw new Error('The mace has a hit path.')
    const saving = tableMace(
      [hitTable(0xf700)],
      [
        {
          ...own,
          results: [
            ...own.results,
            {
              id: testUuid(0xf750),
              order: 2,
              resultKind: 'SINGLE',
              outcomes: [
                conditionSave({
                  id: testUuid(0xf751),
                  savingThrowId: testUuid(0xf752),
                  ability: 'STRENGTH',
                  dc: 13,
                  conditionOutcomeId: testUuid(0xf753),
                  conditionId: PRONE,
                  repeatsAtTurnEnd: false
                })
              ]
            }
          ]
        }
      ]
    )
    expect(() => compileAttack(saving)).toThrow(
      'D&D roll table on a hit cannot share the hit with a follow-up save.'
    )
  })

  it('refuses a second hit table whose row lasts', () => {
    const lasting = (seed: number, order: number, conditionId: string) =>
      hitTable(seed, {
        order,
        results: [
          lastingRow(seed, 1, conditionId),
          ...ELEMENTS.slice(1).map((code, index) => damageRow(seed, index + 2, code))
        ]
      })
    expect(() =>
      compileAttack(tableMace([lasting(0xf800, 2, FRIGHTENED), lasting(0xf900, 3, PRONE)]))
    ).toThrow('D&D roll table rows last only on an action with one table.')
  })

  it('refuses a hit whose only damage is the table’s', () => {
    expect(() => compileAttack(tableMace([hitTable(0xfa00, { order: 1 })], []))).toThrow(
      'D&D roll table on a hit needs the hit’s own damage before it.'
    )
  })
})

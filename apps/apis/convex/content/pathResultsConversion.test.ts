import { describe, expect, it } from 'vitest'

import { jsonValueSchema, type JsonValue } from '@artificer-toolkit/schema/projections/identity'
import { spellAuthoredDtoSchema } from '@artificer-toolkit/schema/subjects/spell'
import type { EffectAuthored } from '@artificer-toolkit/shared/authored'
import { compileEffect } from '@artificer-toolkit/shared/compilers'
import {
  canonicalizeRuleDocument,
  checksumCanonicalRuleDocument
} from '@artificer-toolkit/shared/rules/checksum'
import { srdBaselineContent } from '@artificer-toolkit/source-data/srd/index.js'

import formerPathShapes from '../../tests/fixtures/formerPathShapes.json'
import { formerCastingTimeShape } from '../../tests/fixtures/pathResultsMigration'
import repeatedPathShapes from '../../tests/fixtures/repeatedPathShapes.json'
import {
  convertPathResults,
  convertStoredPathResults,
  restatedCastingTimes
} from './pathResultsConversion'

// Four SRD spells as they were stored before ADR 0043, one per selection kind plus the repeat
// offers of Heat Metal: Prismatic Spray (ROLL_TABLE), Divine Word (HIT_POINT_TIERS), Bestow Curse
// (CHOICE). The source conversion rewrote the same records, so both must agree.
const former = jsonValueSchema.parse(formerPathShapes.spells) as { id: string; label: string }[]
const current = (id: string) =>
  jsonValueSchema.parse(
    JSON.parse(JSON.stringify(srdBaselineContent.subjects.spells.find((spell) => spell.id === id)))
  )

// Five SRD effects as they were authored before repeated paths were merged (ADR 0043, slice 4b).
// Vampiric Touch repeats no path: its two hit paths differ in who a repeat offer names.
const REPEATED = [
  ['Reckless Attack', '00000000-0000-0000-c001-950100000000', 1],
  ["an adult black dragon's Bite", '00000000-0002-000a-0070-000300000000', 1],
  ['Flame Strike', '00000020-0000-0210-007e-000000000001', 2],
  ['Heat Metal', '00000020-0000-0210-00a2-000000000001', 2],
  ['Vampiric Touch', '00000020-0000-0210-013b-000000000001', 0]
] as const
const corpus = jsonValueSchema.parse(JSON.parse(JSON.stringify(srdBaselineContent.subjects)))

type AuthoredEffect = { id: string; paths: { id: string }[] }

/** Every authored effect held anywhere under `value`. */
function effectsIn(value: JsonValue): AuthoredEffect[] {
  if (Array.isArray(value)) return value.flatMap(effectsIn)
  if (typeof value !== 'object' || value === null) return []
  const nested = Object.values(value).flatMap(effectsIn)
  return typeof value.invocation === 'object' && Array.isArray(value.paths)
    ? [value as AuthoredEffect, ...nested]
    : nested
}

/** The `pathIds` of every repeat offer held anywhere under `value`. */
function offeredPathIds(value: JsonValue): string[] {
  if (Array.isArray(value)) return value.flatMap(offeredPathIds)
  if (typeof value !== 'object' || value === null) return []
  return Object.entries(value).flatMap(([key, child]) =>
    key === 'pathIds' ? (child as string[]) : offeredPathIds(child)
  )
}

const repeated = (id: string) =>
  effectsIn(jsonValueSchema.parse(repeatedPathShapes.effects)).find((effect) => effect.id === id)!

const MOVED_BY_A_MERGE = new Set(['pathGroupId', 'pathOrder', 'entryOrder'])

/**
 * A compiled value without the path id and the orders a merge moves. A repeat offer embeds the
 * authored paths it re-runs, so those are compared as they compile.
 */
function comparable(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(comparable)
  if (typeof value !== 'object' || value === null) return value
  if ('invocation' in value && 'paths' in value)
    return comparable(compileEffect(value as EffectAuthored))
  return Object.fromEntries(
    Object.entries(value)
      .filter(([key]) => !MOVED_BY_A_MERGE.has(key))
      .map(([key, child]) => [key, comparable(child)])
  )
}

describe('the repeated path merge', () => {
  it.each(REPEATED)('gives %s the paths its SRD record now has', (_label, id, removed) => {
    const former = repeated(id)
    const merged = convertPathResults(former as unknown as JsonValue)

    expect(merged).toEqual(effectsIn(corpus).find((effect) => effect.id === id))
    expect(former.paths.length - (merged as unknown as AuthoredEffect).paths.length).toBe(removed)
    expect(convertPathResults(merged)).toEqual(merged)
  })

  it.each(REPEATED)(
    'compiles %s to the same entries, apart from the path id and orders',
    (_label, id) => {
      const former = repeated(id) as unknown as EffectAuthored
      const merged = convertPathResults(former as unknown as JsonValue) as unknown as EffectAuthored

      expect(comparable(compileEffect(merged))).toEqual(comparable(compileEffect(former)))
    }
  )

  it('leaves no SRD repeat offer naming a path its effect does not have', () => {
    const effects = effectsIn(corpus)
    const dangling = effects.flatMap((effect) => {
      const pathIds = new Set(effect.paths.map((path) => path.id))
      return offeredPathIds(effect.paths as unknown as JsonValue)
        .filter((id) => !pathIds.has(id))
        .map((id) => `${effect.id} ${id}`)
    })

    expect(effects.length).toBeGreaterThan(1000)
    expect(dangling).toEqual([])
    // The paths the merge removed from the five fixtures are in no SRD effect, as a path or by name.
    const kept = new Set(effects.flatMap((effect) => effect.paths.map((path) => path.id)))
    const named = new Set(offeredPathIds(corpus))
    const removed = REPEATED.flatMap(([, id]) => {
      const merged = convertPathResults(repeated(id) as unknown as JsonValue)
      const mergedIds = new Set((merged as unknown as AuthoredEffect).paths.map((path) => path.id))
      return repeated(id)
        .paths.map((path) => path.id)
        .filter((pathId) => !mergedIds.has(pathId))
    })
    expect(removed).toHaveLength(6)
    expect(removed.filter((pathId) => kept.has(pathId) || named.has(pathId))).toEqual([])
  })

  it('keeps apart two equal paths when a repeat offer names only one of them', () => {
    const path = { pathCode: 'ON_HIT', selectionKind: 'FIXED', results: [] }
    const effect: JsonValue = {
      invocation: {},
      paths: [
        { ...path, id: 'named' },
        { ...path, id: 'unnamed' },
        {
          pathCode: 'ON_USE',
          selectionKind: 'FIXED',
          id: 'carrier',
          results: [
            {
              id: 'b',
              lifecycle: { effectOffers: [{ kind: 'REPEAT_SOURCE_PATH', pathIds: ['named'] }] }
            }
          ]
        }
      ]
    }

    expect(convertPathResults(effect)).toEqual(effect)
  })

  it('merges two equal paths whatever their group type, and renames the path an offer names', () => {
    const block = (id: string) => ({ id, order: 1, resultKind: 'SINGLE', outcomes: [] })
    const offer = { kind: 'REPEAT_SOURCE_PATH', pathIds: ['first', 'second'] }
    const carrier = {
      pathCode: 'ON_USE',
      selectionKind: 'FIXED',
      id: 'carrier',
      results: [{ id: 'c', order: 1, lifecycle: { effectOffers: [offer] } }]
    }
    const path = { pathCode: 'ON_HIT', selectionKind: 'FIXED' }

    expect(
      convertPathResults({
        invocation: {},
        paths: [
          { ...path, id: 'first', order: 1, groupType: 'SINGLE', results: [block('a')] },
          carrier,
          { ...path, id: 'second', order: 3, groupType: 'ALL', results: [block('b')] }
        ]
      })
    ).toEqual({
      invocation: {},
      paths: [
        {
          ...path,
          id: 'first',
          order: 1,
          groupType: 'SINGLE',
          results: [block('a'), { ...block('b'), order: 2 }]
        },
        {
          ...carrier,
          results: [
            { id: 'c', order: 1, lifecycle: { effectOffers: [{ ...offer, pathIds: ['first'] }] } }
          ]
        }
      ]
    })
  })
})

describe('the stored path conversion', () => {
  it.each(former.map((spell) => [spell.label, spell] as const))(
    'gives %s the shape the source conversion gave it',
    (_label, spell) => {
      const converted = convertPathResults(spell)

      // The baseline adds the status a seeded record is stored with; the fixture is the bare record.
      expect({ ...(converted as object), status: 'ACTIVE' }).toEqual(current(spell.id))
      expect(spellAuthoredDtoSchema.safeParse(converted).success).toBe(true)
      expect(spellAuthoredDtoSchema.safeParse(spell).success).toBe(false)
    }
  )

  it.each(former.map((spell) => [spell.label, spell] as const))(
    'changes nothing in %s the second time',
    (_label, spell) => {
      const converted = convertPathResults(spell)

      expect(convertPathResults(converted)).toEqual(converted)
    }
  )

  it('converts a path wherever it sits, and an unfinished one as far as it goes', () => {
    const unfinished: JsonValue = {
      effectOffers: [{ effect: { paths: [{ id: 'p', resultBlock: { id: 'b', outcomes: [] } }] } }],
      draft: { effects: [{ paths: [{ id: 'q' }, { id: 'r', selectionKind: 'CHOICE' }] }] }
    }

    expect(convertPathResults(unfinished)).toEqual({
      effectOffers: [
        { effect: { paths: [{ id: 'p', results: [{ id: 'b', order: 1, outcomes: [] }] }] } }
      ],
      draft: { effects: [{ paths: [{ id: 'q' }, { id: 'r', selectionKind: 'CHOICE' }] }] }
    })
  })

  it('changes nothing in the current SRD corpus', () => {
    expect(convertStoredPathResults(corpus)).toEqual(corpus)
  })

  it('converts the Effect a stored compilation embeds, and moves that projection checksum', () => {
    const projection = (path: JsonValue) =>
      canonicalizeRuleDocument({ effectOffers: [{ effect: { paths: [path] } }] })
    const formerJson = projection({ id: 'p', resultBlock: { id: 'b', outcomes: [] } })
    const currentJson = projection({ id: 'p', results: [{ id: 'b', order: 1, outcomes: [] }] })

    expect(
      convertStoredPathResults({
        authoredChecksum: 'kept',
        projectionJson: formerJson,
        projectionChecksum: checksumCanonicalRuleDocument(formerJson)
      })
    ).toEqual({
      authoredChecksum: 'kept',
      projectionJson: currentJson,
      projectionChecksum: checksumCanonicalRuleDocument(currentJson)
    })
  })

  it('keeps an order a block already has', () => {
    expect(
      convertPathResults({ selectionKind: 'FIXED', resultBlock: { id: 'b', order: 3 } })
    ).toEqual({ selectionKind: 'FIXED', results: [{ id: 'b', order: 3 }] })
  })

  it('refuses a path that holds the entries of two selection kinds', () => {
    expect(() =>
      convertPathResults({
        selectionKind: 'CHOICE',
        resultBlock: { id: 'b' },
        options: [{ id: 'o', resultBlock: { id: 'c' } }]
      })
    ).toThrow('holds `results` twice')
  })
})

describe('casting times stored in rounds (RULES-8)', () => {
  const ONE_ROUND = { unit: 'ROUND', amount: 1 }
  const effect = (id: string, activation?: string): { [key: string]: JsonValue } => ({
    id,
    invocation: activation
      ? { kind: 'ACTION', activation: { code: activation, amount: 1 } }
      : { kind: 'PASSIVE' },
    paths: []
  })
  const spell = (castingTime: JsonValue, effects: JsonValue[]): JsonValue => ({
    label: 'Homebrew',
    castingTime,
    effects
  })

  it('gives every SRD spell stored in rounds the casting time its record states', () => {
    // A reaction's printed text is new with the stated casting time: nothing stored held it.
    const spells = jsonValueSchema.parse(
      JSON.parse(
        JSON.stringify(
          srdBaselineContent.subjects.spells.map((record) =>
            'reactionText' in record.castingTime
              ? { ...record, castingTime: { unit: record.castingTime.unit } }
              : record
          )
        )
      )
    )
    const stored = formerCastingTimeShape(spells)

    expect(restatedCastingTimes(stored).length).toBeGreaterThan(250)
    expect(convertPathResults(stored)).toEqual(spells)
  })

  it.each([
    ['an action', 'ACTION', 'ACTION', 'CASTING_EFFECT'],
    ['a bonus action', 'BONUS_ACTION', 'BONUS_ACTION', 'CASTING_EFFECT'],
    ['a reaction', 'REACTION', 'REACTION', 'CASTING_EFFECT'],
    ['Free, which is cast as an action', 'FREE', 'ACTION', 'FREE_CASTING_EFFECT']
  ])('states one round as its casting effect: %s', (_label, activation, unit, reason) => {
    const stored = spell(ONE_ROUND, [effect('passive'), effect('cast', activation)])

    // The Effect keeps the activation it states.
    expect(convertPathResults(stored)).toEqual(
      spell({ unit }, [effect('passive'), effect('cast', activation)])
    )
    expect(restatedCastingTimes(stored)).toEqual([
      { label: 'Homebrew', rounds: 1, castingTime: { unit }, reason }
    ])
  })

  it('does not read the activation of an Effect that a repeat offer names', () => {
    const offered = effect('offered', 'BONUS_ACTION')
    const cast = {
      ...effect('cast', 'ACTION'),
      paths: [
        {
          id: 'p',
          results: [
            { lifecycle: { effectOffers: [{ kind: 'REPEAT_SOURCE_PATH', effectId: 'offered' }] } }
          ]
        }
      ]
    }

    expect(convertPathResults(spell(ONE_ROUND, [offered, cast]))).toEqual(
      spell({ unit: 'ACTION' }, [offered, cast])
    )
  })

  it('states a spell with no activated Effect as an action', () => {
    const stored = spell(ONE_ROUND, [])

    expect(convertPathResults(stored)).toEqual(spell({ unit: 'ACTION' }, []))
    expect(restatedCastingTimes(stored)).toMatchObject([{ reason: 'NO_CASTING_EFFECT' }])
  })

  it('states more than one round as 1 minute', () => {
    const stored = spell({ unit: 'ROUND', amount: 3 }, [effect('cast', 'BONUS_ACTION')])

    expect(convertPathResults(stored)).toEqual(
      spell({ unit: 'MINUTE', amount: 1 }, [effect('cast', 'BONUS_ACTION')])
    )
    expect(restatedCastingTimes(stored)).toEqual([
      {
        label: 'Homebrew',
        rounds: 3,
        castingTime: { unit: 'MINUTE', amount: 1 },
        reason: 'SEVERAL_ROUNDS'
      }
    ])
  })

  it.each([
    [{ unit: 'MINUTE', amount: 10 }],
    [{ unit: 'HOUR', amount: 1 }],
    [{ unit: 'REACTION', reactionText: 'which you take when you are hit' }],
    [{}]
  ])('keeps %j, and reports nothing', (castingTime) => {
    const stored = spell(castingTime, [effect('cast', 'ACTION')])

    expect(convertPathResults(stored)).toEqual(stored)
    expect(restatedCastingTimes(stored)).toEqual([])
  })
})

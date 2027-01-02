import { normalizeCharacterGrantRestrictions } from '@artificer-toolkit/rules-runtime/character/characterGrantFoldRestrictionFacts'
import { sourceTraitRestriction } from '@artificer-toolkit/source-data/srd/classes/mechanics.js'
import {
  defenseGrants,
  defensesFeature,
  type StatBlockDefenseRows
} from '@artificer-toolkit/source-data/srd/defenseGrants.js'
import { describe, expect, it } from 'vitest'

import { effectDtoSchema } from '@artificer-toolkit/schema/effects/effect'
import { featureDtoSchema } from '@artificer-toolkit/schema/features/feature'
import { jsonValueSchema, type JsonValue } from '@artificer-toolkit/schema/projections/identity'
import { facetDtoSchema } from '@artificer-toolkit/schema/shared/facet'
import { spellAuthoredDtoSchema } from '@artificer-toolkit/schema/subjects/spell'
import type { EffectAuthored } from '@artificer-toolkit/shared/authored'
import { compileEffect, spellEffectsAsCast } from '@artificer-toolkit/shared/compilers'
import {
  canonicalizeRuleDocument,
  checksumCanonicalRuleDocument
} from '@artificer-toolkit/shared/rules/checksum'
import { srdBaselineContent } from '@artificer-toolkit/source-data/srd/index.js'
import {
  SRD_ABILITY_DEFINITION_IDS,
  SRD_CONDITION_TYPES,
  srdSystemRecord
} from '@artificer-toolkit/source-data/srd/vocabulary.js'

import formerPathShapes from '../../tests/fixtures/formerPathShapes.json'
import {
  formerCastingTimeShape,
  formerDefenseShape
} from '../../tests/fixtures/pathResultsMigration'
import repeatedPathShapes from '../../tests/fixtures/repeatedPathShapes.json'
import {
  convertPathResults,
  convertStoredPathResults,
  keptCastingActivations,
  removedRuleRecords,
  removedValues,
  restatedCastingTimes,
  convertPrintedStatBlock,
  unmappedDefenses,
  type StoredDefenseType,
  isRecord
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

/** Every SRD spell Effect with the activation it runs with, as a stored Effect stated it (D243). */
const asCast = new Map(
  srdBaselineContent.subjects.spells
    .flatMap(spellEffectsAsCast)
    .map((effect) => [effect.id, jsonValueSchema.parse(JSON.parse(JSON.stringify(effect)))])
)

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

    // A stored Effect states its activation; the SRD record leaves a spell's to its casting time.
    expect(merged).toEqual(asCast.get(id) ?? effectsIn(corpus).find((effect) => effect.id === id))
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
    // No SRD spell restates its casting time on a casting effect (D243).
    expect(convertPathResults(corpus)).toEqual(corpus)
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

describe('failure margin riders as Failed By rows (RULES-9.5)', () => {
  const uuid = (suffix: string) => `00000000-0000-4000-8000-0000000950${suffix}`
  const mummy = srdBaselineContent.subjects.creatures.find(({ label }) => label === 'Mummy')!
  const glare = mummy.features
    .flatMap(({ effects = [] }) => effects)
    .find((effect) =>
      effect.paths.some(({ selectionKind }) => selectionKind === 'FAILED_BY_TIERS')
    )!
  const [failure] = glare.paths
  if (failure?.selectionKind !== 'FAILED_BY_TIERS') throw new Error('Expected the glare’s rows.')
  const [base, margin] = failure.results
  const [frightens] = base!.resultBlocks
  const paralyzed = margin!.resultBlocks[0].outcomes.at(-1)!
  const FRIGHTENED_ID = SRD_CONDITION_TYPES.find(({ code }) => code === 'FRIGHTENED')?.id

  /** The glare as it was stored with a rider: one block, and the margin's condition beside it. */
  const riderPath = (rider: { [key: string]: unknown } = {}) =>
    jsonValueSchema.parse(
      JSON.parse(
        JSON.stringify({
          ...failure,
          selectionKind: 'FIXED',
          results: [
            {
              ...frightens,
              failureMarginRider: {
                id: margin!.id,
                failedBy: 5,
                outcomes: [paralyzed],
                lifecycle: {},
                ...rider
              }
            }
          ]
        })
      )
    )
  const withPath = (path: JsonValue) => ({ ...glare, paths: [path, ...glare.paths.slice(1)] })
  const rowsOf = (path: JsonValue) => {
    const effect = convertPathResults(
      jsonValueSchema.parse(withPath(path))
    ) as unknown as EffectAuthored
    const [converted] = effect.paths
    if (converted?.selectionKind !== 'FAILED_BY_TIERS') throw new Error('Expected rows.')
    return { effect, rows: converted.results }
  }
  /** A value without the ids a conversion derives and the SRD record chose. */
  const withoutIds = (value: unknown): unknown =>
    Array.isArray(value)
      ? value.map(withoutIds)
      : typeof value === 'object' && value !== null
        ? Object.fromEntries(
            Object.entries(value)
              .filter(([key]) => key !== 'id')
              .map(([key, child]) => [key, withoutIds(child)])
          )
        : value
  const idsIn = (value: unknown): string[] =>
    typeof value !== 'object' || value === null
      ? []
      : [
          ...('id' in value && typeof value.id === 'string' ? [value.id] : []),
          ...Object.values(value).flatMap(idsIn)
        ]

  it('gives the Mummy’s Dreadful Glare the rows its SRD record now has', () => {
    const { effect, rows } = rowsOf(riderPath())
    expect(withoutIds(rows)).toEqual(withoutIds(failure.results))
    expect(effectDtoSchema.parse(effect)).toEqual(effect)
    expect(new Set(idsIn(effect)).size).toBe(idsIn(effect).length)
    const stored = jsonValueSchema.parse(effect)
    expect(convertPathResults(stored)).toEqual(stored)
  })

  it('keeps conditions that end on their own triggers in their own block', () => {
    const endTriggers = [{ kind: 'TARGET_TAKES_DAMAGE' }]
    const { rows } = rowsOf(riderPath({ lifecycle: { endTriggers } }))
    expect(rows[1]?.resultBlocks).toMatchObject([
      { order: 1, outcomes: [{ conditionId: FRIGHTENED_ID }] },
      {
        order: 2,
        duration: { durationKind: 'ROUND', amount: 1 },
        lifecycle: { ...frightens.lifecycle, endTriggers },
        outcomes: [{ id: paralyzed.id }]
      }
    ])
  })

  it('states a rider every failure reached as the one row', () => {
    const { rows } = rowsOf(riderPath({ failedBy: 1 }))
    expect(rows.map(({ failedBy }) => failedBy)).toEqual([1])
    expect(rows[0]?.resultBlocks[0].outcomes).toHaveLength(2)
  })

  it('restates a mention of an id inside the block with the id it became', () => {
    const path = {
      id: uuid('01'),
      selectionKind: 'FIXED',
      results: [
        {
          id: uuid('02'),
          order: 1,
          gate: { kind: 'REDUCED_TO_ZERO_BY', damageOutcomeId: uuid('03') },
          outcomes: [{ id: uuid('03'), effectKind: 'DAMAGE' }],
          failureMarginRider: { id: uuid('04'), failedBy: 5, outcomes: [], lifecycle: {} }
        }
      ]
    }
    const converted = convertPathResults(path) as unknown as {
      results: {
        resultBlocks: { gate: { damageOutcomeId: string }; outcomes: { id: string }[] }[]
      }[]
    }
    const [first, second] = converted.results.map(({ resultBlocks }) => resultBlocks[0]!)
    expect(first?.gate.damageOutcomeId).toBe(uuid('03'))
    expect(second?.outcomes[0]?.id).not.toBe(uuid('03'))
    expect(second?.gate.damageOutcomeId).toBe(second?.outcomes[0]?.id)
  })

  it('converts an unfinished draft as far as it goes', () => {
    expect(
      convertPathResults({
        selectionKind: 'FIXED',
        results: [{ id: uuid('14'), order: 1, outcomes: [], failureMarginRider: {} }]
      })
    ).toMatchObject({
      selectionKind: 'FAILED_BY_TIERS',
      results: [{ failedBy: 1, order: 1 }, { order: 2 }]
    })
  })
})

describe('failure margin riders of a follow-up save as Failed By rows (RULES-9)', () => {
  const uuid = (suffix: string) => `00000000-0000-4000-8000-0000000960${suffix}`
  const conditionId = (wanted: string) =>
    SRD_CONDITION_TYPES.find(({ code }) => code === wanted)!.id
  const POISONED = conditionId('POISONED')
  const UNCONSCIOUS = conditionId('UNCONSCIOUS')
  const drow = srdBaselineContent.subjects.creatures.find(({ label }) => label === 'Drow')!
  const crossbow = drow.features
    .filter(({ label }) => label === 'Hand Crossbow')
    .flatMap(({ effects = [] }) => effects)[0]!
  const [path] = crossbow.paths
  if (path?.selectionKind !== 'FIXED') throw new Error('Expected the crossbow’s one result.')
  const [block] = path.results
  const save = block.outcomes.find((outcome) => outcome.effectKind === 'FOLLOW_UP_SAVE')
  if (save?.effectKind !== 'FOLLOW_UP_SAVE' || save.onFailure.kind !== 'FAILED_BY_TIERS')
    throw new Error('Expected the crossbow’s save to hold rows.')
  const [poisons, sleeps] = save.onFailure.results
  const poisoned = poisons!.outcomes[0]!
  const wakes = (sleeps!.outcomes[1] as { endTriggers: unknown[] }).endTriggers
  const HOUR = { id: uuid('01'), durationKind: 'HOUR', amount: 1 }

  /** The crossbow as it was stored: the block timed, the rider beside the failure. */
  const stored = ({
    duration = HOUR as { [key: string]: unknown } | null,
    rider = {},
    change = {}
  }: {
    duration?: { [key: string]: unknown } | null
    rider?: { [key: string]: unknown }
    change?: { [key: string]: unknown }
  } = {}) => {
    const { onFailure: _rows, ...rest } = save
    const { duration: _duration, ...untimed } = poisoned as { duration?: unknown }
    return jsonValueSchema.parse(
      JSON.parse(
        JSON.stringify({
          ...crossbow,
          paths: [
            {
              ...path,
              results: [
                {
                  ...block,
                  ...(duration && { duration }),
                  outcomes: [
                    block.outcomes[0],
                    {
                      ...rest,
                      onFailure: {
                        kind: 'OUTCOMES',
                        endCurrent: false,
                        resultKind: 'SINGLE',
                        outcomes: [untimed]
                      },
                      failureMarginRider: {
                        id: sleeps!.id,
                        failedBy: 5,
                        endsWithOutcomeId: poisoned.id,
                        outcomes: [
                          { id: uuid('02'), effectKind: 'CONDITION', conditionId: UNCONSCIOUS }
                        ],
                        lifecycle: { endTriggers: wakes },
                        ...rider
                      },
                      ...change
                    }
                  ]
                }
              ]
            }
          ]
        })
      )
    )
  }
  type Converted = { kind: string; results: { failedBy: number; outcomes: ConditionRow[] }[] }
  type ConditionRow = {
    id: string
    conditionId: string
    duration?: { id: string; durationKind: string; amount: number }
    endsWithOutcomeId?: string
    endTriggers?: unknown[]
  }
  const converted = (value: JsonValue) => {
    const effect = convertPathResults(value) as unknown as EffectAuthored
    const [result] = effect.paths[0]!.selectionKind === 'FIXED' ? effect.paths[0]!.results : []
    const held = result?.outcomes.at(-1) as unknown as { onFailure: Converted }
    return { effect, result, held, rows: held.onFailure.results }
  }
  const played = (rows: Converted['results']) =>
    rows.map(({ failedBy, outcomes }) => ({
      failedBy,
      outcomes: outcomes.map(({ conditionId: held, duration, endsWithOutcomeId, endTriggers }) => ({
        held,
        duration: duration && [duration.durationKind, duration.amount],
        endsWith: endsWithOutcomeId && outcomes.findIndex(({ id }) => id === endsWithOutcomeId),
        endTriggers
      }))
    }))

  it('gives the Drow’s Hand Crossbow the rows its SRD record now has', () => {
    const { effect, result, rows } = converted(stored())
    expect(result).not.toHaveProperty('duration')
    expect(played(rows)).toEqual(
      played(
        save.onFailure.kind === 'FAILED_BY_TIERS'
          ? (save.onFailure.results as unknown as Converted['results'])
          : []
      )
    )
    expect(played(rows)).toEqual([
      { failedBy: 1, outcomes: [{ held: POISONED, duration: ['HOUR', 1] }] },
      {
        failedBy: 5,
        outcomes: [
          { held: POISONED, duration: ['HOUR', 1] },
          { held: UNCONSCIOUS, duration: ['HOUR', 1], endsWith: 0, endTriggers: wakes }
        ]
      }
    ])
    expect(effectDtoSchema.parse(effect)).toEqual(effect)
    const ids = JSON.stringify(rows).match(/"id":"[^"]+"/g) ?? []
    expect(new Set(ids).size).toBe(ids.length)
    const again = jsonValueSchema.parse(effect)
    expect(convertPathResults(again)).toEqual(again)
  })

  it('counts a result timed in turns in rounds, which are the same turns for a condition', () => {
    const { rows } = converted(stored({ duration: { ...HOUR, durationKind: 'TURN', amount: 3 } }))
    expect(
      rows.flatMap(({ outcomes }) => outcomes.map(({ duration }) => duration?.durationKind))
    ).toEqual(['ROUND', 'ROUND', 'ROUND'])
  })

  it('keeps conditions nothing timed untimed, without the events no effect ever read', () => {
    const { effect, rows } = converted(stored({ duration: null }))
    expect(played(rows)).toEqual([
      { failedBy: 1, outcomes: [{ held: POISONED }] },
      { failedBy: 5, outcomes: [{ held: POISONED }, { held: UNCONSCIOUS }] }
    ])
    expect(effectDtoSchema.parse(effect)).toEqual(effect)
  })

  it('states a rider every failure reached as the one row', () => {
    const { rows } = converted(stored({ rider: { failedBy: 1 } }))
    expect(rows.map(({ failedBy, outcomes }) => [failedBy, outcomes.length])).toEqual([[1, 2]])
  })

  it('drops a rider on a later save, which never read it, and keeps its result timed', () => {
    const { result, held } = converted(stored({ change: { timing: 'TARGET_TURN_END' } }))
    expect(result?.duration).toEqual(HOUR)
    expect(held).not.toHaveProperty('failureMarginRider')
    expect(held.onFailure.kind).toBe('OUTCOMES')
  })

  it('converts an unfinished draft as far as it goes', () => {
    expect(
      convertPathResults({
        outcomes: [{ effectKind: 'FOLLOW_UP_SAVE', failureMarginRider: {} }]
      })
    ).toMatchObject({
      outcomes: [
        { onFailure: { kind: 'FAILED_BY_TIERS', results: [{ failedBy: 1 }, { outcomes: [] }] } }
      ]
    })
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
  /** A casting effect that leaves its activation to the spell's casting time (D243). */
  const casting = (id: string): { [key: string]: JsonValue } => ({
    id,
    invocation: { kind: 'ACTION' },
    paths: []
  })
  const spell = (castingTime: JsonValue, effects: JsonValue[]): JsonValue => ({
    label: 'Homebrew',
    castingTime,
    effects
  })
  const offering = (effectId: string): { [key: string]: JsonValue } => ({
    ...effect('cast', 'ACTION'),
    paths: [
      {
        id: 'p',
        results: [{ lifecycle: { effectOffers: [{ kind: 'REPEAT_SOURCE_PATH', effectId }] } }]
      }
    ]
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

    // The Effect inherits the casting time it gave the spell; a Free one keeps what it states.
    expect(convertPathResults(stored)).toEqual(
      spell({ unit }, [
        effect('passive'),
        activation === unit ? casting('cast') : effect('cast', activation)
      ])
    )
    expect(restatedCastingTimes(stored)).toEqual([
      { label: 'Homebrew', rounds: 1, castingTime: { unit }, reason }
    ])
  })

  it('does not read the activation of an Effect that a repeat offer names', () => {
    const offered = effect('offered', 'BONUS_ACTION')
    const cast = offering('offered')

    expect(convertPathResults(spell(ONE_ROUND, [offered, cast]))).toEqual(
      spell({ unit: 'ACTION' }, [offered, { ...cast, invocation: { kind: 'ACTION' } }])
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
    // One minute is begun with an action, so the bonus action the Effect states is kept and reported.
    expect(keptCastingActivations(convertPathResults(stored))).toMatchObject([
      { label: 'Homebrew', effect: 1, activation: 'BONUS_ACTION' }
    ])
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
    const stored = spell(castingTime, [casting('cast')])

    expect(convertPathResults(stored)).toEqual(stored)
    expect(restatedCastingTimes(stored)).toEqual([])
  })

  describe('an activation a casting effect restates (D243)', () => {
    it.each([
      ['an action', { unit: 'ACTION' }, 'ACTION'],
      ['a bonus action', { unit: 'BONUS_ACTION' }, 'BONUS_ACTION'],
      ['a reaction', { unit: 'REACTION', reactionText: 'when hit' }, 'REACTION'],
      ['the action that begins 10 minutes', { unit: 'MINUTE', amount: 10 }, 'ACTION'],
      ['the action that begins 1 hour', { unit: 'HOUR', amount: 1 }, 'ACTION']
    ])('leaves %s to the casting time, once', (_label, castingTime, activation) => {
      const converted = convertPathResults(
        spell(castingTime, [effect('passive'), effect('cast', activation)])
      )

      expect(converted).toEqual(spell(castingTime, [effect('passive'), casting('cast')]))
      expect(keptCastingActivations(converted)).toEqual([])
      expect(convertPathResults(converted)).toEqual(converted)
    })

    it('keeps the activation of an Effect that a repeat offer names', () => {
      const stored = spell({ unit: 'ACTION' }, [effect('offered', 'ACTION'), offering('offered')])

      expect(convertPathResults(stored)).toEqual(
        spell({ unit: 'ACTION' }, [
          effect('offered', 'ACTION'),
          { ...offering('offered'), invocation: { kind: 'ACTION' } }
        ])
      )
      expect(keptCastingActivations(convertPathResults(stored))).toEqual([])
    })

    it.each([
      ['another activation', { code: 'BONUS_ACTION', amount: 1 }],
      ['more than one of it', { code: 'ACTION', amount: 2 }]
    ])('keeps a casting effect that states %s, and reports it', (_label, activation) => {
      const stored = spell({ unit: 'MINUTE', amount: 10 }, [
        casting('first'),
        { ...casting('second'), invocation: { kind: 'ACTION', activation } }
      ])

      expect(convertPathResults(stored)).toEqual(stored)
      expect(keptCastingActivations(convertPathResults(stored))).toEqual([
        {
          label: 'Homebrew',
          effect: 2,
          activation: activation.code,
          castingTime: { unit: 'MINUTE', amount: 10 }
        }
      ])
    })

    it('leaves a draft alone until it states a casting time', () => {
      const draft = spell({ unit: 'MINUTE' }, [effect('cast', 'ACTION')])

      expect(convertPathResults(draft)).toEqual(draft)
      expect(keptCastingActivations(draft)).toEqual([])
    })

    it('keeps the activation each Effect runs with in a compiled projection', () => {
      const projection = spell({ unit: 'ACTION' }, [effect('cast', 'ACTION')])
      const projectionJson = canonicalizeRuleDocument(projection)
      const stored = {
        compilation: {
          projectionJson,
          projectionChecksum: checksumCanonicalRuleDocument(projectionJson)
        }
      }

      expect(convertStoredPathResults(stored)).toEqual(stored)
      expect(convertStoredPathResults(projection)).toEqual(projection)
    })
  })
})

describe('turn resets stated on a Feature’s uses (RULES-9, D245)', () => {
  const RECHARGE_5 = '00000000-0000-4000-8000-0000000000e8'
  const LEGENDARY_ACTIONS = '00000000-0000-4000-8000-0000000000e2'
  const charges = { id: 'c', limitKind: 'FIXED_AMOUNT', scalingKind: 'NONE', amount: 1 }
  const creatures = jsonValueSchema.parse(
    JSON.parse(JSON.stringify(srdBaselineContent.subjects.creatures))
  ) as { features?: { charges?: { [key: string]: JsonValue } }[] }[]

  /** The SRD creatures as they were stored while a rule record held each turn reset. */
  const formerCreatures = creatures.map((creature) => ({
    ...creature,
    features: creature.features?.map((feature) => {
      if (feature.charges?.resetKind === 'TURN_START')
        return {
          ...feature,
          ruleDefinitionIds: [LEGENDARY_ACTIONS],
          charges: { ...feature.charges, resetKind: 'MANUAL' }
        }
      if (feature.charges?.resetKind !== 'RECHARGE_ROLL') return feature
      const { rechargeMinimumRoll, ...former } = feature.charges
      return {
        ...feature,
        ruleDefinitionIds: [
          {
            4: '00000000-0000-4000-8000-0000000000e6',
            5: RECHARGE_5,
            6: '00000000-0000-4000-8000-0000000000ea'
          }[Number(rechargeMinimumRoll)]!
        ],
        charges: { ...former, resetKind: 'MANUAL' }
      }
    })
  }))

  it('states every stored SRD recharge and legendary pool as the SRD now authors it', () => {
    const stored = jsonValueSchema.parse(formerCreatures)
    expect(stored).not.toEqual(creatures)
    const converted = convertPathResults(stored)
    expect(converted).toEqual(creatures)
    // A second run changes nothing.
    expect(convertPathResults(converted)).toEqual(converted)
    expect(convertStoredPathResults(stored)).toEqual(creatures)
  })

  it('drops the rule records no Feature was read for, since a Feature names none (RULES-9.T3)', () => {
    expect(
      convertPathResults({
        ruleDefinitionIds: ['other', RECHARGE_5],
        charges: { ...charges, resetKind: 'MANUAL' }
      })
    ).toEqual({ charges: { ...charges, resetKind: 'RECHARGE_ROLL', rechargeMinimumRoll: 5 } })
    expect(convertPathResults({ id: 'f', ruleDefinitionIds: ['other'] })).toEqual({ id: 'f' })
  })

  it('states the failed-save record a Feature named as the modifier it grants (RULES-9.T3)', () => {
    const FAILED_SAVE = '00000000-0000-4000-8000-0000000000e4'
    const lich = srdBaselineContent.subjects.creatures.find(({ label }) => label === 'Lich')
    const current = lich?.features?.find(({ grants }) =>
      grants?.modifiers?.some(({ valueDomainCode }) => valueDomainCode === 'FAILED_SAVE_SUCCESS')
    )
    if (!current?.grants?.modifiers) throw new Error('The SRD Lich must turn failed saves.')
    const { grants: _grants, ...withoutGrant } = jsonValueSchema.parse(
      JSON.parse(JSON.stringify(current))
    ) as { [key: string]: JsonValue }
    const converted = convertPathResults({ ...withoutGrant, ruleDefinitionIds: [FAILED_SAVE] })
    // The stored Feature becomes the one the SRD authors; only the grant's id is the Feature's own.
    expect(featureDtoSchema.parse(converted)).toEqual({
      ...current,
      grants: {
        modifiers: [{ ...current.grants.modifiers[0], id: `${current.id}:failed-save-success` }]
      }
    })
    expect(convertPathResults(converted)).toEqual(converted)
    // A Feature that already grants modifiers keeps them, and a compiled Feature lists the grant.
    const other = { id: 'm', order: 0 }
    expect(
      convertPathResults({
        id: 'f',
        description: '',
        grants: { senses: [], modifiers: [other] },
        ruleDefinitionIds: [FAILED_SAVE]
      })
    ).toMatchObject({
      grants: {
        senses: [],
        modifiers: [other, { id: 'f:failed-save-success', order: 1, modifierKind: 'ENABLE' }]
      }
    })
    expect(convertPathResults({ id: 'f', ruleDefinitionIds: [FAILED_SAVE] })).toEqual({
      id: 'f',
      modifiers: [
        {
          id: 'f:failed-save-success',
          order: 0,
          grantKind: 'MODIFIER_GRANT',
          selectionKind: 'GRANTED',
          valueDomainCode: 'FAILED_SAVE_SUCCESS',
          modifierKind: 'ENABLE',
          scope: 'GLOBAL',
          domain: {}
        }
      ]
    })
  })

  it('converts the Feature a stored compilation holds, and moves that projection checksum', () => {
    const formerJson = canonicalizeRuleDocument({
      features: [{ ruleDefinitionIds: [RECHARGE_5], charges: { ...charges, resetKind: 'MANUAL' } }]
    })
    const currentJson = canonicalizeRuleDocument({
      features: [{ charges: { ...charges, resetKind: 'RECHARGE_ROLL', rechargeMinimumRoll: 5 } }]
    })
    expect(
      convertStoredPathResults({
        projectionJson: formerJson,
        projectionChecksum: checksumCanonicalRuleDocument(formerJson)
      })
    ).toEqual({
      projectionJson: currentJson,
      projectionChecksum: checksumCanonicalRuleDocument(currentJson)
    })
  })

  it('refuses a recharge rule it cannot state on uses, so the migration reports it', () => {
    expect(() => convertPathResults({ ruleDefinitionIds: [RECHARGE_5] })).toThrow(
      'A recharge rule needs exactly one roll and uses of its own to restore.'
    )
    expect(() =>
      convertPathResults({
        ruleDefinitionIds: [RECHARGE_5, '00000000-0000-4000-8000-0000000000ea'],
        charges: { ...charges, resetKind: 'MANUAL' }
      })
    ).toThrow('A recharge rule needs exactly one roll and uses of its own to restore.')
  })

  it('keeps the reset a legendary action pool states when it is not the one its rule applied', () => {
    const pool = { section: 'LEGENDARY_ACTION', charges: { ...charges, resetKind: 'LONG_REST' } }
    expect(convertPathResults({ ...pool, ruleDefinitionIds: [LEGENDARY_ACTIONS] })).toEqual(pool)
    expect(convertPathResults(pool)).toEqual(pool)
  })
})

describe('defenses as modifiers (D245)', () => {
  const stored =
    (kind: StoredDefenseType['kind']) =>
    ({ id, code, label }: { id: string; code: string; label: string }): StoredDefenseType => ({
      systemId: srdSystemRecord.id,
      kind,
      id,
      code,
      label
    })
  const defenseTypes = [
    ...srdSystemRecord.damageTypes.map(stored('DAMAGE_TYPE')),
    ...srdSystemRecord.conditionTypes.map(stored('CONDITION_TYPE'))
  ]
  const typeId = (code: string) => defenseTypes.find((type) => type.code === code)!.id
  const text = { defenseTypes, systemId: srdSystemRecord.id }
  const unlabelled: Record<string, JsonValue> = {
    damageVulnerabilities: ['radiant while in shadow', 'COLD'],
    damageResistances: [typeId('FIRE'), 'Fire', ' acid '],
    damageImmunities: ['poison', 'nonmagical weapon damage'],
    qualifiedDamageDefenses: [
      { kind: 'IMMUNITY', damageTypeIds: [typeId('SLASHING')], bypassedBy: ['SILVERED'] },
      { damageTypeIds: [] },
      { kind: 'RESISTANCE', damageTypeIds: [typeId('PIERCING')], bypassedBy: ['MAGICAL'] }
    ],
    conditionImmunities: ['charmed', typeId('PRONE'), 'being lonely']
  }
  const bite = { id: 'bite', label: 'Bite', order: 4 }
  const homebrew = {
    id: 'ash-hound',
    label: 'Ash Hound',
    systemId: srdSystemRecord.id,
    features: [bite],
    ...unlabelled
  }
  const rows: StatBlockDefenseRows = {
    damageDefenses: [
      { kind: 'VULNERABILITY', damageTypeIds: [typeId('COLD')] },
      { kind: 'RESISTANCE', damageTypeIds: [typeId('FIRE'), typeId('ACID')] },
      { kind: 'RESISTANCE', damageTypeIds: [typeId('PIERCING')], bypassedBy: ['MAGICAL'] },
      { kind: 'IMMUNITY', damageTypeIds: [typeId('POISON')] },
      { kind: 'IMMUNITY', damageTypeIds: [typeId('SLASHING')], bypassedBy: ['SILVERED'] }
    ],
    conditionTypeIds: [typeId('CHARMED'), typeId('PRONE')]
  }
  const converted = {
    id: 'ash-hound',
    label: 'Ash Hound',
    systemId: srdSystemRecord.id,
    features: [bite, defensesFeature('ash-hound', 5, rows)]
  }

  it.each(['ONE_LIST', 'FOUR_LISTS'] as const)(
    'gives every SRD creature stored with %s the feature its record has',
    (shape) => {
      const creatures = jsonValueSchema.parse(
        JSON.parse(JSON.stringify(srdBaselineContent.subjects.creatures))
      )
      const former = formerDefenseShape(creatures, shape)

      expect(former).not.toEqual(creatures)
      expect(convertPathResults(former)).toEqual(creatures)
      expect(unmappedDefenses(former, text)).toEqual([])
    }
  )

  it('reads text that names a type of the System, and reports what it leaves out', () => {
    expect(convertPathResults(homebrew, { defenseTypes })).toEqual(converted)
    const again = jsonValueSchema.parse(converted)
    expect(convertPathResults(again, { defenseTypes })).toEqual(converted)
    expect(unmappedDefenses(homebrew, { defenseTypes })).toEqual([
      { label: 'Ash Hound', kind: 'VULNERABILITY', text: 'radiant while in shadow' },
      { label: 'Ash Hound', kind: 'IMMUNITY', text: 'nonmagical weapon damage' },
      { label: 'Ash Hound', kind: 'CONDITION_IMMUNITY', text: 'being lonely' }
    ])
    expect(unmappedDefenses(again, { defenseTypes })).toEqual([])
  })

  it('reports a defense whose draft never chose its kind, which no modifier can state', () => {
    const draft = { id: 'draft', damageDefenses: [{ damageTypeIds: [typeId('FIRE')] }] }

    expect(convertPathResults(draft, text)).toEqual({ id: 'draft' })
    expect(unmappedDefenses(draft, text)).toEqual([
      { label: '', kind: 'NOT_CHOSEN', text: typeId('FIRE') }
    ])
  })

  it('matches text only to the types of the System the record belongs to', () => {
    const elsewhere = { ...homebrew, systemId: '00000000-0000-4000-8000-0000000000aa' }

    expect(unmappedDefenses(elsewhere, text).map((entry) => entry.text)).toEqual([
      'radiant while in shadow',
      'COLD',
      'Fire',
      ' acid ',
      'poison',
      'nonmagical weapon damage',
      'charmed',
      'being lonely'
    ])
  })

  it('converts a summoned stat block, a snapshot and a compiled projection', () => {
    const summon = {
      systemId: srdSystemRecord.id,
      effects: [{ id: 'summon', statBlock: unlabelled }]
    }
    // A compiled Creature keeps no features, so its projection only loses the lists.
    const projectionJson = canonicalizeRuleDocument({ label: 'Ash Hound', ...unlabelled })

    expect(convertPathResults(summon, { defenseTypes })).toEqual({
      systemId: srdSystemRecord.id,
      effects: [
        { id: 'summon', statBlock: { grants: { modifiers: defenseGrants('summon', rows) } } }
      ]
    })
    const convertedJson = canonicalizeRuleDocument({ label: 'Ash Hound' })
    expect(
      convertStoredPathResults(
        {
          payload: homebrew,
          compilation: {
            projectionJson,
            projectionChecksum: checksumCanonicalRuleDocument(projectionJson)
          }
        },
        text
      )
    ).toEqual({
      payload: converted,
      compilation: {
        projectionJson: convertedJson,
        projectionChecksum: checksumCanonicalRuleDocument(convertedJson)
      }
    })
  })

  it('prints a finished Encounter stat block with its defense lines, once', () => {
    const printed = convertPrintedStatBlock({ armorClass: 13, ...unlabelled }, text)

    expect(printed).toEqual({
      armorClass: 13,
      damageDefenses: rows.damageDefenses!.map(({ bypassedBy, ...defense }) => ({
        ...defense,
        ...(bypassedBy && { restriction: { constraint: 'EXCLUDE', traits: bypassedBy } })
      })),
      conditionImmunities: rows.conditionTypeIds
    })
    expect(convertPrintedStatBlock(printed, text)).toEqual(printed)
  })

  describe('a modifier that named one type and what bypasses it', () => {
    const resistance = {
      id: 'ward',
      valueDomainCode: 'DAMAGE_RESISTANCE',
      payload: { damageTypeId: typeId('FIRE'), bypassedBy: ['MAGICAL'] }
    }
    const restriction = sourceTraitRestriction((entry) => `ward:source-trait:${entry}`, 'EXCLUDE', [
      'MAGICAL'
    ])
    const condition = restriction.groups[0]!.contexts[0]!.conditions![0]!

    it('lists the type and restricts the attack', () => {
      expect(convertPathResults(resistance)).toEqual({
        ...resistance,
        payload: { damageTypeIds: [typeId('FIRE')] },
        restrictions: restriction
      })
      expect(
        convertPathResults({
          id: 'calm',
          valueDomainCode: 'CONDITION_IMMUNITY',
          payload: { conditionTypeId: typeId('CHARMED') }
        })
      ).toMatchObject({ payload: { conditionTypeIds: [typeId('CHARMED')] } })
    })

    it('keeps a restriction it already had: each group also asks for the attack', () => {
      const raging = { id: 'raging', subject: 'CHARACTER', order: 0, conditions: [] }
      expect(
        convertPathResults({
          ...resistance,
          restrictions: { id: 'held', groups: [{ id: 'group', order: 0, contexts: [raging] }] }
        })
      ).toMatchObject({
        restrictions: {
          id: 'held',
          groups: [{ id: 'group', contexts: [raging, { order: 1, conditions: [condition] }] }]
        }
      })
    })

    it('restricts an active effect in the form the grant fold reads', () => {
      expect(convertPathResults({ ...resistance, restrictions: [] })).toMatchObject({
        restrictions: normalizeCharacterGrantRestrictions(restriction)
      })
    })

    it('leaves a modifier of another kind alone', () => {
      const replacement = {
        id: 'ember',
        valueDomainCode: 'DAMAGE_TYPE',
        payload: { damageTypeId: typeId('FIRE') }
      }
      expect(convertPathResults(replacement)).toEqual(replacement)
    })
  })
})

describe('fields that named an internal rule record (RULES-9.T8, D245)', () => {
  const BREATHING = '00000000-0000-4000-8000-0000000000d6'
  const OPPORTUNITY = '00000000-0000-4000-8000-0000000000d1'
  const CONCENTRATION = '00000000-0000-4000-8000-0000000000c3'
  const OTHER = '00000000-0000-4000-8000-0000000000ff'
  const trigger = { kind: 'MOVEMENT', stage: 'BEFORE_LEAVE_REACH', perceptionRequirement: null }

  it('leaves the rule of a movement reaction to the System, and reports one it did not use', () => {
    const reaction = (eligibilityDefinitionId: string) => ({
      label: 'Riposte',
      invocation: { reactionTrigger: { ...trigger, eligibilityDefinitionId } }
    })
    const converted = { label: 'Riposte', invocation: { reactionTrigger: trigger } }

    expect(convertPathResults(reaction(OPPORTUNITY))).toEqual(converted)
    expect(removedRuleRecords(reaction(OPPORTUNITY))).toEqual([])
    expect(convertPathResults(reaction(OTHER))).toEqual(converted)
    expect(removedRuleRecords(reaction(OTHER))).toEqual([
      { label: 'Riposte', kind: 'MOVEMENT_REACTION_RULE', text: OTHER }
    ])
    expect(convertPathResults(converted)).toEqual(converted)
    expect(removedRuleRecords(converted)).toEqual([])
  })

  it('takes the capabilities a hold stopped out of every shape, and reports each', () => {
    const state = {
      id: 'state',
      order: 1,
      kind: 'CONDITIONAL_TARGET_STATE',
      conditionIds: ['blind']
    }
    const follow = { id: 'follow', order: 2, kind: 'SOURCE_FOLLOWS_TARGET' }
    const hold = { label: 'Crush', outcomes: [{ modules: [state, follow] }] }
    const active = { kind: 'ACTOR_RELATIONSHIP', relationshipOutcomeId: 'hold', modules: [follow] }

    const storedHold = {
      label: 'Crush',
      outcomes: [
        {
          modules: [
            { ...state, capabilityDefinitionIds: [BREATHING] },
            follow,
            {
              id: 'stop',
              order: 3,
              kind: 'TARGET_CAPABILITY_SUPPRESSION',
              capabilityDefinitionIds: [BREATHING, OTHER]
            }
          ]
        }
      ]
    }
    expect(convertPathResults(storedHold)).toEqual(hold)
    expect(removedRuleRecords(storedHold)).toEqual([
      { label: 'Crush', kind: 'HELD_CAPABILITY', text: 'Breathing' },
      { label: 'Crush', kind: 'HELD_CAPABILITY', text: 'Breathing' },
      { label: 'Crush', kind: 'HELD_CAPABILITY', text: OTHER }
    ])

    const storedActive = {
      ...active,
      capabilitySuppressions: [
        { id: 'stop', order: 0, kind: 'CAPABILITY_SUPPRESS', capabilityDefinitionIds: [BREATHING] }
      ]
    }
    expect(convertStoredPathResults(storedActive)).toEqual(active)
    expect(removedRuleRecords(storedActive)).toEqual([
      { label: '', kind: 'HELD_CAPABILITY', text: 'Breathing' }
    ])
  })

  it('keeps what a condition stops, since the runtime reads it', () => {
    const condition = {
      kind: 'CONDITION_RULE_STATE',
      capabilitySuppressions: [
        { id: 'stop', order: 0, kind: 'CAPABILITY_SUPPRESS', capabilityDefinitionIds: [OTHER] }
      ]
    }
    expect(convertPathResults(condition)).toEqual(condition)
    expect(removedRuleRecords(condition)).toEqual([])
  })

  describe('a saving throw modifier that named the Concentration rule', () => {
    const modifier = (domain: Record<string, JsonValue>) => ({
      id: 'focus',
      valueDomainCode: 'SAVING_THROW_MODIFIER',
      modifierKind: 'ROLL_INFLUENCE',
      payload: { influence: 'ADVANTAGE' },
      domain
    })
    const plain = modifier({ ability: 'CONSTITUTION' })
    const named = modifier({ ability: 'CONSTITUTION', ruleDefinitionId: CONCENTRATION })

    it('is restricted to saves made to keep Concentration, in a form the schema reads', () => {
      const converted = convertPathResults(named)
      expect(converted).toEqual({
        ...plain,
        restrictions: {
          id: 'focus:concentration-save',
          groups: [
            expect.objectContaining({
              contexts: [
                expect.objectContaining({
                  subject: 'CHARACTER',
                  conditions: [expect.objectContaining({ predicateCode: 'CONCENTRATION_SAVE' })]
                })
              ]
            })
          ]
        }
      })
      expect(
        facetDtoSchema.safeParse((converted as { restrictions: unknown }).restrictions).success
      ).toBe(true)
      expect(convertPathResults(jsonValueSchema.parse(converted))).toEqual(converted)
    })

    it('keeps the restriction it had: each group also asks for the save', () => {
      const raging = { id: 'raging', subject: 'CHARACTER', order: 0, conditions: [] }
      expect(
        convertPathResults({
          ...named,
          restrictions: { id: 'held', groups: [{ id: 'group', order: 0, contexts: [raging] }] }
        })
      ).toMatchObject({
        restrictions: {
          id: 'held',
          groups: [
            {
              contexts: [
                raging,
                { order: 1, conditions: [{ predicateCode: 'CONCENTRATION_SAVE' }] }
              ]
            }
          ]
        }
      })
    })

    it('restricts an active effect in the form the grant fold reads', () => {
      expect(convertPathResults({ ...named, restrictions: [] })).toMatchObject({
        domain: { ability: 'CONSTITUTION' },
        restrictions: [{ conditions: [{ kind: 'HOLDER_KIND' }, { kind: 'CONCENTRATION_SAVE' }] }]
      })
    })

    it('drops a rule never chosen, and refuses one no restriction states', () => {
      expect(convertPathResults(modifier({ ability: 'WISDOM', ruleDefinitionId: '' }))).toEqual(
        modifier({ ability: 'WISDOM' })
      )
      expect(() =>
        convertPathResults(modifier({ ability: 'WISDOM', ruleDefinitionId: OTHER }))
      ).toThrow('no restriction states')
    })
  })
})

describe('the XP a creature stated (RULES-10)', () => {
  const ratingId = (code: string) =>
    srdSystemRecord.challengeRatings.find((rating) => rating.code === code)!.id
  const creature = (code: string | undefined, xp?: number): JsonValue => ({
    label: 'Ash Hound',
    abilityScores: { STRENGTH: 10 },
    ...(code && { challengeRatingId: ratingId(code) }),
    ...(xp !== undefined && { xp })
  })

  it('goes without a word when it is what the challenge rating gives', () => {
    expect(convertPathResults(creature('CR_5', 1800))).toEqual(creature('CR_5'))
    expect(removedValues(creature('CR_5', 1800))).toEqual([])
  })

  it.each([
    ['CR_5', 2000],
    ['CR_0', 25],
    ['CR_0', 0],
    ['CR_0', 10]
  ])('stays where challenge rating %s does not fill in %d', (code, xp) => {
    expect(convertPathResults(creature(code, xp))).toEqual(creature(code, xp))
    expect(removedValues(creature(code, xp))).toEqual([])
  })

  it('goes and is reported where there is no challenge rating', () => {
    expect(convertPathResults(creature(undefined, 25))).toEqual(creature(undefined))
    expect(removedValues(creature(undefined, 25))).toEqual([
      { label: 'Ash Hound', kind: 'TYPED_XP', text: '25 XP; it has no challenge rating' }
    ])
  })

  it('is not read from a System challenge rating, which also held one', () => {
    const rating = { id: ratingId('CR_5'), label: '5', xp: 1800 }
    expect(convertPathResults([rating])).toEqual([rating])
    expect(removedValues([rating])).toEqual([])
  })
})

describe('modifiers and conditions nothing read (RULES-10)', () => {
  const modifier = (valueDomainCode: string, modifierKind: string) => ({
    id: `${valueDomainCode}-${modifierKind}`,
    grantKind: 'MODIFIER_GRANT',
    valueDomainCode,
    modifierKind
  })
  const armor = modifier('ARMOR_CLASS', 'BONUS')
  const feature = (...modifiers: JsonValue[]): JsonValue => ({
    label: 'Arcane Reserve',
    grants: { modifiers }
  })

  it('takes each such modifier off its feature, and reports it', () => {
    const stored = feature(
      modifier('SPELL_SLOT_COUNT', 'BONUS'),
      armor,
      modifier('DAMAGE', 'REPLACE_DAMAGE_TYPE'),
      // A draft's modifier whose kind was never chosen.
      { id: 'unfinished', grantKind: 'MODIFIER_GRANT', valueDomainCode: 'SHAPE' }
    )
    const converted = convertPathResults(stored)
    expect(converted).toEqual(feature(armor))
    expect(convertPathResults(converted)).toEqual(converted)
    expect(removedValues(stored)).toEqual(
      ['SPELL_SLOT_COUNT BONUS', 'DAMAGE REPLACE_DAMAGE_TYPE', 'SHAPE no kind'].map((text) => ({
        label: 'Arcane Reserve',
        kind: 'RETIRED_MODIFIER',
        text
      }))
    )
    expect(removedValues(converted)).toEqual([])
  })

  it('leaves the same words alone where another field holds them', () => {
    const kept = feature(modifier('RANGE', 'BONUS'), {
      ...armor,
      payload: { valueKind: 'PROFICIENCY_BONUS' },
      restrictions: {
        groups: [
          { contexts: [{ subject: 'SPELL', conditions: [{ predicateCode: 'DAMAGE_TYPE' }] }] }
        ]
      }
    })
    expect(convertPathResults(kept)).toEqual(kept)
    expect(removedValues(kept)).toEqual([])
  })

  it.each([
    'ARMOR_CLASS',
    'CONDITION_TYPE',
    'CREATURE_IS_MOUNT',
    'DURATION',
    'RANGE',
    'SAVING_THROW_ABILITY',
    'SAVING_THROW_ABILITY_BONUS',
    'SAVING_THROW_DC',
    'SKILL_SCORE',
    'SPELLCASTING',
    'SPELLCASTING_ABILITY'
  ])('refuses a %s condition it cannot drop without widening what it limits', (predicateCode) => {
    expect(() =>
      convertPathResults(
        feature({
          ...armor,
          restrictions: { groups: [{ conditions: [{ predicateCode }] }] }
        })
      )
    ).toThrow(`${predicateCode}, which is no longer a condition`)
  })

  const asks = (subject: string, predicateCode?: string): JsonValue => ({
    groups: [{ contexts: [{ subject, conditions: predicateCode ? [{ predicateCode }] : [] }] }]
  })

  it('refuses a Feature option restricted by what Builder never read', () => {
    const restrictedTo = (subject: string): JsonValue => ({
      label: 'Invocations',
      options: [{ label: 'Armored Mind', restrictions: asks(subject) }]
    })
    expect(() => convertPathResults(restrictedTo('EQUIPMENT'))).toThrow(
      `"Armored Mind": Equipment cannot be used in a feature option's Restrictions.`
    )
    expect(() => convertPathResults(restrictedTo('CHARACTER'))).toThrow(
      `"Armored Mind": Character needs a requirement in a feature option's Restrictions.`
    )
    const levelled: JsonValue = {
      label: 'Invocations',
      options: [{ label: 'Armored Mind', restrictions: asks('CHARACTER', 'CHARACTER_LEVEL') }]
    }
    expect(convertPathResults(levelled)).toEqual(levelled)
  })

  const path = (pathCode: string, restrictions: JsonValue): JsonValue => ({
    label: 'Arcane Reserve',
    effects: [{ paths: [{ pathCode, restrictions }] }]
  })
  it.each<[string, JsonValue, string]>([
    [
      'a modifier',
      feature({ ...armor, restrictions: asks('CLASS') }),
      `"Arcane Reserve": CLASS cannot be used in a modifier's Restrictions.`
    ],
    [
      'a spell filter',
      feature({ grantKind: 'SPELL_GRANT', filters: asks('SPELL', 'DAMAGE_TYPE') }),
      `"Arcane Reserve": Damage Type cannot be used in a spell grant's Filters.`
    ],
    [
      'a spell grant',
      feature({ grantKind: 'SPELL_GRANT', restrictions: asks('CHARACTER') }),
      `"Arcane Reserve": Character cannot be used in a spell grant's Restrictions.`
    ],
    [
      'a feature',
      { label: 'Arcane Reserve', restrictions: asks('CHARACTER', 'CAN_ACT') },
      `cannot be used in a feature's Restrictions.`
    ],
    [
      'an item',
      { label: 'Keen Blade', category: 'WEAPON', restrictions: asks('SUBCLASS') },
      `"Keen Blade": Subclass cannot be used in an item's Restrictions.`
    ],
    [
      'an item effect',
      { label: 'Keen Blade', effects: [{ requirements: asks('CHARACTER', 'CAN_ACT') }] },
      `cannot be used in an item effect's Requirements.`
    ],
    [
      'starting equipment',
      { label: 'Sage', options: [{ eligibility: asks('CHARACTER', 'SIZE') }] },
      `"Sage": Size cannot be used in a starting equipment option's Eligibility.`
    ],
    ['an On Use path', path('ON_USE', asks('EQUIPMENT')), 'cannot be used in On Use restrictions.'],
    [
      'an On Hit path',
      path('ON_HIT', asks('EQUIPMENT', 'TARGET_HAS_NOT_TAKEN_TURN')),
      'cannot be used in On Hit and On Crit restrictions.'
    ],
    [
      'a failed save path',
      path('ON_SAVE_FAIL', asks('EQUIPMENT')),
      'cannot be used in saving throw result restrictions.'
    ],
    [
      'a basic action',
      { kind: 'BASIC_ACTION', label: 'Dash', restrictions: asks('SPELL') },
      `"Dash": Spell cannot be used in a basic action's restrictions.`
    ]
  ])('refuses what %s asks and never read, by its record and place', (_where, stored, message) => {
    expect(() => convertPathResults(stored)).toThrow(message)
  })

  it('refuses a Creature’s own restrictions and its On Use ones, by the Creature and the feature', () => {
    const rat = (feature: { [key: string]: JsonValue }): JsonValue => ({
      label: 'Rat',
      abilityScores: { STRENGTH: 2 },
      features: [{ label: 'Keen Smell', ...feature }]
    })
    const own = "Restrictions cannot be used on a Creature's feature or option."
    expect(() => convertPathResults(rat({ restrictions: asks('CHARACTER') }))).toThrow(
      `"Rat": "Keen Smell": ${own}`
    )
    expect(() =>
      convertPathResults(rat({ options: [{ label: 'Sniff', restrictions: asks('CHARACTER') }] }))
    ).toThrow(`"Rat": "Sniff": ${own}`)
    expect(() =>
      convertPathResults(
        rat({
          effects: [{ paths: [{ pathCode: 'ON_USE', restrictions: asks('CHARACTER', 'CAN_ACT') }] }]
        })
      )
    ).toThrow(`"Keen Smell": On Use restrictions cannot be used on a Creature's action.`)
    const read = rat({
      effects: [
        { paths: [{ pathCode: 'ON_HIT', restrictions: asks('CREATURE', 'CREATURE_SIZE') }] }
      ]
    })
    expect(convertPathResults(read)).toEqual(read)
  })

  it('takes the mode off an Ability Score condition, and refuses one on every ability', () => {
    const strength = (authoringModeKind?: string): JsonValue => ({
      label: 'Grappler',
      prerequisites: {
        groups: [
          {
            contexts: [
              {
                subject: 'CHARACTER',
                conditions: [
                  {
                    predicateCode: 'ABILITY_SCORE',
                    min: 13,
                    ...(authoringModeKind && { authoringModeKind })
                  }
                ]
              }
            ]
          }
        ]
      }
    })
    expect(convertPathResults(strength('SELECTED'))).toEqual(strength())
    expect(convertPathResults(strength())).toEqual(strength())
    expect(() => convertPathResults(strength('ALL'))).toThrow(
      '"Grappler": an Ability Score condition on every ability was never met.'
    )
  })

  it('turns the two proficiency toggles of a check modifier into one choice, and refuses both', () => {
    const checks = (domain: { [key: string]: JsonValue }): JsonValue => ({
      label: 'Reliable Talent',
      grants: {
        modifiers: [{ valueDomainCode: 'ABILITY_CHECK', modifierKind: 'BONUS', domain }]
      }
    })
    const converted = (domain: { [key: string]: JsonValue }) => convertPathResults(checks(domain))
    expect(converted({ ability: 'STRENGTH', proficientOnly: true })).toEqual(
      checks({ ability: 'STRENGTH', proficiency: 'PROFICIENT' })
    )
    expect(converted({ proficientOnly: false, unproficientOnly: true })).toEqual(
      checks({ proficiency: 'NOT_PROFICIENT' })
    )
    expect(converted({ proficientOnly: false })).toEqual(checks({}))
    expect(converted({ proficiency: 'PROFICIENT' })).toEqual(checks({ proficiency: 'PROFICIENT' }))
    expect(() => converted({ proficientOnly: true, unproficientOnly: true })).toThrow(
      '"Reliable Talent": a modifier on checks that both add proficiency and add none covers no check.'
    )
  })

  it('refuses a related subject, which nothing looked up', () => {
    const restrictions = {
      groups: [
        {
          contexts: [
            { subject: 'CHARACTER', conditions: [{ kind: 'EXISTS', relationCode: 'FEATURE' }] }
          ]
        }
      ]
    }
    expect(() => convertPathResults({ label: 'Arcane Reserve', restrictions })).toThrow(
      `"Arcane Reserve": Related Subject cannot be used in a feature's Restrictions.`
    )
    // A feat's prerequisites keep it.
    const feat = { label: 'Grappler', prerequisites: restrictions }
    expect(convertPathResults(feat)).toEqual(feat)
  })

  it('takes the Restrictions off a grant that never read them, and reports each', () => {
    const grants = (restricted: boolean): JsonValue => ({
      label: 'Keen Senses',
      grants: Object.fromEntries(
        ['PROFICIENCY_GRANT', 'SENSE_GRANT', 'FEAT_GRANT'].map((grantKind) => [
          grantKind,
          [
            {
              id: `${grantKind}-id`,
              grantKind,
              ...(restricted && { restrictions: asks('CHARACTER', 'CHARACTER_LEVEL') })
            }
          ]
        ])
      )
    })
    expect(convertPathResults(grants(true))).toEqual(grants(false))
    expect(removedValues(grants(true))).toEqual(
      ['PROFICIENCY_GRANT', 'SENSE_GRANT', 'FEAT_GRANT'].map((grantKind) => ({
        label: 'Keen Senses',
        kind: 'UNREAD_RESTRICTIONS',
        text: `${grantKind} ${grantKind}-id`
      }))
    )
    expect(removedValues(grants(false))).toEqual([])
  })

  it('takes the grants nothing read off a Creature or a Vehicle, and reports each', () => {
    const grant = (id: string) => [{ id }]
    const creature = (unread: boolean): JsonValue => ({
      label: 'Hell Hound',
      abilityScores: { STRENGTH: 17 },
      features: [
        {
          label: 'Language Limitation',
          ...(unread && { grants: { proficiencies: grant('infernal') } })
        },
        {
          label: 'Pack Tactics',
          grants: { modifiers: grant('advantage'), ...(unread && { senses: grant('scent') }) },
          options: [{ label: 'Howl', ...(unread && { grants: { modifiers: grant('fear') } }) }]
        }
      ]
    })
    expect(convertPathResults(creature(true))).toEqual(creature(false))
    expect(removedValues(creature(true))).toEqual(
      [
        'Language Limitation: proficiencies infernal',
        'Pack Tactics: senses scent',
        'Howl: modifiers fear'
      ].map((text) => ({ label: 'Hell Hound', kind: 'UNREAD_GRANTS', text }))
    )
    expect(removedValues(creature(false))).toEqual([])

    const vehicle = (feature: { [key: string]: JsonValue }): JsonValue => ({
      label: 'Warship',
      category: 'WATER',
      features: [{ label: 'Ram', ...feature }]
    })
    expect(convertPathResults(vehicle({ grants: { modifiers: grant('hull') } }))).toEqual(
      vehicle({})
    )
    expect(() =>
      convertPathResults(vehicle({ restrictions: asks('CHARACTER', 'CAN_ACT') }))
    ).toThrow(`"Warship": "Ram": Restrictions cannot be used on a Vehicle's feature or option.`)
  })

  it('leaves a Creature or Subclass context no mode, and refuses the one that meant nothing', () => {
    const size = (context: { [key: string]: JsonValue }) =>
      path('ON_HIT', {
        groups: [
          {
            contexts: [{ ...context, conditions: [{ predicateCode: 'CREATURE_SIZE', sizes: [] }] }]
          }
        ]
      })
    expect(convertPathResults(size({ subject: 'CREATURE', authoringModeKind: 'ALL' }))).toEqual(
      size({ subject: 'CREATURE' })
    )
    expect(convertPathResults(size({ subject: 'CREATURE' }))).toEqual(size({ subject: 'CREATURE' }))
    expect(() =>
      convertPathResults(size({ subject: 'CREATURE', authoringModeKind: 'SELECTED' }))
    ).toThrow('a Creature context cannot name which ones')

    const specialized = (context: { [key: string]: JsonValue }): JsonValue => ({
      label: 'Circle Spells',
      restrictions: {
        groups: [
          {
            contexts: [
              {
                subject: 'SUBCLASS',
                ...context,
                conditions: [{ predicateCode: 'SUBCLASS_SPECIALIZATION' }]
              }
            ]
          }
        ]
      }
    })
    expect(
      convertPathResults(specialized({ authoringModeKind: 'SELECTED', subclassIds: ['land'] }))
    ).toEqual(specialized({ subclassIds: ['land'] }))
    expect(() => convertPathResults(specialized({ authoringModeKind: 'ALL' }))).toThrow(
      '"Circle Spells": a Subclass context must name which ones'
    )
  })

  it('refuses the restrictions of a manifest’s behavior, by the record that holds it', () => {
    const wall = (restricted: boolean): JsonValue => ({
      label: 'Wall of Fire',
      components: [
        {
          behaviors: [
            {
              paths: [
                {
                  pathCode: 'ON_USE',
                  ...(restricted && { restrictions: asks('CHARACTER', 'CAN_ACT') })
                }
              ]
            }
          ]
        }
      ]
    })
    expect(convertPathResults(wall(false))).toEqual(wall(false))
    expect(() => convertPathResults(wall(true))).toThrow(
      `"Wall of Fire": Restrictions cannot be used on a manifest's behavior.`
    )
  })
})

describe('links that became GM rulings (RULES-10.T6)', () => {
  const srdSpell = (label: string) =>
    srdBaselineContent.subjects.spells.find((spell) => spell.label === label)!
  /** An SRD spell as it was stored before its one outcome became a ruling. */
  const stored = (
    label: string,
    outcome: { [key: string]: JsonValue },
    targeting?: { [key: string]: JsonValue }
  ) => {
    const spell = JSON.parse(JSON.stringify(srdSpell(label)))
    const [effect] = spell.effects
    const [block] = effect.paths[0].results
    block.outcomes = [{ id: block.outcomes[0].id, ...outcome }]
    delete effect.invocation.targeting
    if (targeting) effect.invocation.targeting = targeting
    return jsonValueSchema.parse(spell)
  }
  const link = {
    effectKind: 'TELEPATHIC_LINK',
    maximumCreatures: 8,
    excludesAbilityAtOrBelow: { ability: 'INTELLIGENCE', score: 2 },
    anyDistance: true,
    crossesPlanes: false,
    requiresSharedLanguage: false
  }
  const portal = {
    effectKind: 'PLANT_PORTAL',
    minimumPlantSize: 'LARGE',
    requiresInanimatePlant: true,
    samePlaneOnly: true,
    destinationMustBeSeenOrTouched: true,
    movementCost: { amount: 5, unit: 'FEET' }
  }
  const chosen = { selectionKind: 'CHOSEN_CREATURES', dispositionKind: 'WILLING', maxTargets: 8 }
  const effectOf = (value: JsonValue) => spellAuthoredDtoSchema.parse(value).effects![0]!

  it('moves the ability score a telepathic link left out to its action’s targeting', () => {
    const converted = convertPathResults(stored('Telepathic Bond', link, chosen))
    const effect = effectOf(converted)
    expect(effect.invocation.targeting).toEqual(
      srdSpell('Telepathic Bond').effects![0]!.invocation.targeting
    )
    expect(effect.paths![0]).toMatchObject({
      results: [
        {
          outcomes: [
            {
              effectKind: 'MANUAL_ADJUDICATION',
              label: 'Telepathic Link',
              instructions:
                "Each creature is psychically linked to all the others. Until this ends, they can communicate telepathically whether or not they have a common language. The communication is possible over any distance. It can't extend to other planes of existence."
            }
          ]
        }
      ]
    })
    expect(convertPathResults(converted)).toEqual(converted)
  })

  it('says what a plant portal stated', () => {
    const converted = convertPathResults(stored('Transport via Plants', portal))
    expect(effectOf(converted).paths![0]).toMatchObject({
      results: [
        {
          outcomes: [
            {
              effectKind: 'MANUAL_ADJUDICATION',
              label: 'Link Two Plants',
              instructions:
                'This creates a magical link between a plant of large size or larger within range and another plant on the same plane of existence, at any distance. The plant must be inanimate. You must have seen or touched the destination plant at least once before. Until this ends, any creature can step into the target plant and exit from the destination plant by using 5 feet of movement.'
            }
          ]
        }
      ]
    })
  })

  it('refuses, by name, a link that leaves out creatures its action never chooses', () => {
    expect(() =>
      convertPathResults(
        stored('Telepathic Bond', link, { selectionKind: 'AREA_CONTENTS', dispositionKind: 'ANY' })
      )
    ).toThrow('"Telepathic Bond": its telepathic link leaves out creatures by ability score')
  })

  it('keeps a bond a Character holds as a ruling', () => {
    expect(
      convertStoredPathResults({
        stateContributions: [
          {
            kind: 'ACTOR_LINK',
            linkOutcomeId: 'o',
            linkKind: 'TELEPATHIC',
            memberActorIds: ['a', 'b']
          }
        ]
      })
    ).toEqual({
      stateContributions: [
        {
          kind: 'GM_RULING',
          rulingOutcomeId: 'o',
          label: 'Telepathic Link',
          instructions: expect.stringContaining('communicate telepathically')
        }
      ]
    })
  })
})

describe('bonuses in the one row every amount takes (RULES-10.T2)', () => {
  const monk = srdBaselineContent.subjects.classes.find(({ label }) => label === 'Monk')!
  /** Every saving throw with a derived DC in `value`. */
  const derivedSaves = (value: JsonValue | undefined): { [key: string]: JsonValue }[] => {
    if (Array.isArray(value)) return value.flatMap(derivedSaves)
    if (!isRecord(value)) return []
    return [
      ...(value.dcMethod === 'DERIVED_DC' ? [value] : []),
      ...Object.values(value).flatMap(derivedSaves)
    ]
  }
  const savingThrow = (fields: { [key: string]: JsonValue }) => ({
    id: 'save',
    abilityDefinitionId: SRD_ABILITY_DEFINITION_IDS.CONSTITUTION,
    baseDc: 8,
    ...fields
  })

  it('restores the SRD Monk from its stored save DC rows', () => {
    const current = jsonValueSchema.parse(JSON.parse(JSON.stringify(monk)))
    const stored = jsonValueSchema.parse(JSON.parse(JSON.stringify(monk)))
    const saves = derivedSaves(stored)
    expect(saves.length).toBeGreaterThan(0)
    for (const save of saves)
      save.bonuses = (Array.isArray(save.bonuses) ? save.bonuses : []).map((row) => {
        if (!isRecord(row)) return row
        const { ability, order: _order, ...kept } = row
        return ability === undefined
          ? kept
          : {
              ...kept,
              bonusKind: 'ABILITY_MODIFIER',
              abilityDefinitionId: SRD_ABILITY_DEFINITION_IDS.WISDOM
            }
      })
    expect(convertPathResults(stored)).toEqual(current)
    expect(convertPathResults(current)).toEqual(current)
  })

  it('adds the static bonuses of a derived DC to its base', () => {
    expect(
      convertPathResults(
        savingThrow({
          dcMethod: 'DERIVED_DC',
          bonuses: [
            { id: 'a', bonusKind: 'STATIC_BONUS', amount: 2 },
            { id: 'b', bonusKind: 'PROFICIENCY_BONUS' }
          ]
        })
      )
    ).toEqual(
      savingThrow({
        dcMethod: 'DERIVED_DC',
        baseDc: 10,
        bonuses: [{ id: 'b', bonusKind: 'PROFICIENCY_BONUS', order: 1 }]
      })
    )
  })

  it('refuses on a Creature a bonus its amount never added', () => {
    const creature = (bonusKind: string) => ({
      label: 'Ogre Chief',
      abilityScores: { STRENGTH: 18 },
      features: [
        {
          id: 'f',
          label: 'War Cry',
          charges: { limitKind: 'FIXED_AMOUNT', bonuses: [{ id: 'b', bonusKind, order: 1 }] }
        }
      ]
    })
    expect(() => convertPathResults(creature('CLASS_LEVEL'))).toThrow(
      '"Ogre Chief": "War Cry": A Creature has no skill total or class level to add.'
    )
    expect(convertPathResults(creature('PROFICIENCY_BONUS'))).toEqual(creature('PROFICIENCY_BONUS'))
  })

  it('refuses by name what it cannot carry over', () => {
    const named = (fields: { [key: string]: JsonValue }) => ({
      label: 'Foul Breath',
      savingThrow: savingThrow(fields)
    })
    expect(() =>
      convertPathResults(
        named({ dcMethod: 'FIXED_DC', bonuses: [{ id: 'b', bonusKind: 'PROFICIENCY_BONUS' }] })
      )
    ).toThrow('"Foul Breath": its saving throw has a fixed DC')
    expect(() =>
      convertPathResults(
        named({
          dcMethod: 'DERIVED_DC',
          bonuses: [{ id: 'a', bonusKind: 'ABILITY_MODIFIER', abilityDefinitionId: 'luck' }]
        })
      )
    ).toThrow('"Foul Breath": a bonus of its save DC reads an ability no System names (luck)')
    expect(convertPathResults(named({ dcMethod: 'FIXED_DC', bonuses: [] }))).toEqual(
      named({ dcMethod: 'FIXED_DC' })
    )
  })

  it('names an ability bonus of a charge as every other row does', () => {
    const row = { id: 'a', ability: 'CHARISMA', min: 1, order: 1 }
    expect(
      convertPathResults({
        limitKind: 'ABILITY_MODIFIER',
        bonuses: [{ ...row, bonusKind: 'ABILITY_MODIFIER' }]
      })
    ).toEqual({
      limitKind: 'ABILITY_MODIFIER',
      bonuses: [{ ...row, bonusKind: 'ABILITY_BONUS' }]
    })
  })
})

describe('distances as an amount in a unit (RULES-10.T4)', () => {
  const FEET_KEY: Record<string, Record<string, string>> = {
    ATTACK_ON_OTHER: { targetWithin: 'targetWithinFeet' },
    ATTACK_RESOLVED_ON_SELF: { attackerWithin: 'attackerWithinFeet' },
    DAMAGED_BY_CREATURE: { damagerWithin: 'damagerWithinFeet' },
    SEPARATED: { beyond: 'beyondFeet' },
    ENEMY_NEAR_TARGET: { distance: 'feet' },
    MOVED_TOWARD_TARGET: { distance: 'minFeet' },
    TURN_MOVEMENT: { distance: 'maxFeet' }
  }
  const found = new Set<string>()
  /** `value` with each of these distances as the bare feet it was stored as. */
  const storedInFeet = (value: JsonValue): JsonValue => {
    if (Array.isArray(value)) return value.map(storedInFeet)
    if (!isRecord(value)) return value
    const code = [value.kind, value.event, value.predicateCode].find(
      (candidate) => typeof candidate === 'string' && candidate in FEET_KEY
    )
    const keys =
      typeof code === 'string'
        ? FEET_KEY[code]!
        : 'attackBonus' in value
          ? { reach: 'reachFeet' }
          : {}
    return Object.fromEntries(
      Object.entries(value).map(([key, child]) => {
        const former = Object.entries(keys).find(([measured]) => measured === key)?.[1]
        if (!former || !isRecord(child)) return [key, storedInFeet(child)]
        found.add(former)
        return [former, child.amount!]
      })
    )
  }

  it('restores every SRD record that stored feet', () => {
    const current = jsonValueSchema.parse(JSON.parse(JSON.stringify(srdBaselineContent.subjects)))
    expect(convertPathResults(storedInFeet(current))).toEqual(convertPathResults(current))
    expect([...found].sort()).toEqual(
      [
        'attackerWithinFeet',
        'beyondFeet',
        'damagerWithinFeet',
        'feet',
        'minFeet',
        'reachFeet',
        'targetWithinFeet'
      ].sort()
    )
  })

  it('keeps a movement limit of zero, and leaves a blank distance blank', () => {
    expect(convertPathResults({ predicateCode: 'TURN_MOVEMENT', maxFeet: 0 })).toEqual({
      predicateCode: 'TURN_MOVEMENT',
      distance: { amount: 0, unit: 'FEET' }
    })
    expect(convertPathResults({ event: 'SEPARATED', from: 'SOURCE', beyondFeet: null })).toEqual({
      event: 'SEPARATED',
      from: 'SOURCE'
    })
  })

  it('leaves the feet a compiled target policy holds', () => {
    const policy = { kind: 'SELF', reachFeet: 30 }
    expect(convertPathResults(policy)).toEqual(policy)
  })
})

describe('dice as text (RULES-10.T4)', () => {
  const found = new Set<string>()
  const numbersOf = (text: JsonValue | undefined) => {
    const [, count, die, sign, bonus] = /^(\d+)d(\d+)(?: ([+-]) (\d+))?$/.exec(String(text))!
    return {
      count: Number(count),
      die: Number(die),
      modifier: Number(`${sign ?? ''}${bonus ?? 0}`)
    }
  }
  const storedDice = ({ diceConfig, diceScaling, ...rest }: { [key: string]: JsonValue }) => {
    const { count, die } = numbersOf(diceConfig)
    return {
      ...rest,
      count,
      faces: die,
      ...(isRecord(diceScaling) && {
        facesScaling: {
          ...diceScaling,
          levels: (diceScaling.levels as { [key: string]: JsonValue }[]).map(
            ({ diceConfig: row, ...level }) => ({ ...level, faces: numbersOf(row).die })
          )
        }
      })
    }
  }
  /** `value` with each of these dice as the numbers it was stored as. */
  const storedAsNumbers = (value: JsonValue): JsonValue => {
    if (Array.isArray(value)) return value.map(storedAsNumbers)
    if (!isRecord(value)) return value
    return Object.fromEntries(
      Object.entries(value).map(([key, child]): [string, JsonValue] => {
        const place = (name: string, former: [string, JsonValue]) => {
          found.add(name)
          return former
        }
        if (key === 'hitDice') return place('hit dice', [key, numbersOf(child)])
        if (key === 'diceConfig' && 'chargeCost' in value)
          return place('roll', ['expression', numbersOf(child)])
        if (key === 'dieConfig' && 'hitPointsAt1stLevel' in value) return [key, child]
        if (isRecord(child) && 'diceConfig' in child) {
          if (key === 'die') return place('reaction die', [key, storedDice(child)])
          if (key === 'payload' && value.valueDomainCode === 'WEAPON_DAMAGE_DIE')
            return place('weapon die', [key, { amount: numbersOf(child.diceConfig).die }])
          if (key === 'payload' && 'modifierKind' in value)
            return place(child.incomingDamageKind === 'REDUCE' ? 'reduction' : 'modifier dice', [
              key,
              storedAsNumbers(storedDice(child))
            ])
        }
        return [key, storedAsNumbers(child)]
      })
    )
  }

  it('restores every SRD record that stored its dice as numbers', () => {
    const current = jsonValueSchema.parse(JSON.parse(JSON.stringify(srdBaselineContent.subjects)))
    expect(convertPathResults(storedAsNumbers(current))).toEqual(convertPathResults(current))
    expect([...found].sort()).toEqual(
      ['hit dice', 'modifier dice', 'reaction die', 'reduction', 'roll', 'weapon die'].sort()
    )
  })

  it('states a penalty, a lone die and what an unfinished draft holds', () => {
    expect(convertPathResults({ hitDice: { count: 1, die: 4, modifier: -1 } })).toEqual({
      hitDice: '1d4 - 1'
    })
    expect(convertPathResults({ hitpoint: { dieConfig: 'd8' } })).toEqual({
      hitpoint: { dieConfig: '1d8' }
    })
    expect(convertPathResults({ chargeCost: null, expression: {} })).toEqual({ chargeCost: null })
    expect(convertPathResults({ chargeCost: null, expression: { die: 20 } })).toEqual({
      chargeCost: null,
      diceConfig: 'd20'
    })
  })

  it("states the die of an action's published outcome", () => {
    expect(
      convertStoredPathResults({
        outcomes: [
          {
            kind: 'EFFECT',
            effectKind: 'SUBTRACT_FROM_TRIGGERING_ROLL',
            rolledDie: { count: 1, faces: 6, sign: 'SUBTRACT' }
          }
        ]
      })
    ).toEqual({
      outcomes: [
        {
          kind: 'EFFECT',
          effectKind: 'SUBTRACT_FROM_TRIGGERING_ROLL',
          rolledDie: { diceConfig: '1d6', sign: 'SUBTRACT' }
        }
      ]
    })
  })

  it('leaves the dice a roll recorded and the hit dice a Character spent', () => {
    const recorded: JsonValue = {
      addedDice: [{ label: 'Bless', count: 1, faces: 4, sign: 'ADD', rolledFaces: [3] }],
      reactionChildren: [
        {
          rolledDie: {
            label: 'Cutting Words',
            count: 1,
            faces: 6,
            sign: 'SUBTRACT',
            rolledFaces: [2]
          }
        }
      ],
      hitDice: [{ die: 8, total: 2, used: 1 }]
    }
    expect(convertStoredPathResults(recorded)).toEqual(recorded)
  })
})

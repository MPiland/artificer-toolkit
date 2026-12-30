import { describe, expect, it } from 'vitest'

import { jsonValueSchema, type JsonValue } from '@artificer-toolkit/schema/projections/identity'
import { spellAuthoredDtoSchema } from '@artificer-toolkit/schema/subjects/spell'
import {
  canonicalizeRuleDocument,
  checksumCanonicalRuleDocument
} from '@artificer-toolkit/shared/rules/checksum'
import { srdBaselineContent } from '@artificer-toolkit/source-data/srd/index.js'

import formerPathShapes from '../../tests/fixtures/formerPathShapes.json'
import { convertPathResults, convertStoredPathResults } from './pathResultsConversion'

// Four SRD spells as they were stored before ADR 0043, one per selection kind plus the repeat
// offers of Heat Metal: Prismatic Spray (ROLL_TABLE), Divine Word (HIT_POINT_TIERS), Bestow Curse
// (CHOICE). The source conversion rewrote the same records, so both must agree.
const former = jsonValueSchema.parse(formerPathShapes.spells) as { id: string; label: string }[]
const current = (id: string) =>
  jsonValueSchema.parse(
    JSON.parse(JSON.stringify(srdBaselineContent.subjects.spells.find((spell) => spell.id === id)))
  )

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
    const corpus = jsonValueSchema.parse(JSON.parse(JSON.stringify(srdBaselineContent.subjects)))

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

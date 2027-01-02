import { describe, expect, it } from 'vitest'

import { srdBaselineContent } from '@artificer-toolkit/source-data/srd/index.js'
import { srdSystemRecord } from '@artificer-toolkit/source-data/srd/vocabulary.js'
import { dnd5eCoreCodeAdapter } from '@artificer-toolkit/rules-runtime/systems/dnd5e/coreCodes'

import { normalizeIngressValues, normalizeNodeRuntimeValues } from './nodeRuntimeService.js'
import { createSrdNodeRuntimeReader } from '../tests/srdSourceReader.js'

/**
 * A node map's `format: 'DICE'` is the publish contract for dice text: ingress (publication, import
 * staging) refuses what the rules engine cannot roll, and an editor keeps it for the author to fix.
 * The publish schemas stay lenient so that every stored record still loads.
 */

const reader = createSrdNodeRuntimeReader(dnd5eCoreCodeAdapter.lists)
const mapIdByKind = {
  classes: 'class',
  creatures: 'creature',
  equipment: 'equipment',
  feats: 'feat',
  races: 'race',
  spells: 'spell'
} as const

type Path = (string | number)[]

const DICE_KEYS = new Set(['diceConfig', 'dieConfig', 'hitDice'])

/** What each place tells an author whose text it could not roll. */
const REFUSALS = [
  'Enter one kind of die, such as 2d8 or 1d4 + 1, with at most 31 dice.',
  'Enter one kind of die, such as 2d8 or 1d4 + 1, with at most 40 dice.',
  'Enter one kind of die, such as 2d6, with no bonus and at most 31 dice.',
  'Enter one kind of die, such as 2d6, no larger than a d12, with no bonus and at most 10 dice.',
  'Enter one die, such as 1d8.',
  'Enter one die, such as 1d8, no larger than a d12.'
]

/** Every authored dice string under `value`, keyed by its field path without row numbers. */
function dicePaths(value: unknown, path: Path = []): { path: Path; signature: string }[] {
  if (!value || typeof value !== 'object') return []
  const kinds = Object.entries(value)
    .filter(
      ([key, entry]) => /(Kind|^kind|^type|^category)$/.test(key) && typeof entry === 'string'
    )
    .map(([, entry]) => entry)
    .join(',')
  return Object.entries(value).flatMap(([key, entry]) => {
    const next = [...path, Array.isArray(value) ? Number(key) : key]
    if (DICE_KEYS.has(key) && typeof entry === 'string')
      return [
        {
          path: next,
          signature: `${next.map((part) => (typeof part === 'number' ? '[]' : part)).join('.')}{${kinds}}`
        }
      ]
    return dicePaths(entry, next).map((found) => ({
      ...found,
      signature: `${kinds}/${found.signature}`
    }))
  })
}

/** One SRD record for each distinct place a dice string is authored. */
function diceCases() {
  const cases = new Map<string, { mapId: string; record: object; path: Path }>()
  for (const [kind, mapId] of Object.entries(mapIdByKind)) {
    for (const record of srdBaselineContent.subjects[kind as keyof typeof mapIdByKind]) {
      for (const { path, signature } of dicePaths(record))
        cases.set(
          `${mapId} ${signature}`,
          cases.get(`${mapId} ${signature}`) ?? { mapId, record, path }
        )
    }
  }
  return [...cases]
}

function withText({ mapId, record, path }: ReturnType<typeof diceCases>[number][1], text: string) {
  const values = structuredClone(record) as Record<string, unknown>
  let owner = values as Record<string | number, unknown>
  for (const part of path.slice(0, -1)) owner = owner[part] as Record<string | number, unknown>
  owner[path.at(-1)!] = text
  return { mapId, systemId: srdSystemRecord.id, values }
}

function caseAt(holds: (path: Path) => boolean) {
  const found = diceCases().find(([, { path }]) => path.at(-1) === 'diceConfig' && holds(path))
  if (!found) throw new Error('No SRD record authors dice there.')
  return found
}

describe('dice text at ingress', () => {
  it('is refused everywhere an SRD record authors it', async () => {
    const cases = diceCases()
    expect(cases.length).toBeGreaterThan(0)
    const accepted: string[] = []
    const seen = new Set<string>()
    for (const [name, target] of cases) {
      const outcome = await normalizeIngressValues(reader, withText(target, 'abc')).then(
        () => 'accepted',
        (error: Error) => error.message
      )
      const refusal = REFUSALS.find((text) => outcome === `${text} (at ${target.path.join('.')})`)
      if (refusal) seen.add(refusal)
      else accepted.push(`${name}: ${outcome}`)
    }
    // No form has a field for the die a reaction subtracts; its schema is what refuses the text.
    expect(accepted.filter((name) => !name.includes('SUBTRACT_FROM_TRIGGERING_ROLL'))).toEqual([])
    expect(accepted).toHaveLength(2)
    expect([...seen].sort()).toEqual([...REFUSALS].sort())
  }, 300_000)

  it.each(['1', '32d6', '2d6+1d4'])(
    'refuses "%s" while an editor keeps it',
    async (text) => {
      const [, target] = caseAt((path) => path.at(-2) === 'damage' || path.at(-3) === 'outcomes')
      const request = withText(target, text)
      await expect(normalizeIngressValues(reader, request)).rejects.toThrow('Enter one kind of die')
      const edited = await normalizeNodeRuntimeValues(reader, request)
      expect(edited.refusedPaths).toEqual([])
      expect(JSON.stringify(edited.values)).toContain(`"diceConfig":"${text}"`)
    },
    60_000
  )

  it.each([
    ['a Creature', 'creature', 'hitDice', '40d20 + 400', '41d20'],
    ['a class', 'class', 'dieConfig', '1d10', '2d10']
  ])('holds the dice of %s to its own limit', async (_name, mapId, key, rolls, refused) => {
    const [, target] = diceCases().find(
      ([, entry]) => entry.mapId === mapId && entry.path.at(-1) === key
    )!
    await expect(normalizeIngressValues(reader, withText(target, rolls))).resolves.toBeDefined()
    await expect(normalizeIngressValues(reader, withText(target, refused))).rejects.toThrow('Enter')
  })

  it.each(['1d4 + 1', '11d4', '1d20'])(
    'refuses "%s" as the dice a modifier rolls',
    async (text) => {
      const [, target] = diceCases().find(
        ([name, { path }]) => path.at(-2) === 'payload' && name.includes('ADD_BONUS_DIE')
      )!
      await expect(normalizeIngressValues(reader, withText(target, text))).rejects.toThrow(
        'no larger than a d12, with no bonus'
      )
    }
  )
})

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
    if (key === 'diceConfig' && typeof entry === 'string')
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

describe('dice text at ingress', () => {
  it('is refused everywhere an SRD record authors it', async () => {
    const cases = diceCases()
    expect(cases.length).toBeGreaterThan(0)
    const accepted: string[] = []
    for (const [name, target] of cases) {
      const outcome = await normalizeIngressValues(reader, withText(target, 'abc')).then(
        () => 'accepted',
        (error: Error) => error.message
      )
      const refusal = `Enter one kind of die, such as 2d8 or 1d4 + 1, with at most 31 dice. (at ${target.path.join('.')})`
      if (outcome !== refusal) accepted.push(`${name}: ${outcome}`)
    }
    expect(accepted).toEqual([])
  }, 300_000)

  it.each(['1', '32d6', '2d6+1d4'])(
    'refuses "%s" while an editor keeps it',
    async (text) => {
      const [, target] = diceCases()[0]!
      const request = withText(target, text)
      await expect(normalizeIngressValues(reader, request)).rejects.toThrow('Enter one kind of die')
      const edited = await normalizeNodeRuntimeValues(reader, request)
      expect(edited.refusedPaths).toEqual([])
      expect(JSON.stringify(edited.values)).toContain(`"diceConfig":"${text}"`)
    },
    60_000
  )
})

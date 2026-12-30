import { describe, expect, it } from 'vitest'

import { dnd5eCoreCodeAdapter } from '@artificer-toolkit/rules-runtime/systems/dnd5e/coreCodes'
import type { RuntimePath } from '@artificer-toolkit/shared/utils'
import { srdBaselineContent } from '@artificer-toolkit/source-data/srd/index.js'
import { srdSystemRecord } from '@artificer-toolkit/source-data/srd/vocabulary.js'

import { normalizeNodeRuntimeValues } from './nodeRuntimeService.js'
import { createSrdNodeRuntimeReader } from '../tests/srdSourceReader.js'

// A path keeps the entries of every selection kind in `results`, each kind through its own entry
// map. An editor's change of kind sends the values before it, and the list then starts empty.
const srdReader = createSrdNodeRuntimeReader(dnd5eCoreCodeAdapter.lists)
const kinds = ['FIXED', 'CHOICE', 'ROLL_TABLE', 'HIT_POINT_TIERS'] as const
type Kind = (typeof kinds)[number]
type Values = Record<string, unknown>

/** The SRD spell path of the kind with the most entries, and where it sits in its spell. */
function spellWithPath(kind: Kind): { spell: Values; path: RuntimePath } {
  const [found] = srdBaselineContent.subjects.spells
    .flatMap((spell) =>
      (spell.effects ?? []).flatMap((effect, effectIndex) =>
        effect.paths.flatMap((path, pathIndex) =>
          path.selectionKind === kind
            ? [{ spell, entries: path.results.length, effectIndex, pathIndex }]
            : []
        )
      )
    )
    .sort((left, right) => right.entries - left.entries)
  if (!found) throw new Error(`The SRD has no spell with a ${kind} path.`)
  return {
    spell: structuredClone(found.spell) as Values,
    path: ['effects', found.effectIndex, 'paths', found.pathIndex]
  }
}

function at(values: unknown, path: RuntimePath): unknown {
  return path.reduce<unknown>(
    (value, segment) => (value as Record<string | number, unknown> | undefined)?.[segment],
    values
  )
}

/** A copy of `values` whose record at `path` has `change` applied. */
function withPath(values: Values, path: RuntimePath, change: (record: Values) => void): Values {
  const copy = structuredClone(values)
  change(at(copy, path) as Values)
  return copy
}

async function clearedUnder(path: RuntimePath, values: Values, previousValues?: Values) {
  const normalized = await normalizeNodeRuntimeValues(srdReader, {
    mapId: 'spell',
    systemId: srdSystemRecord.id,
    values,
    ...(previousValues ? { previousValues } : {})
  })
  return {
    cleared: normalized.clearedPaths.filter((cleared) =>
      path.every((segment, index) => cleared[index] === segment)
    ),
    results: at(normalized.values, [...path, 'results'])
  }
}

const switches = kinds.flatMap((from) =>
  kinds.filter((to) => to !== from).map((to) => [from, to] as const)
)

describe('a path whose selection kind an editor changes', () => {
  it.each(switches)('starts its results empty going from %s to %s', async (from, to) => {
    const { spell, path } = spellWithPath(from)
    const changed = withPath(spell, path, (record) => {
      record.selectionKind = to
    })

    const { cleared, results } = await clearedUnder(path, changed, spell)

    // A roll table's own die and lookup go with it.
    const tableFields = from === 'ROLL_TABLE' ? ['dieConfig', 'rollTableKind'] : []
    // Once, at the list: none of its entries is listed beside it.
    expect(cleared).toEqual([...tableFields, 'results'].map((field) => [...path, field]))
    expect(results).toBeUndefined()
  })

  it.each(kinds)('keeps a stored %s path that arrives with no earlier values', async (kind) => {
    const { spell, path } = spellWithPath(kind)

    const { cleared, results } = await clearedUnder(path, spell)

    expect(cleared).toEqual([])
    expect(results).toEqual(at(spell, [...path, 'results']))
  })

  it.each(kinds)('keeps a %s path when another field changes', async (kind) => {
    const { spell, path } = spellWithPath(kind)
    const changed = { ...spell, label: 'Renamed' }

    const { cleared, results } = await clearedUnder(path, changed, spell)

    expect(cleared).toEqual([])
    expect(results).toEqual(at(spell, [...path, 'results']))
  })

  it('clears nothing when the kind is set for the first time', async () => {
    const { spell, path } = spellWithPath('CHOICE')
    const before = withPath(spell, path, (record) => {
      delete record.selectionKind
    })

    expect((await clearedUnder(path, spell, before)).cleared).toEqual([])
  })

  it('reports nothing when the list has no entries to lose', async () => {
    const { spell, path } = spellWithPath('FIXED')
    const empty = withPath(spell, path, (record) => {
      record.results = []
    })
    const changed = withPath(empty, path, (record) => {
      record.selectionKind = 'CHOICE'
    })

    expect((await clearedUnder(path, changed, empty)).cleared).toEqual([])
  })

  it.each(kinds)('keeps the neighbours of a removed or moved %s entry', async (kind) => {
    const { spell, path } = spellWithPath(kind)
    const entries = at(spell, [...path, 'results']) as unknown[]
    const removed = withPath(spell, path, (record) => {
      record.results = entries.slice(1)
    })
    const moved = withPath(spell, path, (record) => {
      record.results = [...entries].reverse()
    })

    expect(await clearedUnder(path, removed, spell)).toEqual({
      cleared: [],
      results: entries.slice(1)
    })
    expect(await clearedUnder(path, moved, spell)).toEqual({
      cleared: [],
      results: [...entries].reverse()
    })
  })
})

import { dnd5eCoreCodeAdapter } from '@artificer-toolkit/rules-runtime/systems/dnd5e/coreCodes'
import { NODE_SUBJECT_OPTIONS, SAVE_TARGET_PREDICATE_CODES } from '@artificer-toolkit/shared/core'
import { srdSystemRecord } from '@artificer-toolkit/source-data/srd/vocabulary.js'
import { describe, expect, it } from 'vitest'

import { createSrdNodeRuntimeReader } from '../tests/srdSourceReader.js'
import { resolveNodeRuntime } from './nodeRuntimeService.js'

/**
 * RULES-7: a saving throw's result path may restrict only by the creature making the save, so the
 * path's restrictions offer nothing else there. The effect contract rejects any other restriction
 * on those paths from the same list of properties (`SAVE_TARGET_PREDICATE_CODES`).
 */

const reader = createSrdNodeRuntimeReader(dnd5eCoreCodeAdapter.lists)

type FacetMaps = { context: string; condition: string }
const PATH: FacetMaps = { context: 'pathFacetContext', condition: 'pathFacetCondition' }
const ANYWHERE: FacetMaps = { context: 'facetContext', condition: 'facetCondition' }

/** The values a select of a facet offers, as its record sits under a path of that code. */
async function offered(
  mapId: string,
  select: string,
  values: Record<string, unknown>,
  above: Record<string, unknown>[],
  pathCode: string
) {
  const resolved = await resolveNodeRuntime(reader, {
    mapId,
    systemId: srdSystemRecord.id,
    values,
    parentValues: above[0],
    ancestors: [...above, { groups: [] }, { pathCode }]
  })
  const node = resolved.steps
    .flatMap((step) => step.sections.flatMap((section) => section.nodes))
    .find((candidate) => candidate.path.join('.') === select)
  if (node?.kind !== 'INPUT' || !('options' in node)) throw new Error(`${select} is not a select.`)
  return node.options.map((option) => option.value)
}

const group = { contexts: [] }
const subjects = (maps: FacetMaps, pathCode: string) =>
  offered(maps.context, 'subject', {}, [group], pathCode)
const kinds = (maps: FacetMaps, subject: string, pathCode: string) =>
  offered(maps.condition, 'kind', {}, [{ subject, authoringModeKind: 'ALL' }, group], pathCode)
const properties = (maps: FacetMaps, subject: string, pathCode: string) =>
  offered(
    maps.condition,
    'predicateCode',
    { kind: 'PREDICATE' },
    [{ subject, authoringModeKind: 'ALL' }, group],
    pathCode
  )

describe("a path's restrictions", () => {
  it.each(['ON_SAVE_FAIL', 'ON_SAVE_SUCCESS'])(
    'offer only what a save knows of its target on an %s path',
    async (pathCode) => {
      expect(await subjects(PATH, pathCode)).toEqual(['CREATURE'])
      expect(await kinds(PATH, 'CREATURE', pathCode)).toEqual(['PREDICATE'])
      expect((await properties(PATH, 'CREATURE', pathCode)).toSorted()).toEqual(
        [...SAVE_TARGET_PREDICATE_CODES].toSorted()
      )
      // A subject stored before the path became a save result offers nothing to add to.
      expect(await properties(PATH, 'EQUIPMENT', pathCode)).toEqual([])
    }
  )

  it.each(['ON_HIT', 'ON_CRIT', 'ON_USE'])(
    'offer on an %s path what a facet offers anywhere',
    async (pathCode) => {
      expect(await subjects(PATH, pathCode)).toEqual(await subjects(ANYWHERE, pathCode))
      for (const { code } of NODE_SUBJECT_OPTIONS) {
        expect(await kinds(PATH, code, pathCode)).toEqual(await kinds(ANYWHERE, code, pathCode))
        expect(await properties(PATH, code, pathCode)).toEqual(
          await properties(ANYWHERE, code, pathCode)
        )
      }
    }
  )

  it('offer more on a hit than on a save result', async () => {
    expect((await subjects(PATH, 'ON_HIT')).length).toBeGreaterThan(1)
    expect((await properties(PATH, 'CREATURE', 'ON_HIT')).length).toBeGreaterThan(
      SAVE_TARGET_PREDICATE_CODES.length
    )
    expect(
      (
        await Promise.all(NODE_SUBJECT_OPTIONS.map(({ code }) => kinds(PATH, code, 'ON_HIT')))
      ).flat()
    ).toContain('EXISTS')
  })
})

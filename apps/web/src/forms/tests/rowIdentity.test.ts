import { describe, expect, it } from 'vitest'
import { getRuntimeNodeMap } from '@artificer-toolkit/authoring/nodeRuntime'
import { srdBaselineContent } from '@artificer-toolkit/source-data/srd/index.js'
import { resolveFixtureNodeRuntime } from '#test/nodeRuntimeResolver'
import { findRowIdentityFills, isMissingRowIdentity } from '../rendering/rowIdentity'

/** Every stored row and section of the record that would be treated as missing its id. */
function listMissing(mapId: string, value: unknown, at: string): string[] {
  return Object.values(getRuntimeNodeMap(mapId).nodes).flatMap((node) => {
    if (node.kind !== 'GROUP') return []
    const child = typeof node.nodes === 'function' ? node.nodes() : node.nodes
    const stored = node.path.reduce<unknown>(
      (current, key) => (current as Record<string, unknown> | undefined)?.[key],
      value
    )
    const rows = Array.isArray(stored) ? stored : stored ? [stored] : []
    return rows.flatMap((row) => [
      ...(isMissingRowIdentity({ mapId: child.mapId, steps: [], clearPaths: [], scopes: [] }, row)
        ? [`${at}.${node.path.join('.')}<${child.mapId}>`]
        : []),
      ...listMissing(child.mapId, row, `${at}.${node.path.join('.')}`)
    ])
  })
}

describe('row identity', () => {
  it('closes no row of the SRD records, which are published without one being added', () => {
    const subjects = {
      background: srdBaselineContent.subjects.backgrounds,
      class: srdBaselineContent.subjects.classes,
      creature: srdBaselineContent.subjects.creatures,
      equipment: srdBaselineContent.subjects.equipment,
      feat: srdBaselineContent.subjects.feats,
      race: srdBaselineContent.subjects.races,
      spell: srdBaselineContent.subjects.spells,
      vehicle: srdBaselineContent.subjects.vehicles
    }

    for (const [mapId, records] of Object.entries(subjects)) {
      expect(records.length, mapId).toBeGreaterThan(0)
      expect(records.flatMap((record) => listMissing(mapId, record, record.label))).toEqual([])
    }
  })

  it('fills a missing order from the position, and an id only where one may be made', async () => {
    const values = {
      systemId: srdBaselineContent.subjects.classes[0]!.systemId,
      features: [{ label: 'First', order: 7, id: 'kept' }, { label: 'Second' }]
    }
    const model = await resolveFixtureNodeRuntime({
      mapId: 'class',
      systemId: values.systemId,
      values
    })
    const rows = (makesIds: boolean) =>
      findRowIdentityFills(model, values, makesIds).filter((fill) =>
        fill.field.startsWith('features')
      )

    expect(rows(false)).toEqual([{ field: 'features[1].order', value: 2 }])
    expect(rows(true)).toEqual([
      { field: 'features[1].order', value: 2 },
      { field: 'features[1].id', value: expect.stringMatching(/^[0-9a-f-]{36}$/) }
    ])
  })
})

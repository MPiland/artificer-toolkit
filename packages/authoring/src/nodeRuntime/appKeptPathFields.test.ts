import { describe, expect, it } from 'vitest'

import { getRuntimeNodeMap, listRuntimeNodeMapIds } from './mapRegistry.js'

/** Outcome Group and Starts From have no choice for an author to make, so no client draws them. */
describe('path fields the app keeps', () => {
  it('marks them as maintained by the app in every node map that has them', () => {
    const marks = listRuntimeNodeMapIds().flatMap((mapId) =>
      Object.values(getRuntimeNodeMap(mapId).nodes).flatMap((node) =>
        node.kind === 'INPUT' && ['groupType', 'originKind'].includes(node.path.join('.'))
          ? [[`${mapId}.${node.path.join('.')}`, node.authoring?.exposure]]
          : []
      )
    )

    expect(marks.map(([name]) => name)).toEqual([
      'creatureEffectPath.groupType',
      'creatureEffectPath.originKind',
      'effectPath.groupType',
      'effectPath.originKind',
      'manifestBehaviorPath.groupType',
      'manifestBehaviorPath.originKind',
      'vehicleEffectPath.groupType',
      'vehicleEffectPath.originKind'
    ])
    expect(marks.filter(([, exposure]) => exposure !== 'system')).toEqual([])
  })
})

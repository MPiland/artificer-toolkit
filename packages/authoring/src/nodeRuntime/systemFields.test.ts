import { describe, expect, it } from 'vitest'

import { getRuntimeNodeMap, listRuntimeNodeMapIds } from './mapRegistry.js'

/** A record's own id and position are kept by the app, so no client draws a field for them. */
describe('fields the app maintains', () => {
  it('marks every id and order in every node map as maintained by the app', () => {
    const offered = listRuntimeNodeMapIds().flatMap((mapId) =>
      Object.values(getRuntimeNodeMap(mapId).nodes).flatMap((node) =>
        node.kind === 'INPUT' &&
        ['id', 'order'].includes(node.path.join('.')) &&
        node.authoring?.exposure !== 'system'
          ? [`${mapId}.${node.path.join('.')}`]
          : []
      )
    )
    // A class's spellcasting and its resource are single objects with no row to drag, so the author
    // still says where each is presented.
    expect(offered).toEqual(['classResource.order', 'classSpellcasting.order'])
  })
})

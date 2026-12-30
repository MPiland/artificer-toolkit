import { describe, expect, it } from 'vitest'

import { getRuntimeNodeMap, listRuntimeNodeMapIds } from '@artificer-toolkit/authoring/nodeRuntime'
import type { NodeRuntimeArrayGroupNodeDto } from '@artificer-toolkit/schema/api/nodeRuntime'
import { createDefaultAuthoringArrayItem } from '../rendering/authoringNodeDefaults'

/**
 * No box draws an id or an order, so a row the form creates must arrive with the ones its node
 * map holds, or activation would refuse something the author has no way to fill in.
 */
describe('rows the form creates', () => {
  it('carry the id and the position their node map keeps for them', () => {
    const lists = new Map<string, string>()
    for (const mapId of listRuntimeNodeMapIds()) {
      for (const node of Object.values(getRuntimeNodeMap(mapId).nodes)) {
        if (node.kind !== 'GROUP' || node.groupKind !== 'ARRAY') continue
        const child = typeof node.nodes === 'function' ? node.nodes() : node.nodes
        lists.set(child.mapId, `${mapId}.${node.path.join('.')}`)
      }
    }

    const unstamped = [...lists].flatMap(([childMapId, list]) => {
      const kept = Object.values(getRuntimeNodeMap(childMapId).nodes).flatMap((node) =>
        node.kind === 'INPUT' && ['id', 'order'].includes(node.path.join('.'))
          ? [node.path.join('.')]
          : []
      )
      // The third row of a list, so a position that is always 1 does not pass.
      const row = createDefaultAuthoringArrayItem(
        { childMapId } as NodeRuntimeArrayGroupNodeDto,
        2
      ) as Record<string, unknown>
      return kept
        .filter((key) => (key === 'order' ? row.order !== 3 : typeof row.id !== 'string'))
        .map((key) => `${list}[].${key}`)
    })
    expect(unstamped.sort()).toEqual([])
  })
})

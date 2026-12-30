import type { RuntimeNodeMap } from '@artificer-toolkit/shared/maps'
import {
  evaluateConditionIf,
  getValueAtPath,
  isRuntimeRecord,
  setValueAtPath,
  type NodeRuntimeScope
} from '@artificer-toolkit/shared/utils'
import { getRuntimeNodeMap } from './mapRegistry.js'

/** The values of one object, with each shown blank control holding what its node says blank means. */
export function readBlankMeanings(
  nodeMap: RuntimeNodeMap,
  scope: Omit<NodeRuntimeScope, 'systemId'>
): Record<string, unknown> {
  return Object.values(nodeMap.nodes).reduce<Record<string, unknown>>(
    (values, node) => {
      if (node.kind !== 'INPUT' || !('blankMeans' in node) || !node.blankMeans) return values
      const value = getValueAtPath(values, node.path)
      if (value !== undefined && value !== null && value !== '') return values
      return evaluateConditionIf(node.showIf, { ...scope, values })
        ? setValueAtPath(values, node.path, node.blankMeans)
        : values
    },
    isRuntimeRecord(scope.values) ? scope.values : {}
  )
}

function writeMap(
  nodeMap: RuntimeNodeMap,
  values: Record<string, unknown>,
  ancestors: readonly Record<string, unknown>[]
): Record<string, unknown> {
  const outer = { parentValues: ancestors[0], ancestors }
  return Object.values(nodeMap.nodes).reduce(
    (next, node) => {
      if (node.kind !== 'GROUP' || !evaluateConditionIf(node.showIf, { ...outer, values: next }))
        return next
      const held = getValueAtPath(next, node.path)
      if (held === undefined) return next
      const childMap = typeof node.nodes === 'function' ? node.nodes() : node.nodes
      const write = (child: unknown) =>
        isRuntimeRecord(child) ? writeMap(childMap, child, [next, ...ancestors]) : child
      return setValueAtPath(next, node.path, Array.isArray(held) ? held.map(write) : write(held))
    },
    readBlankMeanings(nodeMap, { ...outer, values })
  )
}

/**
 * Writes what each blank control means into a document on its way to publication, before the publish
 * schema reads it. Drafts are not changed.
 */
export function writeBlankMeanings(mapId: string, document: Record<string, unknown>) {
  return writeMap(getRuntimeNodeMap(mapId), document, [])
}

import type { RuntimeNodeEntry, RuntimeNodeMap } from './nodeDefinition.js'
import { AUTHORING_EXPOSURE } from './authoringSchema.js'

/** A table this narrow is read as rows of values, so it stays with what holds it. */
const TABLE_COLUMNS = 3

/**
 * Whether a list or group that declares no part is drawn apart from what holds it, by clients that
 * draw authored content as a tree: a list whose entries have fields of their own, or a group that
 * holds such a list. Picked values and narrow tables are not. Node maps never change once defined,
 * so each node is walked once.
 */
export function isDrawnApart(node: RuntimeNodeEntry): boolean {
  const known = drawnApart.get(node)
  if (known !== undefined) return known
  const answer = walksApart(node, new Set())
  drawnApart.set(node, answer)
  return answer
}

const drawnApart = new WeakMap<RuntimeNodeEntry, boolean>()

function walksApart(node: RuntimeNodeEntry, seen: ReadonlySet<string>): boolean {
  if (node.kind !== 'GROUP') return false
  const map = readChildMap(node)
  if (seen.has(map.mapId)) return false
  const inside = new Set([...seen, map.mapId])
  const fields = Object.values(map.nodes).filter(
    (field) => field.authoring?.exposure !== AUTHORING_EXPOSURE.SYSTEM
  )
  const holdsList = fields.some(
    (field) =>
      field.kind === 'GROUP' &&
      (walksApart(field, inside) ||
        (field.groupKind === 'ARRAY' && readChildMap(field).authoring?.part !== undefined))
  )
  if (node.groupKind === 'OBJECT' || fields.length === 1) return holdsList
  return !(node.presentation === 'table' && fields.length <= TABLE_COLUMNS)
}

const readChildMap = (node: Extract<RuntimeNodeEntry, { kind: 'GROUP' }>): RuntimeNodeMap =>
  typeof node.nodes === 'function' ? node.nodes() : node.nodes

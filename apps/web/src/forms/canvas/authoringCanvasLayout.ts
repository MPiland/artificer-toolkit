import type { CanvasNode } from './authoringCanvasGraph'

export const CANVAS_NODE_WIDTH = 336
/** Used while one of the node's grouped fields is open for editing. */
export const CANVAS_NODE_OPEN_WIDTH = 460
/** Stands in for a node that has not been measured yet. */
const ESTIMATED_HEIGHT = 160
const COLUMN_GAP = 88
const ROW_GAP = 28
/** A detail hangs under the node it describes, stepped in so it does not read as a next step. */
const DETAIL_INDENT = 24
const DETAIL_GAP = 20

export type CanvasSize = { width: number; height: number }
export type CanvasPosition = { x: number; y: number }

/**
 * Arranges the tree left to right, each parent centred on its children, with no overlaps. A node's
 * details are stacked under it in the same column.
 */
export function layoutAuthoringCanvas(
  nodes: readonly CanvasNode[],
  sizes: Readonly<Record<string, CanvasSize>>
): ReadonlyMap<string, CanvasPosition> {
  const childrenOf = (parent: CanvasNode) =>
    nodes.filter((node) => node.parentId === parent.id && !node.isDetail)
  const detailsOf = (parent: CanvasNode) =>
    nodes.filter((node) => node.parentId === parent.id && node.isDetail)
  const heightOf = (node: CanvasNode) => sizes[node.id]?.height ?? ESTIMATED_HEIGHT
  const stackHeight = (node: CanvasNode) =>
    detailsOf(node).reduce((total, detail) => total + DETAIL_GAP + heightOf(detail), heightOf(node))
  const columnWidths: number[] = []
  for (const node of nodes) {
    columnWidths[node.depth] = Math.max(
      columnWidths[node.depth] ?? 0,
      (sizes[node.id]?.width ?? CANVAS_NODE_WIDTH) + (node.isDetail ? DETAIL_INDENT : 0)
    )
  }
  const columnStart = (depth: number) =>
    columnWidths.slice(0, depth).reduce((x, width) => x + width + COLUMN_GAP, 0)

  const spans = new Map<string, number>()
  const childrenSpan = (node: CanvasNode) =>
    childrenOf(node).reduce(
      (total, child, index) => total + (index ? ROW_GAP : 0) + (spans.get(child.id) ?? 0),
      0
    )
  // Nodes arrive parents first, so the reverse order measures every child before its parent.
  for (const node of [...nodes].reverse()) {
    spans.set(node.id, Math.max(stackHeight(node), childrenSpan(node)))
  }

  const positions = new Map<string, CanvasPosition>()
  const place = (node: CanvasNode, top: number) => {
    const span = spans.get(node.id) ?? 0
    const x = columnStart(node.depth)
    let y = top + (span - stackHeight(node)) / 2
    positions.set(node.id, { x, y })
    let above = node
    for (const detail of detailsOf(node)) {
      y += heightOf(above) + DETAIL_GAP
      positions.set(detail.id, { x: x + DETAIL_INDENT, y })
      above = detail
    }
    let childTop = top + (span - childrenSpan(node)) / 2
    for (const child of childrenOf(node)) {
      place(child, childTop)
      childTop += (spans.get(child.id) ?? 0) + ROW_GAP
    }
  }
  if (nodes[0]) place(nodes[0], 0)

  return positions
}

import type { CanvasNode } from './authoringCanvasModel'

export const CANVAS_NODE_WIDTH = 336
/** Used while one of the node's grouped fields is open for editing. */
export const CANVAS_NODE_OPEN_WIDTH = 460
/** Stands in for a node that has not been measured yet. */
const ESTIMATED_HEIGHT = 160
const COLUMN_GAP = 88
const ROW_GAP = 28
export type CanvasSize = { width: number; height: number }
export type CanvasPosition = { x: number; y: number }

/**
 * Arranges the tree left to right, a column per depth, packing each column by the boxes' own
 * heights: a child starts level with its parent, or right under what is already in its column, so a
 * tall box only moves the boxes that share its column. Nodes arrive parents first and siblings in
 * the order of the rows they connect to, which each column keeps.
 */
export function layoutAuthoringCanvas(
  nodes: readonly CanvasNode[],
  sizes: Readonly<Record<string, CanvasSize>>
): ReadonlyMap<string, CanvasPosition> {
  const columnWidths: number[] = []
  for (const node of nodes) {
    columnWidths[node.depth] = Math.max(
      columnWidths[node.depth] ?? 0,
      sizes[node.id]?.width ?? CANVAS_NODE_WIDTH
    )
  }
  const columnStart = (depth: number) =>
    columnWidths.slice(0, depth).reduce((x, width) => x + width + COLUMN_GAP, 0)

  const positions = new Map<string, CanvasPosition>()
  const columnEnds: number[] = []
  for (const node of nodes) {
    const parentTop = (node.parentId && positions.get(node.parentId)?.y) || 0
    const y = Math.max(parentTop, columnEnds[node.depth] ?? 0)
    positions.set(node.id, { x: columnStart(node.depth), y })
    columnEnds[node.depth] = y + (sizes[node.id]?.height ?? ESTIMATED_HEIGHT) + ROW_GAP
  }

  return positions
}

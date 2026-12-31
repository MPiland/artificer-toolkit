import { getOpenKey, type CanvasNode, type CanvasRow } from './authoringCanvasModel'

export type CanvasOutlineItem = {
  depth: number
  /** The box drawn here. Without one the item is a row whose boxes are hidden, or are several. */
  node?: CanvasNode
  /** The row that leads here, on the box that holds it. */
  lead?: { nodeId: string; row: CanvasRow }
}

/** Whether the outline names the entries of a list under it: once asked to, or while one is open. */
export const listsCanvasEntries = (list: CanvasNode, expanded: ReadonlySet<string>) =>
  expanded.has(getOpenKey(list.id)) || list.rows.some((row) => row.toggle?.open)

/**
 * The boxes as one indented list, each followed by what its rows lead to, in the order of the rows.
 * A row that shows and hides boxes is one line whether open or closed: the box it leads to, or its
 * own name over several boxes or over none that are shown.
 */
export function listCanvasOutline(graph: readonly CanvasNode[], expanded: ReadonlySet<string>) {
  const outline: CanvasOutlineItem[] = []
  const add = (node: CanvasNode, depth: number, lead?: CanvasOutlineItem['lead']) => {
    outline.push({ depth, node, lead })
    const under = graph.filter((child) => child.parentId === node.id)
    // A list that is always shown whole names its entries only when asked to.
    const isShut = node.isList && !lead?.row.toggle && !listsCanvasEntries(node, expanded)
    for (const row of isShut ? [] : node.rows) {
      const led = under.filter((child) => child.parentRow === row.id)
      const below = { nodeId: node.id, row }
      const [only, ...rest] = led
      if (!row.toggle || (only && !rest.length)) {
        for (const child of led) add(child, depth + 1, below)
        continue
      }
      outline.push({ depth: depth + 1, lead: below })
      for (const child of led) add(child, depth + 2)
    }
    for (const child of under)
      if (!node.rows.some((row) => row.id === child.parentRow)) add(child, depth + 1)
  }
  for (const node of graph) if (node.parentId === undefined) add(node, 0)
  return outline
}

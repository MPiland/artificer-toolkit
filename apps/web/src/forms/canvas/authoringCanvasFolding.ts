import { getOpenKey, type CanvasNode, type CanvasRow } from './authoringCanvasModel'

/**
 * The last pass over a tree that was read whole: a row that leads to boxes becomes the caret that
 * shows or hides them, the rows that only add a box go below the ones that lead to one, and what a
 * shut row leads to is left out with everything under it.
 */
export function foldAuthoringCanvas(
  nodes: readonly CanvasNode[],
  expanded: ReadonlySet<string>,
  isOpen: (id: string, isOnly: boolean) => boolean
): CanvasNode[] {
  const ledBy = new Map<string, CanvasNode[]>()
  for (const node of nodes) {
    if (node.parentId === undefined) continue
    const key = `${node.parentId}>${node.parentRow}`
    ledBy.set(key, [...(ledBy.get(key) ?? []), node])
  }
  // A row hides the boxes it leads to, except a list that is only ever shown whole.
  const shut = new Set<string>()
  const folded = nodes.map((node) => {
    const rows = node.rows.map((row) => {
      if (row.toggle) return row
      const fieldName = `${node.id}>${row.id}`
      const led = ledBy.get(fieldName) ?? []
      if (!led.length || led.every((next) => next.isList)) return row
      const holds = led.map((next) => next.id)
      const open =
        isOpen(fieldName, led.length === 1) || holds.some((held) => expanded.has(getOpenKey(held)))
      if (!open) shut.add(fieldName)
      return { ...row, connected: open, toggle: { fieldName, open, holds } }
    })
    // What only adds a box comes after the rows that already lead to one; results keep their order.
    // A + that is its list's own last row stays under that list.
    const adds = (row: CanvasRow) =>
      !row.toggle && !row.connected && !row.result && !row.plain && Boolean(row.slot ?? row.choice)
    return { ...node, rows: [...rows.filter((row) => !adds(row)), ...rows.filter(adds)] }
  })
  const hidden = new Set<string>()
  return folded.filter((node) => {
    if (node.parentId === undefined) return true
    const isHidden = hidden.has(node.parentId) || shut.has(`${node.parentId}>${node.parentRow}`)
    if (isHidden) hidden.add(node.id)
    return !isHidden
  })
}

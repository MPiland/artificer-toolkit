import type { CanvasNode } from './authoringCanvasModel'

/**
 * The boxes whose line in belongs to the selected box: each box on the way back to the root, and
 * everything that grows out of the selection. The root is every box's ancestor, so it has none;
 * lighting every line would say nothing.
 */
export function listSelectionLines(
  nodes: readonly Pick<CanvasNode, 'id' | 'parentId'>[],
  selectedId: string | undefined
): ReadonlySet<string> {
  const lines = new Set<string>()
  const byId = new Map(nodes.map((node) => [node.id, node]))
  const selected = selectedId === undefined ? undefined : byId.get(selectedId)
  if (selected?.parentId === undefined) return lines

  for (
    let node: typeof selected | undefined = selected;
    node?.parentId !== undefined;
    node = byId.get(node.parentId)
  )
    lines.add(node.id)
  const pending = [selected.id]
  for (let id = pending.pop(); id !== undefined; id = pending.pop())
    for (const node of nodes)
      if (node.parentId === id) {
        lines.add(node.id)
        pending.push(node.id)
      }
  return lines
}

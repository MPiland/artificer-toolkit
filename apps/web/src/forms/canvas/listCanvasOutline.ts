import type { CanvasNode } from './authoringCanvasModel'

/** The boxes as one indented list: each box, then the boxes its rows lead to, in their order. */
export function listCanvasOutline(graph: readonly CanvasNode[]) {
  const outline: { node: CanvasNode; depth: number }[] = []
  const add = (node: CanvasNode, depth: number) => {
    outline.push({ node, depth })
    for (const child of graph) if (child.parentId === node.id) add(child, depth + 1)
  }
  for (const node of graph) if (node.parentId === undefined) add(node, 0)
  return outline
}

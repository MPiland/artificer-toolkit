import { CANVAS_ROOT_ID } from './authoringCanvasGraph'
import type { CanvasNode } from './authoringCanvasModel'

/**
 * The boxes from the record's own down to the one a phone shows. When the chosen box is not in the
 * tree, because it was removed or an undo took it away, the screen stays on the way it came: at the
 * deepest box of that way still there.
 */
export function listCanvasScreenPath(
  nodes: ReadonlyMap<string, CanvasNode>,
  chosenId: string | undefined,
  way: Iterable<string>
): CanvasNode[] {
  const pathTo = (id: string) => {
    const path: CanvasNode[] = []
    for (let next: string | undefined = id; next !== undefined;) {
      const node = nodes.get(next)
      if (!node) return []
      path.unshift(node)
      next = node.parentId
    }
    return path
  }
  if (chosenId !== undefined && nodes.has(chosenId)) return pathTo(chosenId)
  return [...way, CANVAS_ROOT_ID]
    .map(pathTo)
    .reduce<CanvasNode[]>((deepest, path) => (path.length > deepest.length ? path : deepest), [])
}

import type {
  NodeRuntimePathDto,
  NodeRuntimeResolveResponseDto
} from '@artificer-toolkit/schema/api/nodeRuntime'
import { getCollectionPresentation } from './collectionPresentation'

/**
 * Names the field an issue path points at, in the words the form uses: each node-map label on the
 * way, numbered where it names a list row. A part no node owns is read from the path's own keys,
 * so an author never sees a raw path or an id.
 */
export function describeIssuePath(
  model: NodeRuntimeResolveResponseDto | undefined,
  path: NodeRuntimePathDto
) {
  const labels = new Map(
    [{ path: [], steps: model?.steps ?? [] }, ...(model?.scopes ?? [])].flatMap((scope) =>
      scope.steps
        .flatMap((step) => step.sections)
        .flatMap((section) => section.nodes)
        .map(
          (node) =>
            [
              JSON.stringify([...scope.path, ...node.path]),
              {
                label: node.label,
                // A list names its rows by what it calls one, as the form does.
                row:
                  node.kind === 'GROUP' && node.groupKind === 'ARRAY'
                    ? getCollectionPresentation(node).itemLabel
                    : singular(node.label)
              }
            ] as const
        )
    )
  )
  const parts: string[] = []
  let ownedLength = 0
  for (let length = 1; length <= path.length; length += 1) {
    const named = labels.get(JSON.stringify(path.slice(0, length)))
    if (!named) continue
    const row = path[length]
    parts.push(
      typeof row === 'number'
        ? `${named.row.charAt(0).toUpperCase()}${named.row.slice(1)} ${row + 1}`
        : named.label
    )
    ownedLength = typeof row === 'number' ? length + 1 : length
  }

  for (let index = ownedLength; index < path.length; index += 1) {
    const segment = path[index]
    if (typeof segment !== 'string' || /\d/.test(segment)) continue
    const row = path[index + 1]
    const words = toWords(segment)
    parts.push(typeof row === 'number' ? `${singular(words)} ${row + 1}` : words)
  }

  return parts.join(', ')
}

/** `parentClassId` reads "Parent class", `CHARISMA` reads "Charisma". */
function toWords(key: string) {
  const words = key
    .replace(/Ids?$/, '')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .toLowerCase()
  return words.charAt(0).toUpperCase() + words.slice(1)
}

function singular(label: string) {
  if (label.endsWith('ies')) return `${label.slice(0, -3)}y`
  if (/(ss|x|ch|sh)es$/.test(label)) return label.slice(0, -2)
  return label.replace(/s$/, '')
}

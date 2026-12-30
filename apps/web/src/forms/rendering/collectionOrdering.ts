import type {
  NodeRuntimeNodeDto,
  NodeRuntimeResolveResponseDto
} from '@artificer-toolkit/schema/api/nodeRuntime'
import type { NodeRuntimeCollectionOrderingDto } from '@artificer-toolkit/schema/api/nodeRuntime'
import { getAuthoringFieldValue } from '../utils/pathUtils'
import { isRecord } from '../utils/valueGuards'

export function getCollectionItemIdentity(
  value: unknown,
  index: number,
  ordering: NodeRuntimeCollectionOrderingDto
): string {
  if (ordering.mode === 'derived') return readIdentity(value, 'id') ?? String(index)

  const identityKey = ordering.identityPath[0]
  const identity = readIdentity(value, identityKey)
  if (identity === undefined) {
    throw new Error(
      `Manual collection row ${index + 1} is missing stable identity field "${identityKey}".`
    )
  }
  return identity
}

export function moveAndRenumberCollectionRows(
  rows: readonly unknown[],
  fromIndex: number,
  toIndex: number,
  orderPath: readonly [string] | undefined
): unknown[] {
  if (fromIndex === toIndex) return [...rows]

  const nextRows = [...rows]
  const [moved] = nextRows.splice(fromIndex, 1)
  if (moved === undefined) return [...rows]
  nextRows.splice(toIndex, 0, moved)
  return renumberCollectionRows(nextRows, orderPath)
}

export function renumberCollectionRows(
  rows: readonly unknown[],
  orderPath: readonly [string] | undefined
): unknown[] {
  if (!orderPath) return [...rows]
  const orderKey = orderPath[0]

  return rows.map((row, index) =>
    isRecord(row)
      ? {
          ...row,
          [orderKey]: index + 1
        }
      : row
  )
}

/**
 * Where a list's rows keep their position: the path its ordering declares, or else an `order` the
 * app maintains. An `order` the author types is theirs, and is never restated.
 */
export function getRowOrderPath(
  model: NodeRuntimeResolveResponseDto | undefined,
  node: Extract<NodeRuntimeNodeDto, { kind: 'GROUP'; groupKind: 'ARRAY' }>
): readonly [string] | undefined {
  const { ordering } = node.authoring.collection
  if (ordering.mode === 'manual') return ordering.orderPath
  const keepsOrder = model?.scopes
    ?.find((scope) => scope.mapId === node.childMapId)
    ?.steps.flatMap((step) => step.sections.flatMap((section) => section.nodes))
    .some(
      (field) =>
        field.kind === 'INPUT' &&
        field.path.at(-1) === 'order' &&
        field.authoring.exposure === 'system'
    )
  return keepsOrder ? ['order'] : undefined
}

/** A row's order is its position, so it is restated after rows are added or removed. */
export function restateRowOrder(
  form: { state: { values: unknown }; setFieldValue(field: string, value: unknown): void },
  fieldName: string,
  orderPath: readonly [string] | undefined
) {
  if (!orderPath) return
  const [key] = orderPath
  const rows = getAuthoringFieldValue(form.state.values as Record<string, unknown>, fieldName)
  if (!Array.isArray(rows)) return
  const isPositioned = rows.every(
    (row, index) => !isRecord(row) || typeof row[key] !== 'number' || row[key] === index + 1
  )
  if (!isPositioned) form.setFieldValue(fieldName, renumberCollectionRows(rows, orderPath))
}

function readIdentity(value: unknown, key: string): string | undefined {
  if (!isRecord(value)) return undefined
  const identity = value[key]
  return typeof identity === 'string' || typeof identity === 'number' ? String(identity) : undefined
}

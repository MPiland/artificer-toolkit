import type {
  NodeRuntimeCollectionOrderingDto,
  NodeRuntimeResolveResponseDto
} from '@artificer-toolkit/schema/api/nodeRuntime'
import { getAuthoringFieldValue, toAuthoringFieldName } from '../utils/pathUtils'
import { isRecord } from '../utils/valueGuards'
import { createDefaultAuthoringObjectItem } from './authoringNodeDefaults'
import { getCollectionItemIdentity } from './collectionOrdering'

/** Said in place of the fields of a published record's row that lost its id. */
export const MISSING_ROW_IDENTITY_NOTICE =
  "This row is missing information the app needs, so it can't be edited. Remove it and add it again."

/**
 * Whether a resolved row is missing the id a new one of its kind is given. The creation helpers
 * are the source of truth: many node maps keep an id they declare no node for.
 */
export function isMissingRowIdentity(
  scope: NodeRuntimeResolveResponseDto | undefined,
  row: unknown
): boolean {
  if (!scope || !isRecord(row) || row.id) return false
  return Boolean(createDefaultAuthoringObjectItem({ childMapId: scope.mapId }).id)
}

/** A row without an id is listed by its position, so its list still draws and can drop it. */
export function getListedRowIdentity(
  row: unknown,
  index: number,
  ordering: NodeRuntimeCollectionOrderingDto
): string {
  return isRecord(row) && !row.id
    ? `missing-row-${index}`
    : getCollectionItemIdentity(row, index, ordering)
}

/**
 * The ids and positions the resolved rows of a loaded draft are missing. An id is made only for a
 * record that was never published: nothing can refer to its rows yet. A published record's rows
 * are referred to by id, so a new one would silently break those references.
 */
export function findRowIdentityFills(
  model: NodeRuntimeResolveResponseDto | undefined,
  values: unknown,
  makesIds: boolean
): { field: string; value: string | number }[] {
  if (!model?.scopes || !isRecord(values)) return []

  return model.scopes.flatMap((scope) => {
    const prefix = toAuthoringFieldName(undefined, scope.path)
    const row = getAuthoringFieldValue(values, prefix)
    const position = scope.path.at(-1)
    if (!isRecord(row)) return []
    const lacksOrder = typeof position === 'number' && row.order === undefined
    const lacksId = makesIds && !row.id
    if (!lacksOrder && !lacksId) return []

    const created = createDefaultAuthoringObjectItem({ childMapId: scope.mapId })
    const fills: { field: string; value: string | number }[] = []
    if (lacksOrder && created.order !== undefined) {
      fills.push({ field: `${prefix}.order`, value: position + 1 })
    }
    if (lacksId && typeof created.id === 'string') {
      fills.push({ field: `${prefix}.id`, value: created.id })
    }
    return fills
  })
}

/** Writes the missing values without touching the fields' touched or dirty state. */
export function applyRowIdentityFills(
  form: {
    setFieldValue(field: string, value: unknown, options: { dontUpdateMeta: boolean }): void
  },
  fills: readonly { field: string; value: string | number }[]
) {
  for (const { field, value } of fills) {
    form.setFieldValue(field, value, { dontUpdateMeta: true })
  }
}

import type { AuthoredValidationIssueDto } from '@artificer-toolkit/schema/api/content'
import { getAuthoringFieldValue, toAuthoringFieldName } from '../utils/pathUtils'
import { toRowIdKey, toRowPositionKey } from '../utils/rowStableKeys'

/** What publication refused, held by the ids of the rows it is in, with the value it was told of. */
export type HeldRefusal = { key: string; refused: string | undefined }

const valueAt = (values: Record<string, unknown>, fieldName: string) =>
  JSON.stringify(getAuthoringFieldValue(values, fieldName))

/** Holds a refusal against the values it was given for, which name its rows by their place. */
export function holdRefusal(
  issue: AuthoredValidationIssueDto,
  values: Record<string, unknown>
): HeldRefusal {
  const fieldName = toAuthoringFieldName(undefined, issue.path)
  return { key: toRowIdKey(fieldName, values), refused: valueAt(values, fieldName) }
}

/**
 * Where what was refused now is, wherever its rows were moved to. Nothing once a row it is in is
 * gone or the value was changed, by the author or by a step back: the refusal no longer speaks of it.
 */
export function placeRefusal(
  { key, refused }: HeldRefusal,
  values: Record<string, unknown>
): string | undefined {
  const fieldName = toRowPositionKey(key, values)
  return fieldName !== undefined && valueAt(values, fieldName) === refused ? fieldName : undefined
}

import { getAuthoringFieldValue, setAuthoringFieldValue } from '../utils/pathUtils'
import { toRowPositionKey } from '../utils/rowStableKeys'
import { isSameOrInside } from './authoringCanvasModel'

/**
 * Takes out of `values` the blanks still as they were written to show an empty setting's fields,
 * and names the settings they were under. `blanks` holds each blank by its setting's row id key.
 * A setting opened inside another is looked at first, so the outer one is seen as it was given.
 * `within` keeps to one setting and what was opened inside it.
 */
export function clearUntouchedBlanks(
  values: Record<string, unknown>,
  blanks: ReadonlyMap<string, string>,
  within?: string
): { values: Record<string, unknown>; cleared: string[] } {
  const settings = [...blanks]
    .flatMap(([key, blank]) => {
      const fieldName = toRowPositionKey(key, values)
      return fieldName && (within === undefined || isSameOrInside(fieldName, within))
        ? [{ fieldName, blank }]
        : []
    })
    .sort((first, second) => second.fieldName.length - first.fieldName.length)
  const cleared: string[] = []
  let kept = values
  for (const { fieldName, blank } of settings) {
    if (JSON.stringify(getAuthoringFieldValue(kept, fieldName)) !== blank) continue
    kept = setAuthoringFieldValue(kept, fieldName, undefined)
    cleared.push(fieldName)
  }
  return { values: kept, cleared }
}

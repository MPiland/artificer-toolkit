import { useEffect, useMemo, useState } from 'react'
import type { AuthoredValidationIssueDto } from '@artificer-toolkit/schema/api/content'
import { useAuthoringActions, useAuthoringSession } from '../layout/AuthoringFormContext'
import { toAuthoringFieldName } from '../utils/pathUtils'
import { holdRefusal, placeRefusal, type HeldRefusal } from './canvasRefusals'

/**
 * What publication refused, each where its entry now is. A refusal names rows by the place they had
 * when it was given, so it is held by their ids; one whose entry is gone or whose value was changed,
 * by any write and not only by typing in its field, is left out and cleared from the session.
 */
export function useCanvasRefusals(
  readValues: () => Record<string, unknown>,
  values: Record<string, unknown>
) {
  const { validationIssues } = useAuthoringSession()
  const { clearValidationIssues } = useAuthoringActions()
  const [held] = useState(() => new WeakMap<AuthoredValidationIssueDto, HeldRefusal>())
  const placed = validationIssues.map((issue) => {
    // A refusal is first seen over the values it was given for.
    const entry = held.get(issue) ?? holdRefusal(issue, readValues())
    held.set(issue, entry)
    return { issue, fieldName: placeRefusal(entry, values) }
  })
  const gone = placed.flatMap(({ issue, fieldName }) => (fieldName === undefined ? [issue] : []))
  useEffect(() => {
    for (const issue of gone) clearValidationIssues(toAuthoringFieldName(undefined, issue.path))
  })
  // The same list until a refusal or a value changes, for what is drawn from it.
  return useMemo(
    () =>
      placed.flatMap(({ issue, fieldName }) =>
        fieldName === undefined ? [] : [{ fieldName, message: issue.message }]
      ),
    // `placed` is read from these two alone.
    [validationIssues, values]
  )
}

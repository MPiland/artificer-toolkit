import { CircleCheck } from 'lucide-react'
import { useAuthoringSession } from '../AuthoringFormContext'
import { useAuthoringFormStatus } from '../useAuthoringFormStatus'
import * as styles from './Header.css'

/** Whether the record's changes are saved. An autosaving form reports its save; others, unsaved edits. */
export function SaveState() {
  const { authoredSession, draftSaveStatus } = useAuthoringSession()
  const { hasChanges } = useAuthoringFormStatus()
  const isNeverSaved = authoredSession?.mode === 'create' && draftSaveStatus !== 'saved'
  const label =
    draftSaveStatus === 'saving'
      ? 'Saving…'
      : draftSaveStatus === 'retrying'
        ? 'Couldn’t save, retrying'
        : draftSaveStatus === 'replaced'
          ? 'Opened elsewhere'
          : hasChanges
            ? 'Unsaved changes'
            : draftSaveStatus === 'saved'
              ? 'Saved'
              : isNeverSaved
                ? 'Not saved yet'
                : 'All changes saved'
  const isUnsaved =
    draftSaveStatus === 'retrying' ||
    draftSaveStatus === 'replaced' ||
    (draftSaveStatus !== 'saving' && hasChanges)
  const isSaved = draftSaveStatus !== 'saving' && !isUnsaved && !isNeverSaved

  return (
    <span
      aria-label={label}
      className={styles.saveState}
      data-dirty={isUnsaved ? 'true' : 'false'}
      data-saving={draftSaveStatus === 'saving' ? 'true' : undefined}
      aria-live='polite'
    >
      {isSaved ? <CircleCheck size={15} aria-hidden='true' /> : null}
      {label}
    </span>
  )
}

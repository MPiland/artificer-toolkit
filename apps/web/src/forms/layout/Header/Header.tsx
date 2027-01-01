import { Text } from '@mantine/core'
import { CircleCheck } from 'lucide-react'
import type { ReactNode } from 'react'
import * as styles from './Header.css'
import {
  ActivateAction,
  OverflowActionMenu,
  PreviewToggleAction,
  SaveDraftAction,
  ResetActionMenu,
  StepsNavigationAction
} from '../Actions/Actions'
import { useAuthoringSession } from '../AuthoringFormContext'
import { useAuthoringFormStatus } from '../useAuthoringFormStatus'
import { getAuthoringStatus } from '../AuthoringLayout.utils'

export function Header({
  showActivate = true,
  showStepReset = true,
  showStepsNavigation = true,
  title: titleOverride
}: {
  showActivate?: boolean
  showStepReset?: boolean
  showStepsNavigation?: boolean
  title?: ReactNode
}) {
  const {
    authoredSession,
    draftSaveStatus,
    hasActiveDraft,
    isDraft,
    mode,
    subjectKindLabel,
    subjectLabel
  } = useAuthoringSession()
  const { hasChanges } = useAuthoringFormStatus()
  const status = getAuthoringStatus(mode, isDraft || hasActiveDraft)

  const title = titleOverride ?? subjectLabel ?? subjectKindLabel
  const provenanceLabel =
    authoredSession?.provenanceKind === 'MASTER'
      ? 'SRD'
      : authoredSession?.provenanceKind === 'OWNED'
        ? 'Homebrew'
        : undefined
  const isNeverSaved = authoredSession?.mode === 'create' && draftSaveStatus !== 'saved'
  // An autosaving form reports its save; others report unsaved edits.
  const saveStateLabel =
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
    <header className={styles.header}>
      <div className={styles.contextBar}>
        <span>
          {`${subjectKindLabel} · ${status.label}${provenanceLabel ? ` · ${provenanceLabel}` : ''}`}
        </span>
      </div>
      <div className={styles.headerMain}>
        <div className={styles.titleRow}>
          <span className={styles.statusBadge}>{status.label}</span>
          <div className={styles.titleStack}>
            <Text component='h1' className={styles.title}>
              {title}
            </Text>
          </div>
          {provenanceLabel ? (
            <span className={styles.provenanceBadge}>{provenanceLabel}</span>
          ) : null}
          <div className={styles.viewActions}>
            {showStepsNavigation ? <StepsNavigationAction /> : null}
            <PreviewToggleAction />
          </div>
        </div>
        <div className={styles.formActions}>
          <span
            aria-label={saveStateLabel}
            className={styles.saveState}
            data-dirty={isUnsaved ? 'true' : 'false'}
            data-saving={draftSaveStatus === 'saving' ? 'true' : undefined}
            aria-live='polite'
          >
            {isSaved ? <CircleCheck size={15} aria-hidden='true' /> : null}
            {saveStateLabel}
          </span>
          <div className={styles.utilityActions}>
            <ResetActionMenu showStepReset={showStepReset} />
            <OverflowActionMenu />
          </div>
          <div className={styles.lifecycleActions}>
            <SaveDraftAction />
            {showActivate ? <ActivateAction /> : null}
          </div>
        </div>
      </div>
    </header>
  )
}

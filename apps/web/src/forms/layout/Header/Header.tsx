import { Text } from '@mantine/core'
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
import { SaveState } from './SaveState'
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
  const { authoredSession, hasActiveDraft, isDraft, mode, subjectKindLabel, subjectLabel } =
    useAuthoringSession()
  const status = getAuthoringStatus(mode, isDraft || hasActiveDraft)

  const title = titleOverride ?? subjectLabel ?? subjectKindLabel
  const provenanceLabel =
    authoredSession?.provenanceKind === 'MASTER'
      ? 'SRD'
      : authoredSession?.provenanceKind === 'OWNED'
        ? 'Homebrew'
        : undefined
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
          <SaveState />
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

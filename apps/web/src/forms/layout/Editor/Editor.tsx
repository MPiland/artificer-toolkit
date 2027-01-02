import { Alert, Button, Group } from '@mantine/core'
import { useAuthoringActions, useAuthoringSession } from '../AuthoringFormContext'
import { ActionBar } from './ActionBar/ActionBar'
import { Header } from '../Header/Header'
import * as styles from './Editor.css'
import type { ReactNode } from 'react'

export function Editor({
  children,
  fullBleed = false,
  ownsHeader = false,
  showActivate = true,
  showStepNavigation = true,
  showStepReset = true,
  title
}: {
  children: ReactNode
  /** The content pans and scrolls by itself, so it is given the whole area with no padding. */
  fullBleed?: boolean
  /** The content draws the record's name and actions itself, as the canvas does on a phone. */
  ownsHeader?: boolean
  showActivate?: boolean
  showStepNavigation?: boolean
  showStepReset?: boolean
  title?: ReactNode
}) {
  const { canCopy, copyLabel, readOnly, subjectKindLabel } = useAuthoringSession()
  const { copy } = useAuthoringActions()

  return (
    <section id='authoring-form' className={styles.canvas}>
      {ownsHeader ? null : (
        <Header
          showActivate={showActivate}
          showStepReset={showStepReset}
          showStepsNavigation={showStepNavigation}
          title={title}
        />
      )}
      <div
        className={styles.content}
        data-full-bleed={fullBleed ? 'true' : undefined}
        data-step-navigation={showStepNavigation ? 'true' : 'false'}
        data-testid='authoring-form-content'
      >
        <div className={styles.stage} data-fill-stage={showStepNavigation ? undefined : 'true'}>
          {/* Where the content draws the header, it says there that the record is locked. */}
          {readOnly && !ownsHeader ? (
            <Alert className={styles.alertSlot} color='orange'>
              <Group align='center' gap='md' justify='space-between' wrap='nowrap'>
                <span>{`This ${subjectKindLabel.toLowerCase()} is locked for direct editing. Duplicate it to make your own draft.`}</span>
                {canCopy ? (
                  <Button type='button' variant='filled' onClick={() => void copy()}>
                    {copyLabel}
                  </Button>
                ) : null}
              </Group>
            </Alert>
          ) : null}
          {children}
        </div>
      </div>
      {showStepNavigation ? <ActionBar className={styles.actionBarSlot} padding='padded' /> : null}
    </section>
  )
}

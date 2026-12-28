import { errorMessage } from '#app/lib/errorMessage'
import { Alert, Badge, Button, Group, Stack, Text, Textarea, Title } from '@mantine/core'
import { LoadingState } from '#app/ui/primitives/LoadingState'
import { notifications } from '@mantine/notifications'
import { api as convexApi } from '@artificer-toolkit/apis/convex/api'
import type { SocialModerationEvidenceDto } from '@artificer-toolkit/schema/api/socialModeration'
import type { TakeSocialModerationActionInput } from '@artificer-toolkit/schema/api/socialHub'
import { useMutation } from '@tanstack/react-query'
import { CatchBoundary } from '@tanstack/react-router'
import { useMutation as useConvexMutation, usePaginatedQuery } from 'convex/react'
import { useState } from 'react'
import { SocialModerationEvidence } from './components/SocialModerationEvidence'
import { SocialModerationQueueRow } from './components/SocialModerationQueueRow'
import { formatEnumLabel } from '#components/AuthoredDetail'
import { socialModerationTargetActions, formatSocialTimestamp } from './socialModels'
import * as styles from './SocialModerationPage.css'

export function SocialModerationPage() {
  return (
    <section className={styles.page} aria-labelledby='social-moderation-title'>
      <header className={styles.headerCopy}>
        <Title id='social-moderation-title' order={1}>
          Social moderation
        </Title>
        <Text c='dimmed'>Opening evidence is recorded in the audit log.</Text>
      </header>
      <CatchBoundary getResetKey={() => 'social-moderation'} errorComponent={SocialModerationError}>
        <SocialModerationWorkspace />
      </CatchBoundary>
    </section>
  )
}

function SocialModerationWorkspace() {
  const [openedReport, setOpenedReport] = useState<SocialModerationEvidenceDto>()
  const [reason, setReason] = useState('')
  const queue = usePaginatedQuery(convexApi.social.moderation.list, {}, { initialNumItems: 8 })
  const open = useConvexMutation(convexApi.social.moderation.open)
  const review = useConvexMutation(convexApi.social.moderation.review)
  const moderateListing = useConvexMutation(convexApi.social.listingModeration.action)
  const moderateProfile = useConvexMutation(convexApi.social.profileModeration.action)
  const openReport = useMutation({
    mutationFn: (reportPublicId: string) => open({ reportPublicId }),
    onSuccess: (result) => {
      setOpenedReport(result)
      setReason('')
      takeAction.reset()
    }
  })
  const takeAction = useMutation({
    mutationFn: ({
      action,
      reason
    }: Pick<TakeSocialModerationActionInput, 'action' | 'reason'>) => {
      if (!openedReport) throw new Error('Open a report first.')
      const input = {
        reportPublicId: openedReport.reportPublicId,
        reason,
        expectedVersion: openedReport.version
      }
      switch (action) {
        case 'HIDE_LISTING':
        case 'RESTORE_LISTING':
          return moderateListing({ ...input, action })
        case 'SUSPEND_PROFILE':
        case 'RESTORE_PROFILE':
          return moderateProfile({ ...input, action })
        default:
          return review({ ...input, action })
      }
    },
    onSuccess: (result) => {
      setOpenedReport(result)
      setReason('')
      notifications.show({ color: 'green', message: 'Moderation action recorded.' })
    }
  })

  const targetAction = openedReport?.targetState
    ? socialModerationTargetActions[openedReport.targetState]
    : null
  const isUnderReview = openedReport?.status === 'UNDER_REVIEW'
  const busy = openReport.isPending || takeAction.isPending
  const actionProps = (action: TakeSocialModerationActionInput['action']) => ({
    disabled: busy || !reason.trim(),
    loading: takeAction.isPending && takeAction.variables.action === action,
    onClick: () => takeAction.mutate({ action, reason })
  })

  return (
    <>
      {queue.status === 'LoadingFirstPage' ? (
        <LoadingState label='Loading moderation queue' variant='rows' />
      ) : null}
      {openReport.error ? <Alert color='red'>{errorMessage(openReport.error)}</Alert> : null}
      {queue.status === 'Exhausted' && queue.results.length === 0 ? (
        <Text c='dimmed'>No reports in the queue.</Text>
      ) : null}
      {queue.status !== 'LoadingFirstPage' ? (
        <div className={styles.detailGrid}>
          <div className={styles.rows} aria-label='Moderation queue'>
            {queue.results.map((item) => (
              <SocialModerationQueueRow
                item={item}
                isOpen={openedReport?.reportPublicId === item.reportPublicId}
                isOpening={openReport.isPending && openReport.variables === item.reportPublicId}
                disabled={busy}
                key={item.reportPublicId}
                onOpen={() => openReport.mutate(item.reportPublicId)}
              />
            ))}
            {queue.status === 'CanLoadMore' ? (
              <Button variant='subtle' onClick={() => queue.loadMore(8)}>
                Load more reports
              </Button>
            ) : null}
            {queue.status === 'LoadingMore' ? (
              <LoadingState label='Loading more reports' variant='footer' />
            ) : null}
          </div>
          <aside className={styles.panel} aria-label='Opened report evidence'>
            {openedReport ? (
              <>
                <Stack gap='xs'>
                  <Group gap='xs'>
                    <Badge variant='light'>{formatEnumLabel(openedReport.targetKind)}</Badge>
                    <Badge variant='outline'>{formatEnumLabel(openedReport.status)}</Badge>
                  </Group>
                  <Title
                    key={openedReport.reportPublicId}
                    order={2}
                    ref={focusOpenedReport}
                    size='h3'
                    tabIndex={-1}
                  >
                    {formatEnumLabel(openedReport.reason)}
                  </Title>
                  <Text c='dimmed' size='sm'>
                    Reported by @{openedReport.reporter.username} on{' '}
                    {formatSocialTimestamp(openedReport.createdAt)}
                  </Text>
                  <Text className={styles.prose}>{openedReport.details}</Text>
                </Stack>
                <Stack gap='xs'>
                  <Title order={3} size='h4'>
                    What was reported
                  </Title>
                  <Text c='dimmed' size='sm'>
                    Shown as it was when the report was filed.
                  </Text>
                  <SocialModerationEvidence
                    evidence={openedReport.evidence}
                    key={openedReport.reportPublicId}
                  />
                </Stack>
                {openedReport.status === 'SUBMITTED' ? (
                  <Button
                    disabled={busy}
                    loading={takeAction.isPending}
                    onClick={() =>
                      takeAction.mutate({ action: 'START_REVIEW', reason: 'Review started.' })
                    }
                  >
                    Start review
                  </Button>
                ) : (
                  <Stack gap='sm'>
                    <Title order={3} size='h4'>
                      {isUnderReview ? 'Decision' : 'This report is closed'}
                    </Title>
                    {openedReport.targetState ? (
                      <Text>
                        <strong>
                          {openedReport.targetKind === 'PROFILE' ? 'Profile' : 'Listing'} is now:
                        </strong>{' '}
                        {formatEnumLabel(openedReport.targetState)}
                      </Text>
                    ) : null}
                    {isUnderReview || targetAction ? (
                      <Textarea
                        autosize
                        description='Saved in the audit log with the action you take.'
                        disabled={busy}
                        label='Audit reason'
                        maxLength={4000}
                        minRows={3}
                        required
                        value={reason}
                        onChange={(event) => setReason(event.currentTarget.value)}
                      />
                    ) : null}
                    <Group gap='xs'>
                      {isUnderReview ? (
                        <>
                          <Button {...actionProps('RESOLVE')}>Resolve report</Button>
                          <Button variant='default' {...actionProps('DISMISS')}>
                            Dismiss report
                          </Button>
                        </>
                      ) : null}
                      {targetAction ? (
                        <Button variant='default' {...actionProps(targetAction.value)}>
                          {targetAction.label}
                        </Button>
                      ) : null}
                    </Group>
                  </Stack>
                )}
                {takeAction.error ? (
                  <Alert color='red'>{errorMessage(takeAction.error)}</Alert>
                ) : null}
              </>
            ) : (
              <Text c='dimmed'>Select a report to view its evidence.</Text>
            )}
          </aside>
        </div>
      ) : null}
    </>
  )
}

/** On a phone the report opens below the queue, so focus brings it into view. */
function focusOpenedReport(heading: HTMLHeadingElement | null) {
  heading?.focus()
}

function SocialModerationError({ reset }: { reset: () => void }) {
  return (
    <Alert color='red'>
      Moderation queue unavailable.
      <Button mt='sm' size='xs' variant='default' onClick={reset}>
        Retry queue
      </Button>
    </Alert>
  )
}

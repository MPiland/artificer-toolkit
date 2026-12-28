import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { notifications } from '@mantine/notifications'
import { getFunctionName } from 'convex/server'
import { api } from '@artificer-toolkit/apis/convex/api'
import {
  socialModerationQueueItemDtoSchema,
  type SocialModerationQueueItemDto
} from '@artificer-toolkit/schema/api/socialHub'
import {
  socialModerationEvidenceDtoSchema,
  type SocialModerationEvidenceDto
} from '@artificer-toolkit/schema/api/socialModeration'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderWithAppProviders } from '#test/renderWithAppProviders'
import { SocialModerationPage } from './SocialModerationPage'

const reportPublicId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const queueItem = socialModerationQueueItemDtoSchema.parse({
  reportPublicId,
  targetKind: 'PROFILE',
  reason: 'HARASSMENT',
  status: 'SUBMITTED',
  createdAt: '2026-09-01T00:00:00.000Z',
  updatedAt: '2026-09-01T00:00:00.000Z',
  version: 1
})
const evidence = socialModerationEvidenceDtoSchema.parse({
  ...queueItem,
  reporter: { profilePublicId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', username: 'Reporter' },
  details: 'Captured report details.',
  evidence: {
    profilePublicId: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
    username: 'ReportedPlayer',
    status: 'ACTIVE'
  },
  targetState: 'ACTIVE'
})
const expectations = {
  contentGuidance: 'Spooky, never gory.',
  attendancePolicy: 'Tell us a day ahead.',
  allowedContentRules: 'Core rules only.',
  tableConduct: 'Be kind.',
  contentBoundaries: 'No harm to animals.',
  safetyPractices: ['OPEN_DOOR'],
  safetyDetails: 'Step away at any time.'
}
const listingEvidence = socialModerationEvidenceDtoSchema.parse({
  ...evidence,
  targetKind: 'LISTING',
  targetState: 'VISIBLE',
  evidence: {
    listingPublicId: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
    title: 'The Sunken Keep',
    summary: 'A weekly dungeon crawl.',
    status: 'OPEN',
    audience: 'PUBLIC',
    moderationStatus: 'VISIBLE',
    hostProfilePublicId: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
    hostUsername: 'ReportedHost',
    systemId: 'ffffffff-ffff-4fff-8fff-ffffffffffff',
    format: 'ONGOING',
    toneTags: ['HEROIC'],
    toneDetails: null,
    contentMaturity: 'STANDARD',
    playMode: 'IN_PERSON',
    location: { city: 'Austin', stateCode: 'TX' },
    schedule: {
      kind: 'RECURRING',
      timeZone: 'America/Chicago',
      summary: 'Snacks provided',
      startsAt: null,
      weekday: 5,
      localStartTime: '19:00',
      recurrence: 'WEEKLY'
    },
    expectations,
    version: 1,
    capturedAt: '2026-09-01T00:00:00.000Z'
  }
})
const applicationEvidence = socialModerationEvidenceDtoSchema.parse({
  ...evidence,
  targetKind: 'APPLICATION',
  targetState: null,
  evidence: {
    applicationPublicId: '99999999-9999-4999-8999-999999999999',
    listingPublicId: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
    listingTitle: 'The Sunken Keep',
    applicantProfilePublicId: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
    applicantUsername: 'ReportedApplicant',
    hostProfilePublicId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
    hostUsername: 'Reporter',
    message: 'Let me in.',
    status: 'SUBMITTED',
    listingVersion: 1,
    expectations,
    submittedAt: '2026-09-01T00:00:00.000Z',
    respondedAt: null,
    version: 1,
    capturedAt: '2026-09-01T00:00:00.000Z'
  }
})

const mocks = vi.hoisted(() => ({
  queue: {
    results: [] as SocialModerationQueueItemDto[],
    status: 'Exhausted' as 'CanLoadMore' | 'Exhausted' | 'LoadingFirstPage' | 'LoadingMore',
    loadMore: vi.fn()
  },
  calls: vi.fn(),
  open: vi.fn(),
  review: vi.fn(),
  listing: vi.fn(),
  profile: vi.fn(),
  queueError: false
}))

vi.mock('convex/react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('convex/react')>()),
  usePaginatedQuery: (
    reference: Parameters<typeof getFunctionName>[0],
    args: unknown,
    options: unknown
  ) => {
    const name = getFunctionName(reference)
    if (name !== getFunctionName(api.social.moderation.list))
      throw new Error(`Unexpected query ${name}`)
    mocks.calls(name, args, options)
    if (mocks.queueError) throw new Error('Queue unavailable')
    return mocks.queue
  },
  useMutation: (reference: Parameters<typeof getFunctionName>[0]) => {
    const name = getFunctionName(reference)
    if (name === getFunctionName(api.social.moderation.open)) return mocks.open
    if (name === getFunctionName(api.social.moderation.review)) return mocks.review
    if (name === getFunctionName(api.social.listingModeration.action)) return mocks.listing
    if (name === getFunctionName(api.social.profileModeration.action)) return mocks.profile
    throw new Error(`Unexpected mutation ${name}`)
  }
}))

describe('native Social moderation page', () => {
  beforeEach(() => {
    notifications.clean()
    vi.clearAllMocks()
    mocks.queue.results = []
    mocks.queue.status = 'Exhausted'
    mocks.queueError = false
    mocks.open.mockReset().mockResolvedValue(evidence)
    mocks.review.mockReset().mockResolvedValue({ ...evidence, status: 'UNDER_REVIEW', version: 2 })
    mocks.listing.mockReset().mockResolvedValue({ ...evidence, version: 2 })
    mocks.profile.mockReset().mockResolvedValue({ ...evidence, version: 2 })
  })

  it('uses native pagination and loads an empty next page', async () => {
    mocks.queue.status = 'CanLoadMore'
    const user = userEvent.setup()
    renderWithAppProviders(<SocialModerationPage />)

    expect(mocks.calls).toHaveBeenCalledWith(
      getFunctionName(api.social.moderation.list),
      {},
      { initialNumItems: 8 }
    )
    expect(screen.getByRole('button', { name: 'Load more reports' })).toBeVisible()
    expect(screen.queryByText('No reports in the queue.')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Load more reports' }))
    expect(mocks.queue.loadMore).toHaveBeenCalledWith(8)
  })

  it('shows the empty message only when pagination is exhausted', () => {
    renderWithAppProviders(<SocialModerationPage />)
    expect(screen.getByText('No reports in the queue.')).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Load more reports' })).not.toBeInTheDocument()
  })

  it('opens evidence through the native mutation and shows an open failure', async () => {
    mocks.queue.results = [queueItem]
    const user = userEvent.setup()
    renderWithAppProviders(<SocialModerationPage />)
    await user.click(screen.getByRole('button', { name: 'Open report' }))
    expect(await screen.findByText('Captured report details.')).toBeVisible()
    expect(mocks.open).toHaveBeenCalledWith({ reportPublicId })

    mocks.open.mockRejectedValueOnce(new Error('Unable to open report.'))
    await user.click(screen.getByRole('button', { name: 'Open report' }))
    expect(await screen.findByText('Unable to open report.')).toBeVisible()
  })

  it('disables report opening while an open or action is pending', async () => {
    mocks.queue.results = [
      queueItem,
      { ...queueItem, reportPublicId: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd' }
    ]
    let resolveOpen: (value: SocialModerationEvidenceDto) => void = () => undefined
    mocks.open.mockReturnValueOnce(
      new Promise<SocialModerationEvidenceDto>((resolve) => {
        resolveOpen = resolve
      })
    )
    const user = userEvent.setup()
    renderWithAppProviders(<SocialModerationPage />)
    const openButtons = screen.getAllByRole('button', { name: 'Open report' })
    await user.click(openButtons[0])
    expect(openButtons[0]).toBeDisabled()
    expect(openButtons[1]).toBeDisabled()
    resolveOpen(evidence)
    await screen.findByText('Captured report details.')

    let resolveReview: (value: SocialModerationEvidenceDto) => void = () => undefined
    mocks.review.mockReturnValueOnce(
      new Promise<SocialModerationEvidenceDto>((resolve) => {
        resolveReview = resolve
      })
    )
    await user.click(screen.getByRole('button', { name: 'Start review' }))
    expect(screen.getAllByRole('button', { name: 'Open report' })[0]).toBeDisabled()
    resolveReview({ ...evidence, version: 2, status: 'UNDER_REVIEW' })
    await waitFor(() =>
      expect(screen.getAllByRole('button', { name: 'Open report' })[0]).toBeEnabled()
    )
  })

  it('renders the queue error boundary with a retry action', async () => {
    mocks.queueError = true
    const user = userEvent.setup()
    renderWithAppProviders(<SocialModerationPage />)
    expect(screen.getByText('Moderation queue unavailable.')).toBeVisible()
    mocks.queueError = false
    await user.click(screen.getByRole('button', { name: 'Retry queue' }))
    expect(await screen.findByText('No reports in the queue.')).toBeVisible()
  })

  it('starts a review in one click and then asks for the decision', async () => {
    mocks.queue.results = [queueItem]
    const user = userEvent.setup()
    renderWithAppProviders(<SocialModerationPage />)
    await user.click(screen.getByRole('button', { name: 'Open report' }))
    await user.click(await screen.findByRole('button', { name: 'Start review' }))
    expect(mocks.review).toHaveBeenCalledWith({
      reportPublicId,
      expectedVersion: 1,
      reason: 'Review started.',
      action: 'START_REVIEW'
    })
    expect(await screen.findByRole('button', { name: 'Resolve report' })).toBeDisabled()
    await user.type(screen.getByRole('textbox', { name: 'Audit reason' }), 'Done.')
    expect(screen.getByRole('button', { name: 'Resolve report' })).toBeEnabled()
  })

  it.each([
    ['RESOLVE', 'Resolve report', 'review', evidence],
    ['DISMISS', 'Dismiss report', 'review', evidence],
    ['HIDE_LISTING', 'Hide listing', 'listing', listingEvidence],
    [
      'RESTORE_LISTING',
      'Restore listing',
      'listing',
      { ...listingEvidence, targetState: 'HIDDEN' }
    ],
    ['SUSPEND_PROFILE', 'Suspend profile', 'profile', evidence],
    ['RESTORE_PROFILE', 'Restore profile', 'profile', { ...evidence, targetState: 'SUSPENDED' }]
  ] as const)(
    'dispatches %s with a flat payload and latest version',
    async (action, label, route, report) => {
      mocks.queue.results = [queueItem]
      mocks.open.mockResolvedValueOnce({ ...report, status: 'UNDER_REVIEW', version: 4 })
      mocks[route].mockResolvedValueOnce({ ...report, status: 'UNDER_REVIEW', version: 5 })
      const user = userEvent.setup()
      renderWithAppProviders(<SocialModerationPage />)
      await user.click(screen.getByRole('button', { name: 'Open report' }))
      await screen.findByText('Captured report details.')
      await user.type(
        screen.getByRole('textbox', { name: 'Audit reason' }),
        'Reviewed by moderator.'
      )
      await user.click(screen.getByRole('button', { name: label }))
      await waitFor(() =>
        expect(mocks[route]).toHaveBeenCalledWith({
          reportPublicId,
          expectedVersion: 4,
          reason: 'Reviewed by moderator.',
          action
        })
      )
      await waitFor(() =>
        expect(screen.getByRole('textbox', { name: 'Audit reason' })).toHaveValue('')
      )
    }
  )

  it.each([
    ['SUBMITTED', evidence, ['Start review']],
    ['UNDER_REVIEW', evidence, ['Resolve report', 'Dismiss report', 'Suspend profile']],
    ['UNDER_REVIEW', listingEvidence, ['Resolve report', 'Dismiss report', 'Hide listing']],
    ['UNDER_REVIEW', applicationEvidence, ['Resolve report', 'Dismiss report']],
    ['RESOLVED', { ...evidence, targetState: 'SUSPENDED' }, ['Restore profile']],
    ['DISMISSED', applicationEvidence, []]
  ] as const)('offers a %s report only the actions it accepts', async (status, report, labels) => {
    mocks.queue.results = [queueItem]
    mocks.open.mockResolvedValueOnce({ ...report, status })
    const user = userEvent.setup()
    renderWithAppProviders(<SocialModerationPage />)
    await user.click(screen.getByRole('button', { name: 'Open report' }))
    await screen.findByText('Captured report details.')
    const panel = screen.getByRole('complementary', { name: 'Opened report evidence' })
    const offered = within(panel)
      .queryAllByRole('button')
      .map((button) => button.textContent)
      .filter((label) => label !== 'Table expectations')
    expect(offered).toEqual(labels)
  })

  it('marks the open report in the queue and moves focus to it', async () => {
    mocks.queue.results = [queueItem]
    const user = userEvent.setup()
    renderWithAppProviders(<SocialModerationPage />)
    expect(screen.getByRole('article')).not.toHaveAttribute('aria-current')
    await user.click(screen.getByRole('button', { name: 'Open report' }))
    await screen.findByText('Captured report details.')
    expect(screen.getByRole('article')).toHaveAttribute('aria-current', 'true')
    const panel = screen.getByRole('complementary', { name: 'Opened report evidence' })
    expect(within(panel).getByRole('heading', { name: 'Harassment' })).toHaveFocus()
  })

  it.each([
    [
      'profile',
      evidence,
      'ReportedPlayer',
      ['Harassment', 'Reported by @Reporter', 'Reported player: @ReportedPlayer']
    ],
    [
      'listing',
      listingEvidence,
      'ReportedHost',
      [
        'Listing: The Sunken Keep',
        'Location: Austin, TX',
        'Schedule: Friday at 19:00 (weekly) — Snacks provided',
        'A weekly dungeon crawl.'
      ]
    ],
    [
      'application',
      applicationEvidence,
      'ReportedApplicant',
      ['Listing: The Sunken Keep', 'Application status: Submitted', 'Let me in.']
    ]
  ] as const)('shows %s evidence in plain words', async (_kind, report, username, facts) => {
    mocks.queue.results = [queueItem]
    mocks.open.mockResolvedValueOnce(report)
    const user = userEvent.setup()
    renderWithAppProviders(<SocialModerationPage />)
    await user.click(screen.getByRole('button', { name: 'Open report' }))
    expect(await screen.findByRole('link', { name: `@${username}` })).toHaveAttribute(
      'href',
      '/social/profiles/cccccccc-cccc-4ccc-8ccc-cccccccccccc'
    )
    const panel = screen.getByRole('complementary', { name: 'Opened report evidence' })
    for (const fact of facts) expect(panel).toHaveTextContent(fact)
    expect(panel).not.toHaveTextContent('PublicId')
  })

  it('keeps evidence and reason visible when an action fails', async () => {
    mocks.queue.results = [queueItem]
    mocks.open.mockResolvedValue({ ...evidence, status: 'UNDER_REVIEW' })
    mocks.review.mockRejectedValueOnce(new Error('Action failed.'))
    const user = userEvent.setup()
    renderWithAppProviders(<SocialModerationPage />)
    await user.click(screen.getByRole('button', { name: 'Open report' }))
    await screen.findByText('Captured report details.')
    const reason = screen.getByRole('textbox', { name: 'Audit reason' })
    await user.type(reason, 'Keep this reason.')
    await user.click(screen.getByRole('button', { name: 'Resolve report' }))
    expect(await screen.findByText('Action failed.')).toBeVisible()
    expect(screen.getByText('Captured report details.')).toBeVisible()
    expect(reason).toHaveValue('Keep this reason.')
  })

  it('clears a failed action and its reason when the report is reopened', async () => {
    mocks.queue.results = [queueItem]
    mocks.open.mockResolvedValue({ ...evidence, status: 'UNDER_REVIEW' })
    mocks.review.mockRejectedValueOnce(new Error('Action failed.'))
    const user = userEvent.setup()
    renderWithAppProviders(<SocialModerationPage />)
    await user.click(screen.getByRole('button', { name: 'Open report' }))
    await screen.findByText('Captured report details.')
    await user.type(screen.getByRole('textbox', { name: 'Audit reason' }), 'Keep this reason.')
    await user.click(screen.getByRole('button', { name: 'Resolve report' }))
    await screen.findByText('Action failed.')
    await user.click(screen.getByRole('button', { name: 'Open report' }))
    await waitFor(() => expect(screen.queryByText('Action failed.')).not.toBeInTheDocument())
    expect(screen.getByRole('textbox', { name: 'Audit reason' })).toHaveValue('')
  })
})

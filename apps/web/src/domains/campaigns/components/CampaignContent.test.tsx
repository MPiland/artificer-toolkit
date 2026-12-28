import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { getFunctionName } from 'convex/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from '@artificer-toolkit/apis/convex/api'
import type { AuthoredSubjectKindDto } from '@artificer-toolkit/schema/api/content'
import { renderWithAppProviders } from '#test/renderWithAppProviders'
import { createCampaignDetail } from '../campaignDetail.fixtures'
import { CampaignContent } from './CampaignContent'

const me = '22222222-2222-4222-8222-222222222222'
const them = '77777777-7777-4777-8777-777777777777'
const emberWard = '44444444-4444-4444-8444-444444444444'
const ashenSpark = '33333333-3333-4333-8333-333333333333'
const cinderGuard = '55555555-5555-4555-8555-555555555555'
const timestamps = { createdAt: '2026-09-01T00:00:00.000Z', updatedAt: '2026-09-01T00:00:00.000Z' }

const mocks = vi.hoisted(() => ({
  content: {
    results: [] as Array<Record<string, unknown>>,
    status: 'Exhausted' as 'CanLoadMore' | 'Exhausted' | 'LoadingFirstPage' | 'LoadingMore',
    loadMore: vi.fn()
  },
  keys: vi.fn(),
  owned: {} as Partial<Record<AuthoredSubjectKindDto, Array<{ id: string; label: string }>>>,
  share: vi.fn(),
  unshare: vi.fn(),
  contentCalls: vi.fn(),
  catalogueCalls: vi.fn()
}))

vi.mock('@convex-dev/react-query', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@convex-dev/react-query')>()),
  convexQuery: (reference: Parameters<typeof getFunctionName>[0], args: { campaignId: string }) => {
    if (getFunctionName(reference) !== getFunctionName(api.campaigns.contentShares.keys))
      throw new Error(`Unexpected query ${getFunctionName(reference)}`)
    return { queryKey: ['campaignShareKeys', args.campaignId], queryFn: () => mocks.keys(args) }
  }
}))

vi.mock('convex/react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('convex/react')>()),
  useMutation: (reference: Parameters<typeof getFunctionName>[0]) =>
    getFunctionName(reference) === getFunctionName(api.campaigns.contentShares.share)
      ? mocks.share
      : mocks.unshare,
  usePaginatedQuery: (...args: unknown[]) => {
    mocks.contentCalls(...args)
    return mocks.content
  }
}))

vi.mock('#app/data/contentSnapshots/useContentCatalogue', () => ({
  useContentCatalogue: (kind: AuthoredSubjectKindDto, options: unknown) => {
    mocks.catalogueCalls(kind, options)
    return { items: mocks.owned[kind] ?? [], isPending: false, isError: false }
  }
}))

const campaign = createCampaignDetail()
const renderContent = (detail = campaign) =>
  renderWithAppProviders(<CampaignContent campaign={detail} currentUserId={me} />)
const withCharacter = createCampaignDetail({
  memberships: [
    {
      userId: them,
      username: 'Wren',
      role: 'PLAYER',
      accessStartedAt: timestamps.createdAt,
      acceptedAt: timestamps.createdAt,
      activeCharacter: {
        id: '88888888-8888-4888-8888-888888888888',
        publicId: 'tamsin',
        label: 'Tamsin',
        systemId: campaign.gameSystemId
      },
      benchedCharacters: [],
      characterControllerUserIds: []
    }
  ]
})

describe('CampaignContent', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.content.results = []
    mocks.content.status = 'Exhausted'
    mocks.owned = {
      BACKGROUND: [{ id: emberWard, label: 'Ember Ward' }],
      SPELL: [{ id: ashenSpark, label: 'Ashen Spark' }],
      FEAT: [{ id: cinderGuard, label: 'Cinder Guard' }]
    }
    mocks.keys.mockResolvedValue([{ subjectKind: 'SPELL', subjectId: ashenSpark, sharedBy: me }])
    mocks.share.mockResolvedValue(undefined)
    mocks.unshare.mockResolvedValue({ campaignVersion: campaign.version + 1 })
  })

  it('groups owned homebrew by type, counts shares and opens only groups that have shares', async () => {
    renderContent()

    const spells = await screen.findByRole('button', { name: /Spell.*1 of 1 shared/ })
    expect(spells).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('checkbox', { name: 'Ashen Spark' })).toBeChecked()
    expect(screen.getByRole('button', { name: /Background.*0 of 1 shared/ })).toHaveAttribute(
      'aria-expanded',
      'false'
    )
    expect(screen.queryByRole('button', { name: /Vehicle/ })).not.toBeInTheDocument()
    expect(mocks.catalogueCalls).toHaveBeenCalledWith('CLASS', {
      enabled: true,
      source: 'OWNED',
      systemId: campaign.gameSystemId
    })
    expect(mocks.contentCalls).toHaveBeenCalledWith(
      expect.anything(),
      { campaignId: campaign.id },
      { initialNumItems: 48 }
    )
  })

  it('shows a checkbox as shared from the share keys even when the paginated list has not loaded it', async () => {
    mocks.content.status = 'CanLoadMore'
    renderContent()

    expect(await screen.findByRole('checkbox', { name: 'Ashen Spark' })).toBeChecked()
    await userEvent.setup().click(screen.getByRole('button', { name: 'Load more content' }))
    expect(mocks.content.loadMore).toHaveBeenCalledWith(48)
  })

  it('shares immediately when a box is ticked', async () => {
    const user = userEvent.setup()
    renderContent()

    await user.click(await screen.findByRole('button', { name: /Background/ }))
    await user.click(await screen.findByRole('checkbox', { name: 'Ember Ward' }))

    await waitFor(() =>
      expect(mocks.share).toHaveBeenCalledWith({
        campaignId: campaign.id,
        subjectKind: 'BACKGROUND',
        subjectId: emberWard
      })
    )
  })

  it('reverts the box and says why when a change fails', async () => {
    mocks.share.mockRejectedValueOnce(new Error('Content is not active.'))
    const user = userEvent.setup()
    renderContent()

    await user.click(await screen.findByRole('button', { name: /Background/ }))
    await user.click(await screen.findByRole('checkbox', { name: 'Ember Ward' }))

    expect(await screen.findByText('Content is not active.')).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: 'Ember Ward' })).not.toBeChecked()
  })

  it('unshares with the current Campaign version, then the receipt version for quick successive unticks', async () => {
    mocks.owned.FEAT = [{ id: cinderGuard, label: 'Cinder Guard' }]
    mocks.keys.mockResolvedValue([
      { subjectKind: 'SPELL', subjectId: ashenSpark, sharedBy: me },
      { subjectKind: 'FEAT', subjectId: cinderGuard, sharedBy: me }
    ])
    const user = userEvent.setup()
    renderContent()

    await user.click(await screen.findByRole('checkbox', { name: 'Ashen Spark' }))
    await user.click(screen.getByRole('checkbox', { name: 'Cinder Guard' }))

    await waitFor(() => expect(mocks.unshare).toHaveBeenCalledTimes(2))
    expect(mocks.unshare).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        campaignId: campaign.id,
        subjectKind: 'SPELL',
        subjectId: ashenSpark,
        sharedBy: me,
        expectedCampaignVersion: campaign.version
      })
    )
    expect(mocks.unshare).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        subjectKind: 'FEAT',
        subjectId: cinderGuard,
        expectedCampaignVersion: campaign.version + 1
      })
    )
  })

  it('asks before unsharing when Characters are attached, and keeps the share if declined', async () => {
    const user = userEvent.setup()
    renderContent(withCharacter)

    await user.click(await screen.findByRole('checkbox', { name: 'Ashen Spark' }))
    const dialog = await screen.findByRole('dialog', { name: 'Stop sharing Ashen Spark?' })
    expect(
      within(dialog).getByText(/Characters in this Campaign that use it lose access/)
    ).toBeVisible()
    await user.click(within(dialog).getByRole('button', { name: 'Keep sharing' }))
    expect(mocks.unshare).not.toHaveBeenCalled()
    expect(screen.getByRole('checkbox', { name: 'Ashen Spark' })).toBeChecked()

    await user.click(screen.getByRole('checkbox', { name: 'Ashen Spark' }))
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Stop sharing' })
    )
    await waitFor(() =>
      expect(mocks.unshare).toHaveBeenCalledWith(
        expect.objectContaining({ subjectKind: 'SPELL', subjectId: ashenSpark })
      )
    )
  })

  it('lists content shared by others with the sharer name and the Remove permission', async () => {
    mocks.content.results = [
      {
        subjectKind: 'FEAT',
        subjectId: cinderGuard,
        document: { label: 'Cinder Guard' },
        sharedBy: them,
        ...timestamps
      }
    ]
    const user = userEvent.setup()
    renderContent(
      createCampaignDetail({
        memberships: withCharacter.memberships,
        capabilities: { ...campaign.capabilities, manageSharedContent: true }
      })
    )

    expect(await screen.findByText(/shared by Wren/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Remove share' }))
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Stop sharing' })
    )
    await waitFor(() =>
      expect(mocks.unshare).toHaveBeenCalledWith(
        expect.objectContaining({ subjectKind: 'FEAT', subjectId: cinderGuard, sharedBy: them })
      )
    )
  })

  it.each([
    ['BACKGROUND', 'backgrounds'],
    ['CLASS', 'classes'],
    ['CREATURE', 'creatures'],
    ['EQUIPMENT', 'equipment'],
    ['FEAT', 'feats'],
    ['RACE', 'races'],
    ['SPELL', 'spells'],
    ['VEHICLE', 'vehicles']
  ])('opens the page of a shared %s through this Campaign', async (subjectKind, path) => {
    mocks.content.results = [
      {
        subjectKind,
        subjectId: cinderGuard,
        document: { label: 'Cinder Guard' },
        sharedBy: them,
        ...timestamps
      }
    ]
    renderContent()

    expect(await screen.findByRole('link', { name: 'Cinder Guard' })).toHaveAttribute(
      'href',
      `/${path}/${cinderGuard}/cinder-guard?campaignId=${campaign.id}`
    )
  })

  it('shows what is shared without checkboxes when the member cannot share', async () => {
    mocks.content.results = [
      {
        subjectKind: 'FEAT',
        subjectId: cinderGuard,
        document: { label: 'Cinder Guard' },
        sharedBy: them,
        ...timestamps
      }
    ]
    renderContent(
      createCampaignDetail({
        capabilities: {
          ...campaign.capabilities,
          shareOwnedContent: false,
          manageSharedContent: false
        }
      })
    )

    expect(await screen.findByText('Cinder Guard')).toBeInTheDocument()
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Remove share' })).not.toBeInTheDocument()
    expect(mocks.catalogueCalls).toHaveBeenCalledWith(
      'SPELL',
      expect.objectContaining({ enabled: false })
    )
  })

  it('points to creating homebrew when the member owns none', async () => {
    mocks.owned = {}
    mocks.keys.mockResolvedValue([])
    renderContent()

    expect(
      await screen.findByText(/You have no homebrew for this Game System yet/)
    ).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'New spell' })).toHaveAttribute('href', '/spells/new')
  })
})

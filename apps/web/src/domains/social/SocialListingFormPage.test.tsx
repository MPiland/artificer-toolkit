import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, skipToken } from '@tanstack/react-query'
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter
} from '@tanstack/react-router'
import { AppProviders } from '#app/providers/AppProviders'
import { Route as newListingRoute } from '../../routes/_authed/social/hosting/new'
import { getFunctionName } from 'convex/server'
import { describe, expect, it, vi } from 'vitest'
import { api } from '@artificer-toolkit/apis/convex/api'
import { campaignSummaryDtoSchema } from '@artificer-toolkit/schema/api/campaignCore'
import { socialListingDtoSchema } from '@artificer-toolkit/schema/api/socialHub'
import { getCampaignCapabilities } from '@artificer-toolkit/shared/campaign/capabilities'
import { renderWithAppProviders } from '#test/renderWithAppProviders'

const baseListing = socialListingDtoSchema.parse({
  listingPublicId: 'aaaaaaaa-1111-4111-8111-111111111111',
  host: { profilePublicId: 'bbbbbbbb-2222-4222-8222-222222222222', username: 'HarborHost' },
  title: 'The Glass Harbor',
  summary: 'Weekly adventures in a coastal city.',
  status: 'DRAFT',
  audience: 'PUBLIC',
  moderationStatus: 'VISIBLE',
  system: {
    systemId: 'cccccccc-3333-4333-8333-333333333333',
    label: 'Fifth Edition',
    rulesetCode: 'SRD',
    rulesetVersion: '2014'
  },
  format: 'ONGOING',
  toneTags: ['HEROIC'],
  toneDetails: null,
  contentMaturity: 'STANDARD',
  playMode: 'ONLINE',
  capacity: 4,
  availableSeats: 2,
  ageBand: '13_PLUS',
  schedule: { kind: 'FLEXIBLE', timeZone: 'America/Chicago', summary: 'Agree a weekly evening' },
  location: null,
  expectations: {
    contentGuidance: 'Fantasy adventure',
    attendancePolicy: 'Tell us if you cannot attend.',
    allowedContentRules: 'SRD',
    tableConduct: 'Respect each other.',
    contentBoundaries: 'Discuss before play.',
    safetyPractices: ['LINES_AND_VEILS'],
    safetyDetails: 'Pause when needed.'
  },
  isFree: true,
  publishedAt: null,
  version: 2
})
const otherListing = {
  ...baseListing,
  listingPublicId: 'aaaaaaaa-5555-4555-8555-555555555555',
  title: 'The Iron Vault',
  summary: 'A heist campaign under the mountain.'
}
const laterCampaign = campaignSummaryDtoSchema.parse({
  id: 'dddddddd-4444-4444-8444-444444444444',
  publicId: 'glass-harbor',
  name: baseListing.title,
  description: null,
  format: 'ONGOING',
  toneTags: ['HEROIC'],
  toneDetails: null,
  contentMaturity: 'STANDARD',
  gameSystemId: baseListing.system.systemId,
  primaryRulesCatalogueId: '77777777-7777-4777-8777-777777777701',
  additionalRulesCatalogueIds: [],
  status: 'ACTIVE',
  role: 'OWNER',
  version: 1,
  memberCount: 1,
  playerCount: 0,
  createdAt: '2026-08-01T12:00:00.000Z',
  updatedAt: '2026-08-01T12:00:00.000Z',
  capabilities: getCampaignCapabilities('ACTIVE', 'OWNER'),
  activeCharacter: null,
  benchedCharacters: []
})
const campaignPages = vi.hoisted(() => ({
  results: [] as unknown[],
  status: 'Exhausted' as 'CanLoadMore' | 'Exhausted' | 'LoadingFirstPage',
  loadMore: vi.fn()
}))
const openListing = {
  ...baseListing,
  listingPublicId: 'aaaaaaaa-6666-4666-8666-666666666666',
  status: 'OPEN' as const,
  publishedAt: '2026-08-02T12:00:00.000Z'
}
const closedListing = {
  ...openListing,
  listingPublicId: 'aaaaaaaa-7777-4777-8777-777777777777',
  status: 'CLOSED' as const
}
const listings = new Map(
  [baseListing, otherListing, openListing, closedListing].map((entry) => [
    entry.listingPublicId,
    entry
  ])
)
const mutations = vi.hoisted(() => new Map<string, ReturnType<typeof vi.fn>>())

vi.mock('@convex-dev/react-query', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@convex-dev/react-query')>()),
  convexQuery: (reference: Parameters<typeof getFunctionName>[0], args: unknown) => {
    if (getFunctionName(reference) !== getFunctionName(api.social.listings.getOwned))
      throw new Error(`Unexpected query ${getFunctionName(reference)}`)
    if (args === 'skip') return { queryKey: ['listing', 'skip'], queryFn: skipToken }
    const { listingPublicId } = args as { listingPublicId: string }
    return {
      queryKey: ['listing', listingPublicId],
      queryFn: async () => listings.get(listingPublicId),
      refetchInterval: 20
    }
  }
}))

vi.mock('convex/react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('convex/react')>()),
  usePaginatedQuery: () => ({ ...campaignPages, isLoading: false }),
  useMutation: (reference: Parameters<typeof getFunctionName>[0]) => {
    const name = getFunctionName(reference)
    const mutation = mutations.get(name) ?? vi.fn()
    mutations.set(name, mutation)
    return mutation
  }
}))

vi.mock('#app/data/systems/useSystemList', () => ({
  useSystemList: () => ({
    isPending: false,
    isError: false,
    data: [
      {
        id: baseListing.system.systemId,
        label: baseListing.system.label,
        rulesCatalogues: []
      }
    ]
  })
}))

import { SocialListingFormPage } from './SocialListingFormPage'

describe('SocialListingFormPage', () => {
  it('sizes Invite player like the Back to hosting button beside it (CAMPAIGN-9.1)', async () => {
    renderWithAppProviders(<SocialListingFormPage listingPublicId={baseListing.listingPublicId} />)

    const invite = await screen.findByRole('button', { name: 'Invite player' })
    const back = screen.getByRole('button', { name: 'Back to hosting' })
    // Mantine leaves data-size off the default (md) size.
    expect(invite.getAttribute('data-size') ?? 'md').toBe(back.getAttribute('data-size') ?? 'md')
  })

  it('seeds the form from the loaded listing and keeps later typing', async () => {
    const user = userEvent.setup()
    renderWithAppProviders(<SocialListingFormPage listingPublicId={baseListing.listingPublicId} />)

    const summary = await screen.findByRole('textbox', { name: /Summary/ })
    expect(summary).toHaveValue(baseListing.summary)
    await user.type(summary, ' More.')

    expect(screen.getByRole('textbox', { name: /Summary/ })).toHaveValue(
      `${baseListing.summary} More.`
    )
  })

  it('keeps typing when the same listing refetches with new data', async () => {
    const user = userEvent.setup()
    renderWithAppProviders(<SocialListingFormPage listingPublicId={baseListing.listingPublicId} />)
    await user.type(await screen.findByRole('textbox', { name: /Summary/ }), ' Unsaved.')

    listings.set(baseListing.listingPublicId, {
      ...baseListing,
      title: 'The Glass Harbor Reborn',
      summary: 'Rewritten elsewhere.',
      version: 3
    })

    try {
      expect(
        await screen.findByRole('heading', { name: 'Manage The Glass Harbor Reborn' })
      ).toBeInTheDocument()
      expect(screen.getByRole('textbox', { name: /Summary/ })).toHaveValue(
        `${baseListing.summary} Unsaved.`
      )
    } finally {
      listings.set(baseListing.listingPublicId, baseListing)
    }
  })

  it('starts from the other listing’s values when a different listing is opened', async () => {
    const user = userEvent.setup()
    const { rerender } = renderWithAppProviders(
      <SocialListingFormPage listingPublicId={baseListing.listingPublicId} />
    )
    await user.type(await screen.findByRole('textbox', { name: /Summary/ }), ' Unsaved.')

    rerender(<SocialListingFormPage listingPublicId={otherListing.listingPublicId} />)

    expect(await screen.findByDisplayValue(otherListing.summary)).toBeInTheDocument()
    expect(screen.queryByDisplayValue(/Unsaved/)).not.toBeInTheDocument()
  })

  it('keeps the Campaign select disabled until the first page of Campaigns arrives', async () => {
    campaignPages.status = 'LoadingFirstPage'
    try {
      const { rerender } = renderWithAppProviders(<SocialListingFormPage />)
      expect(await screen.findByRole('combobox', { name: 'Campaign' })).toBeDisabled()

      campaignPages.results = [laterCampaign]
      campaignPages.status = 'Exhausted'
      rerender(<SocialListingFormPage />)
      expect(screen.getByRole('combobox', { name: 'Campaign' })).toBeEnabled()
    } finally {
      campaignPages.results = []
      campaignPages.status = 'Exhausted'
    }
  })

  it('loads a later page of Campaigns and offers the Campaign found there', async () => {
    const user = userEvent.setup()
    campaignPages.status = 'CanLoadMore'
    try {
      const { rerender } = renderWithAppProviders(<SocialListingFormPage />)
      await screen.findByRole('textbox', { name: /Summary/ })
      await user.click(await screen.findByRole('button', { name: 'Load more Campaigns' }))
      await waitFor(() => expect(campaignPages.loadMore).toHaveBeenCalledWith(8))

      campaignPages.results = [laterCampaign]
      campaignPages.status = 'Exhausted'
      rerender(<SocialListingFormPage />)
      await user.click(screen.getByRole('combobox', { name: 'Campaign' }))
      expect(await screen.findByRole('option', { name: laterCampaign.name })).toBeVisible()
      expect(screen.queryByRole('button', { name: 'Load more Campaigns' })).not.toBeInTheDocument()
    } finally {
      campaignPages.results = []
      campaignPages.status = 'Exhausted'
    }
  })

  it('starts a new listing with the Campaign Post to Social Hub chose (SOCIAL-1.8)', async () => {
    campaignPages.results = [laterCampaign]
    try {
      renderWithAppProviders(<SocialListingFormPage initialCampaignId={laterCampaign.id} />)
      expect(await screen.findByRole('combobox', { name: 'Campaign' })).toHaveValue(
        laterCampaign.name
      )
    } finally {
      campaignPages.results = []
    }
  })

  describe('new listing opened from Campaign create', () => {
    function renderNewListingRoute(search: { campaignId: string; audience?: 'PUBLIC' }) {
      const root = createRootRoute()
      const route = createRoute({
        getParentRoute: () => root,
        path: '/social/hosting/new',
        validateSearch: newListingRoute.options.validateSearch,
        component: newListingRoute.options.component
      })
      const createRouterAt = (entry: string) =>
        createRouter({
          routeTree: root.addChildren([route]),
          history: createMemoryHistory({ initialEntries: [entry] })
        })
      const { href } = createRouterAt('/').buildLocation({ to: '/social/hosting/new', search })
      return render(
        <AppProviders queryClient={new QueryClient()} env='test'>
          <RouterProvider router={createRouterAt(href)} />
        </AppProviders>
      )
    }

    it('starts public with the new Campaign chosen when Public was picked', async () => {
      campaignPages.results = [laterCampaign]
      try {
        renderNewListingRoute({ campaignId: laterCampaign.id, audience: 'PUBLIC' })
        expect(await screen.findByRole('combobox', { name: 'Campaign' })).toHaveValue(
          laterCampaign.name
        )
        expect(screen.getByRole('combobox', { name: 'Audience' })).toHaveValue(
          'Public — discovery and applications'
        )
      } finally {
        campaignPages.results = []
      }
    })

    it('keeps the private default when no audience is passed', async () => {
      campaignPages.results = [laterCampaign]
      try {
        renderNewListingRoute({ campaignId: laterCampaign.id })
        expect(await screen.findByRole('combobox', { name: 'Campaign' })).toHaveValue(
          laterCampaign.name
        )
        expect(screen.getByRole('combobox', { name: 'Audience' })).toHaveValue(
          'Private — invitations only'
        )
      } finally {
        campaignPages.results = []
      }
    })
  })

  describe('status and primary action', () => {
    beforeEach(() => mutations.clear())

    it('shows a draft’s status and explains that it is hidden and cannot invite', async () => {
      renderWithAppProviders(
        <SocialListingFormPage listingPublicId={baseListing.listingPublicId} />
      )

      expect(await screen.findByText('Draft')).toBeVisible()
      expect(
        screen.getByText(/Players cannot see a draft and it cannot send invitations/)
      ).toBeVisible()
      expect(screen.getByRole('button', { name: 'Save and open' })).toBeEnabled()
      expect(screen.queryByRole('button', { name: 'Open listing' })).not.toBeInTheDocument()
    })

    it('saves the edited draft and then opens it with Save and open', async () => {
      const user = userEvent.setup()
      const saved = { ...baseListing, summary: 'Edited summary.', version: 3 }
      const opened = { ...saved, status: 'OPEN' as const, version: 4 }
      const calls: string[] = []
      mutations.set(
        getFunctionName(api.social.listings.update),
        vi.fn(async () => {
          calls.push('update')
          listings.set(saved.listingPublicId, saved)
          return saved
        })
      )
      mutations.set(
        getFunctionName(api.social.listings.open),
        vi.fn(async () => {
          calls.push('open')
          listings.set(opened.listingPublicId, opened)
          return opened
        })
      )

      try {
        renderWithAppProviders(
          <SocialListingFormPage listingPublicId={baseListing.listingPublicId} />
        )
        const summary = await screen.findByRole('textbox', { name: /Summary/ })
        await user.clear(summary)
        await user.type(summary, saved.summary)
        await user.click(screen.getByRole('button', { name: 'Save and open' }))

        expect(await screen.findByRole('button', { name: 'Close listing' })).toBeVisible()
        expect(calls).toEqual(['update', 'open'])
        expect(mutations.get(getFunctionName(api.social.listings.update))).toHaveBeenCalledWith({
          input: expect.objectContaining({
            listingPublicId: baseListing.listingPublicId,
            expectedVersion: baseListing.version,
            summary: saved.summary
          })
        })
        expect(mutations.get(getFunctionName(api.social.listings.open))).toHaveBeenCalledWith({
          listingPublicId: baseListing.listingPublicId,
          expectedVersion: saved.version
        })
        expect(screen.getByText('Open')).toBeVisible()
      } finally {
        listings.set(baseListing.listingPublicId, baseListing)
      }
    })

    it('explains open and closed listings without offering Save and open', async () => {
      const { rerender } = renderWithAppProviders(
        <SocialListingFormPage listingPublicId={openListing.listingPublicId} />
      )
      expect(await screen.findByText('Open')).toBeVisible()
      expect(screen.getByText(/Players can find this listing and apply/)).toBeVisible()
      expect(screen.queryByRole('button', { name: 'Save and open' })).not.toBeInTheDocument()

      rerender(<SocialListingFormPage listingPublicId={closedListing.listingPublicId} />)
      expect(await screen.findByText('Closed')).toBeVisible()
      expect(screen.getByText(/cannot send invitations/)).toBeVisible()
      expect(screen.getByRole('button', { name: 'Return to draft' })).toBeVisible()
      expect(screen.queryByRole('button', { name: 'Save and open' })).not.toBeInTheDocument()
    })
  })
})

import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { getFunctionName } from 'convex/server'
import { api as convexApi } from '@artificer-toolkit/apis/convex/api'
import type { CampaignDetailDto } from '@artificer-toolkit/schema/api/campaignCore'
import type { LiveCampaignSummaryDto } from '@artificer-toolkit/schema/api/liveSessions'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderWithAppProviders } from '#test/renderWithAppProviders'
import { createCampaignDetail } from '../campaignDetail.fixtures'
import { CampaignParty } from './CampaignParty'

const names = {
  basics: getFunctionName(convexApi.campaigns.characterBasics.get),
  sheetSlice: getFunctionName(convexApi.characters.sheetSlices.get),
  requests: getFunctionName(convexApi.campaigns.activeCharacterRequests.list),
  myRequest: getFunctionName(convexApi.campaigns.activeCharacterRequests.mine)
}

const mocks = vi.hoisted(() => ({
  page: {
    results: [] as {
      id: string
      activeCharacter: { id: string } | null
      benchedCharacters: { id: string }[]
    }[],
    status: 'Exhausted',
    loadMore: vi.fn()
  },
  characters: {
    data: {
      items: [
        { id: 'character-1', label: 'Aria', status: 'ACTIVE' },
        { id: 'character-2', label: 'Borin', status: 'ACTIVE' }
      ]
    },
    isLoading: false
  },
  paginatedQuery: vi.fn(),
  uuid: vi.fn<() => ReturnType<typeof crypto.randomUUID>>(),
  assign: vi.fn(),
  unassign: vi.fn(),
  setActive: vi.fn(),
  cancelRequest: vi.fn(),
  approveRequest: vi.fn(),
  declineRequest: vi.fn(),
  setControllers: vi.fn(),
  remove: vi.fn(),
  invite: vi.fn(),
  inviteByEmail: vi.fn(),
  personalSheet: vi.fn(),
  campaignSheet: vi.fn(),
  liveSummary: null as LiveCampaignSummaryDto | null,
  queryData: vi.fn<(queryKey: unknown[]) => unknown>(() => undefined),
  portrait: vi.fn()
}))
vi.mock('convex/react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('convex/react')>()),
  usePaginatedQuery: (...args: unknown[]) => {
    mocks.paginatedQuery(...args)
    return mocks.page
  },
  useMutation: (reference: Parameters<typeof getFunctionName>[0]) => {
    switch (getFunctionName(reference)) {
      case getFunctionName(convexApi.campaigns.assignments.assign):
        return mocks.assign
      case getFunctionName(convexApi.campaigns.assignments.unassign):
        return mocks.unassign
      case getFunctionName(convexApi.campaigns.assignments.setActive):
        return mocks.setActive
      case getFunctionName(convexApi.campaigns.activeCharacterRequests.cancel):
        return mocks.cancelRequest
      case getFunctionName(convexApi.campaigns.activeCharacterRequests.approve):
        return mocks.approveRequest
      case getFunctionName(convexApi.campaigns.activeCharacterRequests.decline):
        return mocks.declineRequest
      case getFunctionName(convexApi.campaigns.characterControllers.setControllers):
        return mocks.setControllers
      case getFunctionName(convexApi.campaigns.membershipDeparture.removeMember):
        return mocks.remove
      case getFunctionName(convexApi.social.invitations.create):
        return mocks.invite
      case getFunctionName(convexApi.social.invitations.createForEmail):
        return mocks.inviteByEmail
      default:
        throw new Error('Unexpected mutation')
    }
  }
}))
vi.mock('@tanstack/react-query', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@tanstack/react-query')>()),
  useQueries: ({ queries }: { queries: { queryKey: unknown[] }[] }) =>
    queries.map((query) => ({ data: mocks.queryData(query.queryKey) })),
  useQuery: (query: { queryKey: unknown[]; enabled?: boolean }) => ({
    data: query.enabled === false ? undefined : mocks.queryData(query.queryKey)
  })
}))
vi.mock('#app/data/campaigns/queries', async (importOriginal) => ({
  ...(await importOriginal<typeof import('#app/data/campaigns/queries')>()),
  getCampaignActiveCharacterRequests: (campaignId: string) => ({
    queryKey: [names.requests, { campaignId }]
  }),
  getMyCampaignActiveCharacterRequest: (campaignId: string) => ({
    queryKey: [names.myRequest, { campaignId }]
  })
}))
vi.mock('@convex-dev/react-query', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@convex-dev/react-query')>()),
  convexQuery: (reference: Parameters<typeof getFunctionName>[0], args: unknown) => {
    mocks.campaignSheet(reference, args)
    return { queryKey: [getFunctionName(reference), args] }
  }
}))
vi.mock('#app/data/characters/queries', () => ({
  useGetCharacterList: () => mocks.characters,
  getCharacterSheetSlice: (id: string, slice: string, campaignId: string) => {
    const args = { id, slice, campaignId }
    mocks.campaignSheet(convexApi.characters.sheetSlices.get, args)
    return { queryKey: [names.sheetSlice, args] }
  }
}))
vi.mock('#app/data/media', () => ({
  useMediaImage: (target: { lookup: unknown }) => {
    mocks.portrait(target.lookup)
    return { data: null }
  }
}))
vi.mock('../vtt/useCampaignLiveSummary', () => ({
  useCampaignLiveSummary: () => mocks.liveSummary
}))
vi.mock('#domains/characters/sheet/core/CharacterSheetView', () => ({
  CharacterSheetView: () => null
}))

const onLeave = vi.fn()
const campaign = createCampaignDetail()

const convexQueryNames = () =>
  mocks.campaignSheet.mock.calls.map(([reference]) =>
    getFunctionName(reference as Parameters<typeof getFunctionName>[0])
  )

const playerId = '22222222-2222-4222-8222-222222222222'
const accessStartedAt = '2026-09-02T00:00:00.000Z'
const playerMembership = {
  userId: playerId,
  username: 'aria',
  role: 'PLAYER' as const,
  accessStartedAt,
  acceptedAt: accessStartedAt,
  activeCharacter: null,
  benchedCharacters: [] as CampaignDetailDto['memberships'][number]['benchedCharacters'],
  characterControllerUserIds: [] as string[]
}
const playerCampaign = createCampaignDetail({ role: 'PLAYER', memberships: [playerMembership] })

describe('CampaignParty native transport', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.queryData.mockImplementation(() => undefined)
    mocks.liveSummary = null
    mocks.page.results = []
    mocks.page.status = 'Exhausted'
    mocks.characters.isLoading = false
    mocks.assign.mockResolvedValue({ ok: true })
    mocks.unassign.mockResolvedValue({ ok: true })
    mocks.setActive.mockResolvedValue({ status: 'SWITCHED' })
    mocks.cancelRequest.mockResolvedValue(null)
    mocks.approveRequest.mockResolvedValue(null)
    mocks.declineRequest.mockResolvedValue(null)
    mocks.setControllers.mockResolvedValue({ ok: true })
    mocks.uuid.mockReturnValue('77777777-7777-4777-8777-777777777777')
    vi.spyOn(crypto, 'randomUUID').mockImplementation(mocks.uuid)
  })
  afterEach(() => vi.restoreAllMocks())

  it('loads the Campaign catalogue only while the Character picker is open', async () => {
    const user = userEvent.setup()
    renderWithAppProviders(
      <CampaignParty onLeave={onLeave} campaign={playerCampaign} currentUserId={playerId} />
    )

    expect(mocks.paginatedQuery).toHaveBeenLastCalledWith(expect.anything(), 'skip', {
      initialNumItems: 8
    })
    await user.click(screen.getByRole('button', { name: 'Add Character' }))
    await waitFor(() =>
      expect(mocks.paginatedQuery).toHaveBeenLastCalledWith(
        expect.anything(),
        {},
        {
          initialNumItems: 8
        }
      )
    )
  })

  it('waits for both catalogues and excludes a Character assigned on a later Campaign page', async () => {
    const user = userEvent.setup()
    mocks.page.status = 'CanLoadMore'
    const view = renderWithAppProviders(
      <CampaignParty
        onLeave={onLeave}
        campaign={playerCampaign}
        currentUserId={playerId}
        openCharacterPicker
      />
    )
    expect(screen.getByRole('button', { name: 'Add Character' })).toBeDisabled()
    expect(screen.queryByRole('button', { name: /Aria/ })).not.toBeInTheDocument()
    mocks.page.status = 'LoadingMore'
    view.rerender(
      <CampaignParty
        onLeave={onLeave}
        campaign={playerCampaign}
        currentUserId={playerId}
        openCharacterPicker
      />
    )
    mocks.page.results = [
      { id: 'another-campaign', activeCharacter: null, benchedCharacters: [{ id: 'character-1' }] }
    ]
    mocks.page.status = 'Exhausted'
    mocks.characters.isLoading = true
    view.rerender(
      <CampaignParty
        onLeave={onLeave}
        campaign={playerCampaign}
        currentUserId={playerId}
        openCharacterPicker
      />
    )
    expect(screen.getByRole('button', { name: 'Add Character' })).toBeDisabled()
    mocks.characters.isLoading = false
    view.rerender(
      <CampaignParty
        onLeave={onLeave}
        campaign={playerCampaign}
        currentUserId={playerId}
        openCharacterPicker
      />
    )
    expect(screen.getByRole('button', { name: 'Add Character' })).toBeEnabled()
    expect(screen.queryByRole('button', { name: /Aria/ })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Borin/ }))
    await waitFor(() =>
      expect(mocks.assign).toHaveBeenCalledWith({
        campaignId: campaign.id,
        characterId: 'character-2'
      })
    )
  })

  it('captures REMOVE authority at confirmation and replays the exact input after the membership disappears', async () => {
    const user = userEvent.setup()
    mocks.remove.mockRejectedValue(new Error('Departure acknowledgement unavailable.'))
    const initial: CampaignDetailDto = { ...campaign, memberships: [playerMembership] }
    const view = renderWithAppProviders(
      <CampaignParty onLeave={onLeave} campaign={initial} currentUserId={playerId} />
    )
    await user.click(screen.getByRole('button', { name: 'Remove player' }))
    expect(mocks.remove).not.toHaveBeenCalled()
    const confirmedEpoch = '2026-09-03T00:00:00.000Z'
    view.rerender(
      <CampaignParty
        onLeave={onLeave}
        campaign={{
          ...initial,
          version: 2,
          memberships: [{ ...playerMembership, accessStartedAt: confirmedEpoch }]
        }}
        currentUserId={playerId}
      />
    )
    await user.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Remove player' })
    )
    await waitFor(() => expect(mocks.remove).toHaveBeenCalledTimes(1))
    const expected = {
      campaignId: campaign.id,
      expectedCampaignVersion: 2,
      expectedMembershipAccessStartedAt: confirmedEpoch,
      commandId: '77777777-7777-4777-8777-777777777777',
      userId: playerId
    }
    expect(mocks.remove).toHaveBeenLastCalledWith(expected)
    const originalInput: unknown = mocks.remove.mock.calls[0]?.[0]
    view.rerender(
      <CampaignParty
        onLeave={onLeave}
        campaign={{ ...initial, version: 3, memberships: [] }}
        currentUserId={playerId}
      />
    )
    await waitFor(
      () => expect(screen.getByText('Departure acknowledgement unavailable.')).toBeInTheDocument(),
      { timeout: 2500 }
    )
    expect(mocks.remove).toHaveBeenCalledTimes(2)
    await user.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Remove player' })
    )
    await waitFor(() => expect(mocks.remove).toHaveBeenCalledTimes(4), {
      timeout: 2500
    })
    for (const [input] of mocks.remove.mock.calls) {
      expect(input).toBe(originalInput)
      expect(input).toEqual(expected)
    }
    expect(mocks.uuid).toHaveBeenCalledTimes(1)
  })

  it('hands the page the LEAVE input captured at confirmation instead of leaving from the roster', async () => {
    const user = userEvent.setup()
    const view = renderWithAppProviders(
      <CampaignParty onLeave={onLeave} campaign={playerCampaign} currentUserId={playerId} />
    )
    await user.click(screen.getByRole('button', { name: 'Leave Campaign' }))
    const confirmedEpoch = '2026-09-03T00:00:00.000Z'
    view.rerender(
      <CampaignParty
        onLeave={onLeave}
        campaign={{
          ...playerCampaign,
          version: 2,
          memberships: [{ ...playerMembership, accessStartedAt: confirmedEpoch }]
        }}
        currentUserId={playerId}
      />
    )
    await user.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Leave Campaign' })
    )
    expect(onLeave).toHaveBeenCalledTimes(1)
    expect(onLeave).toHaveBeenCalledWith({
      campaignId: campaign.id,
      expectedCampaignVersion: 2,
      expectedMembershipAccessStartedAt: confirmedEpoch,
      commandId: '77777777-7777-4777-8777-777777777777'
    })
    expect(mocks.uuid).toHaveBeenCalledTimes(1)
  })

  it('forwards Player unassignment once and displays the native refusal', async () => {
    const user = userEvent.setup()
    const character = {
      id: 'character-1',
      publicId: 'aria',
      label: 'Aria',
      systemId: campaign.gameSystemId
    }
    mocks.unassign.mockRejectedValue(new Error('Archived Campaigns are read-only.'))
    renderWithAppProviders(
      <CampaignParty
        onLeave={onLeave}
        campaign={{
          ...playerCampaign,
          memberships: [{ ...playerMembership, activeCharacter: character }]
        }}
        currentUserId={playerId}
      />
    )
    await user.click(screen.getByRole('button', { name: 'Remove Character' }))
    await waitFor(() =>
      expect(screen.getByText('Archived Campaigns are read-only.')).toBeInTheDocument()
    )
    expect(mocks.unassign).toHaveBeenCalledTimes(1)
    expect(mocks.unassign).toHaveBeenCalledWith({
      campaignId: campaign.id,
      characterId: character.id
    })
  })

  it('uses the private Campaign Sheet endpoint for GM roster inspection', () => {
    const character = {
      id: 'character-1',
      publicId: 'aria',
      label: 'Aria',
      systemId: campaign.gameSystemId
    }
    renderWithAppProviders(
      <CampaignParty
        onLeave={onLeave}
        campaign={{
          ...campaign,
          memberships: [{ ...playerMembership, activeCharacter: character }]
        }}
        currentUserId='owner-1'
      />
    )
    expect(mocks.campaignSheet).toHaveBeenCalledWith(convexApi.characters.sheetSlices.get, {
      campaignId: campaign.id,
      id: character.id,
      slice: 'COMMON'
    })
    expect(mocks.personalSheet).not.toHaveBeenCalled()
  })

  it('uses campaign-scoped common reads for Player roster views', () => {
    const character = {
      id: 'character-1',
      publicId: 'aria',
      label: 'Aria',
      systemId: campaign.gameSystemId
    }
    renderWithAppProviders(
      <CampaignParty
        onLeave={onLeave}
        campaign={{
          ...playerCampaign,
          memberships: [{ ...playerMembership, activeCharacter: character }]
        }}
        currentUserId={playerId}
      />
    )
    expect(mocks.campaignSheet).toHaveBeenCalledWith(convexApi.characters.sheetSlices.get, {
      id: character.id,
      slice: 'COMMON',
      campaignId: campaign.id
    })
    expect(convexQueryNames()).toEqual([names.basics, names.sheetSlice])
  })

  it.each([true, false])(
    'shows another player only roster basics, with View Sheet only when Party can view is %s',
    (sheetVisible) => {
      const own = {
        id: 'character-1',
        publicId: 'aria',
        label: 'Aria',
        systemId: campaign.gameSystemId
      }
      const other = {
        id: 'character-2',
        publicId: 'borin',
        label: 'Borin',
        systemId: campaign.gameSystemId
      }
      mocks.queryData.mockImplementation(([name, args]) =>
        name === names.basics && (args as { characterId: string }).characterId === other.id
          ? {
              characterId: other.id,
              label: 'Borin',
              classSummary: 'Cleric 3',
              totalLevel: 3,
              sheetVisible
            }
          : undefined
      )
      renderWithAppProviders(
        <CampaignParty
          onLeave={onLeave}
          campaign={{
            ...playerCampaign,
            memberships: [
              { ...playerMembership, activeCharacter: own },
              {
                ...playerMembership,
                userId: '33333333-3333-4333-8333-333333333333',
                username: 'borin',
                activeCharacter: other
              }
            ]
          }}
          currentUserId={playerId}
        />
      )
      // Roster basics for everyone; another player's full Sheet query waits for View Sheet.
      expect(convexQueryNames()).toEqual([
        names.basics,
        names.basics,
        names.sheetSlice,
        names.sheetSlice
      ])
      // Portraits use the Campaign-scoped read, which only covers Characters assigned here.
      for (const character of [own, other])
        expect(mocks.portrait).toHaveBeenCalledWith({
          type: 'CHARACTER_PORTRAIT',
          characterId: character.id,
          campaignId: campaign.id
        })
      const card = screen.getByText('Borin').closest('article')!
      expect(within(card).getByText('Cleric 3 · Level 3')).toBeInTheDocument()
      expect(within(card).queryByText(/HP/)).not.toBeInTheDocument()
      expect(within(card).queryByRole('button', { name: 'View Sheet' }) !== null).toBe(sheetVisible)
    }
  )

  it('shows the room hit points on the own card only, and Convex when the room omits them', () => {
    const own = {
      id: 'character-1',
      publicId: 'aria',
      label: 'Aria',
      systemId: campaign.gameSystemId
    }
    const other = {
      id: 'character-2',
      publicId: 'borin',
      label: 'Borin',
      systemId: campaign.gameSystemId
    }
    mocks.queryData.mockImplementation(([name, args]) => {
      const { characterId } = args as { characterId?: string }
      if (name === names.basics)
        return {
          characterId,
          label: 'x',
          classSummary: 'Cleric 3',
          totalLevel: 3,
          sheetVisible: true
        }
      if (name === names.sheetSlice)
        return { overview: { currentHitPoints: 14, maxHitPoints: 20, armorClass: 15 } }
      return undefined
    })
    const campaignWithBoth = {
      ...playerCampaign,
      memberships: [
        { ...playerMembership, activeCharacter: own },
        {
          ...playerMembership,
          userId: '33333333-3333-4333-8333-333333333333',
          username: 'borin',
          activeCharacter: other
        }
      ]
    }
    const view = renderWithAppProviders(
      <CampaignParty onLeave={onLeave} campaign={campaignWithBoth} currentUserId={playerId} />
    )
    expect(within(screen.getByText('Aria').closest('article')!).getByText('HP 14/20')).toBeVisible()

    mocks.liveSummary = {
      characters: [
        {
          characterId: own.id,
          currentHitPoints: 4,
          maxHitPoints: 20,
          tempHitPoints: 0,
          conditions: []
        },
        {
          characterId: other.id,
          currentHitPoints: 1,
          maxHitPoints: 9,
          tempHitPoints: 0,
          conditions: []
        }
      ],
      encounter: null
    }
    view.rerender(
      <CampaignParty onLeave={onLeave} campaign={campaignWithBoth} currentUserId={playerId} />
    )
    expect(within(screen.getByText('Aria').closest('article')!).getByText('HP 4/20')).toBeVisible()
    expect(
      within(screen.getByText('Borin').closest('article')!).queryByText(/HP/)
    ).not.toBeInTheDocument()
  })

  it('lists the GM on the roster only while they play their own Character (CAMPAIGN-7)', async () => {
    const user = userEvent.setup()
    const gmId = 'owner-1'
    const gmMembership = {
      ...playerMembership,
      userId: gmId,
      username: 'gamemaster',
      role: 'OWNER' as const
    }
    const bram = {
      id: 'character-3',
      publicId: 'bram',
      label: 'Bram',
      systemId: campaign.gameSystemId
    }
    const view = renderWithAppProviders(
      <CampaignParty
        onLeave={onLeave}
        campaign={{ ...campaign, memberships: [gmMembership, playerMembership] }}
        currentUserId={gmId}
      />
    )
    expect(screen.queryByText('@gamemaster')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Add Character' })).toBeEnabled()

    view.rerender(
      <CampaignParty
        onLeave={onLeave}
        campaign={{
          ...campaign,
          memberships: [{ ...gmMembership, activeCharacter: bram }, playerMembership]
        }}
        currentUserId={gmId}
      />
    )
    const card = screen.getByText('Bram').closest('article')!
    expect(within(card).getByText('@gamemaster')).toBeVisible()
    expect(within(card).getByText('GM')).toBeVisible()
    expect(within(card).queryByRole('button', { name: 'Remove player' })).not.toBeInTheDocument()
    expect(within(card).queryByRole('button', { name: 'Unassign' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Add Character' })).toBeEnabled()
    await user.click(within(card).getByRole('button', { name: 'Remove Character' }))
    await waitFor(() =>
      expect(mocks.unassign).toHaveBeenCalledWith({ campaignId: campaign.id, characterId: bram.id })
    )
  })

  it('marks a benched Character active from its own roster card (D236)', async () => {
    const user = userEvent.setup()
    const aria = {
      id: 'character-1',
      publicId: 'aria',
      label: 'Aria',
      systemId: campaign.gameSystemId
    }
    const borin = {
      id: 'character-2',
      publicId: 'borin',
      label: 'Borin',
      systemId: campaign.gameSystemId
    }
    renderWithAppProviders(
      <CampaignParty
        onLeave={onLeave}
        campaign={{
          ...playerCampaign,
          memberships: [{ ...playerMembership, activeCharacter: aria, benchedCharacters: [borin] }]
        }}
        currentUserId={playerId}
      />
    )
    const active = screen.getByText('Aria').closest('article')!
    expect(within(active).getByText('Active')).toBeVisible()
    expect(within(active).queryByRole('button', { name: 'Mark active' })).not.toBeInTheDocument()
    const benched = screen.getByText('Borin').closest('article')!
    expect(within(benched).getByText('Benched')).toBeVisible()
    await user.click(within(benched).getByRole('button', { name: 'Mark active' }))
    await waitFor(() =>
      expect(mocks.setActive).toHaveBeenCalledWith({
        campaignId: campaign.id,
        characterId: borin.id
      })
    )
  })

  describe('a swap requested while the Active Character fights (D236)', () => {
    const aria = {
      id: 'character-1',
      publicId: 'aria',
      label: 'Aria',
      systemId: campaign.gameSystemId
    }
    const borin = {
      id: 'character-2',
      publicId: 'borin',
      label: 'Borin',
      systemId: campaign.gameSystemId
    }
    const request = {
      id: '88888888-8888-4888-8888-888888888888',
      campaignId: campaign.id,
      userId: playerId,
      fromCharacterId: aria.id,
      fromCharacterName: 'Aria',
      toCharacterId: borin.id,
      toCharacterName: 'Borin',
      encounterId: '99999999-9999-4999-8999-999999999999',
      requestedAt: '2026-09-04T00:00:00.000Z'
    }
    const memberships = [{ ...playerMembership, activeCharacter: aria, benchedCharacters: [borin] }]

    it('shows the player the waiting request with Cancel instead of Mark active', async () => {
      const user = userEvent.setup()
      mocks.queryData.mockImplementation(([name]) =>
        name === names.myRequest ? request : undefined
      )
      renderWithAppProviders(
        <CampaignParty
          onLeave={onLeave}
          campaign={{ ...playerCampaign, memberships }}
          currentUserId={playerId}
        />
      )
      const benched = screen.getByText('Borin').closest('article')!
      expect(within(benched).getByText('Requested, waiting for the GM')).toBeVisible()
      expect(within(benched).queryByRole('button', { name: 'Mark active' })).not.toBeInTheDocument()
      await user.click(within(benched).getByRole('button', { name: 'Cancel request' }))
      await waitFor(() =>
        expect(mocks.cancelRequest).toHaveBeenCalledWith({ campaignId: campaign.id })
      )
    })

    it.each([
      ['Approve', 'approveRequest'],
      ['Decline', 'declineRequest']
    ] as const)('lets the GM %s it on the requested Character card', async (label, mock) => {
      const user = userEvent.setup()
      mocks.queryData.mockImplementation(([name]) =>
        name === names.requests ? [request] : undefined
      )
      renderWithAppProviders(
        <CampaignParty
          onLeave={onLeave}
          campaign={{ ...campaign, memberships }}
          currentUserId='owner-1'
        />
      )
      const active = screen.getByText('Aria').closest('article')!
      expect(within(active).queryByRole('button', { name: label })).not.toBeInTheDocument()
      const benched = screen.getByText('Borin').closest('article')!
      expect(within(benched).getByText('Swap Aria for Borin?')).toBeVisible()
      await user.click(within(benched).getByRole('button', { name: label }))
      await waitFor(() =>
        expect(mocks[mock]).toHaveBeenCalledWith({
          campaignId: campaign.id,
          requestId: request.id
        })
      )
    })
  })

  it('lets only the GM grant and revoke control of an assigned Character (SCENE-5.1)', async () => {
    const user = userEvent.setup()
    const aria = {
      id: 'character-1',
      publicId: 'aria',
      label: 'Aria',
      systemId: campaign.gameSystemId
    }
    const borinId = '33333333-3333-4333-8333-333333333333'
    const memberships = [
      { ...playerMembership, activeCharacter: aria, characterControllerUserIds: [] },
      { ...playerMembership, userId: borinId, username: 'borin' }
    ]
    const view = renderWithAppProviders(
      <CampaignParty
        onLeave={onLeave}
        campaign={{ ...playerCampaign, memberships }}
        currentUserId={playerId}
      />
    )
    expect(screen.queryByLabelText(/Who else controls/)).not.toBeInTheDocument()

    view.rerender(
      <CampaignParty
        onLeave={onLeave}
        campaign={{ ...campaign, memberships }}
        currentUserId='owner-1'
      />
    )
    // The assigned player is never offered, only the other players.
    await user.click(screen.getByLabelText('Who else controls Aria'))
    expect(screen.queryByRole('option', { name: 'aria' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('option', { name: 'borin' }))
    await waitFor(() =>
      expect(mocks.setControllers).toHaveBeenCalledWith({
        campaignId: campaign.id,
        characterId: aria.id,
        controllerUserIds: [borinId]
      })
    )
  })
})

describe('CampaignParty invitations (SOCIAL-1.6)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.queryData.mockImplementation(() => undefined)
    mocks.invite.mockResolvedValue({})
  })

  it('sizes Invite player like the Add Character button beside it (CAMPAIGN-9.1)', () => {
    renderWithAppProviders(
      <CampaignParty onLeave={onLeave} campaign={campaign} currentUserId='owner-1' />
    )
    const addCharacter = screen.getByRole('button', { name: 'Add Character' })
    expect(screen.getByRole('button', { name: 'Invite player' })).toHaveAttribute(
      'data-size',
      addCharacter.getAttribute('data-size')
    )
  })

  it('lets the GM invite a player by username straight into this Campaign', async () => {
    const user = userEvent.setup()
    renderWithAppProviders(
      <CampaignParty onLeave={onLeave} campaign={campaign} currentUserId='owner-1' />
    )
    await user.click(screen.getByRole('button', { name: 'Invite player' }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText(`Invite to ${campaign.name}`)).toBeVisible()
    await user.type(within(dialog).getByRole('textbox', { name: 'Email or username' }), 'Borin')
    await user.click(within(dialog).getByRole('button', { name: 'Send invitation' }))
    await waitFor(() =>
      expect(mocks.invite).toHaveBeenCalledWith({
        target: { kind: 'CAMPAIGN', campaignId: campaign.id },
        username: 'Borin'
      })
    )
  })

  it.each([
    ['a player', playerCampaign],
    ['an archived Campaign', createCampaignDetail({ status: 'ARCHIVED' })]
  ])('offers no invitation to %s', (_case, shown) => {
    renderWithAppProviders(
      <CampaignParty onLeave={onLeave} campaign={shown} currentUserId={playerId} />
    )
    expect(screen.queryByRole('button', { name: 'Invite player' })).not.toBeInTheDocument()
  })
})

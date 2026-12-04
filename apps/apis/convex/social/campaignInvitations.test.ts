import { makeFunctionReference } from 'convex/server'
import { describe, expect, it, vi } from 'vitest'
import type { z } from 'zod'
import type {
  CampaignDetailDto,
  CampaignInviteDto,
  CreateCampaignInviteInput,
  campaignInviteVersionInputSchema,
  createCampaignEmailInviteInputSchema
} from '@artificer-toolkit/schema/api/campaignCore'
import { ENTITLEMENT_LIMITS } from '@artificer-toolkit/shared/account/entitlements'
import { fixture } from '../../tests/fixtures/socialWriters'
import { api } from '../_generated/api'

const invite = makeFunctionReference<'mutation', CreateCampaignInviteInput, CampaignInviteDto>(
  'social/invitations:create'
)
const inviteByEmail = makeFunctionReference<
  'mutation',
  z.input<typeof createCampaignEmailInviteInputSchema>,
  null
>('social/invitations:createForEmail')
const accept = makeFunctionReference<
  'mutation',
  z.input<typeof campaignInviteVersionInputSchema>,
  CampaignDetailDto
>('social/invitations:accept')

type Base = Awaited<ReturnType<typeof fixture>>

const campaignTarget = (base: Base) => ({
  kind: 'CAMPAIGN' as const,
  campaignId: base.campaign.id
})

async function closeListing(base: Base) {
  await base.t.run(async (ctx) => {
    const listing = await ctx.db
      .query('socialListings')
      .withIndex('by_publicId', (q) => q.eq('id', base.listing.listingPublicId))
      .unique()
    if (!listing) throw new Error('Missing listing.')
    await ctx.db.patch(listing._id, { status: 'CLOSED' })
  })
}

async function block(base: Base, hostBlocksPlayer: boolean) {
  await base.t.run(async (ctx) => {
    const host = await ctx.db
      .query('socialProfiles')
      .withIndex('by_userId', (q) => q.eq('userId', base.owner.userId))
      .unique()
    const player = await ctx.db
      .query('socialProfiles')
      .withIndex('by_userId', (q) => q.eq('userId', base.other.userId))
      .unique()
    if (!host || !player) throw new Error('Missing profiles.')
    await ctx.db.insert('socialBlocks', {
      blockerProfileId: hostBlocksPlayer ? host.id : player.id,
      blockedProfileId: hostBlocksPlayer ? player.id : host.id,
      createdAt: new Date().toISOString()
    })
  })
}

describe('Campaign invitations without a hosting listing (SOCIAL-1.6)', () => {
  it('invites by username from the Campaign, and acceptance seats the player in the Party', async () => {
    const base = await fixture()
    // A closed listing must not stand between the GM and their own Campaign.
    await closeListing(base)
    const invitation = await base.owner.caller.mutation(invite, {
      target: campaignTarget(base),
      username: ' admissionplayer '
    })
    expect(invitation).toMatchObject({
      listingPublicId: null,
      listingTitle: base.campaign.name,
      hostUsername: 'AdmissionHost',
      recipientUsername: 'AdmissionPlayer',
      status: 'PENDING'
    })
    const stored = (await base.snapshot()).invitations
    expect(stored).toEqual([
      expect.objectContaining({
        id: invitation.invitePublicId,
        campaignId: base.campaign.id,
        listingId: null,
        listingVersion: null,
        recipientUserId: base.other.userId
      })
    ])
    expect(stored[0]).not.toHaveProperty('listingGeneration')
    expect(
      await base.other.caller.query(api.social.admissionLists.listReceivedInvitations, {
        group: 'PENDING',
        paginationOpts: { cursor: null, numItems: 10 },
        asOf: new Date().toISOString()
      })
    ).toMatchObject({
      page: [{ invitePublicId: invitation.invitePublicId, listingPublicId: null }]
    })

    const joined = await base.other.caller.mutation(accept, {
      invitePublicId: invitation.invitePublicId,
      expectedVersion: invitation.version
    })
    expect(joined).toMatchObject({ id: base.campaign.id, role: 'PLAYER', playerCount: 1 })
    const after = await base.snapshot()
    expect(after.invitations).toEqual([expect.objectContaining({ status: 'ACCEPTED' })])
    expect(after.memberships.filter((member) => member.role === 'PLAYER')).toEqual([
      expect.objectContaining({ userId: base.other.userId, status: 'ACTIVE', leftAt: null })
    ])
    expect(after.notifications).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          workflowKey: 'social-invitation-decided',
          status: 'PENDING',
          data: expect.objectContaining({
            listingPublicId: null,
            campaignPublicId: base.campaign.publicId,
            decision: 'ACCEPTED'
          })
        })
      ])
    )
    const roster = await base.owner.caller.query(api.campaigns.queries.get, {
      id: base.campaign.id
    })
    expect(roster.memberships).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ userId: base.other.userId, role: 'PLAYER' })
      ])
    )
  })

  it('keeps one pending invitation per player and Campaign across listing and Campaign invites', async () => {
    const base = await fixture()
    await base.owner.caller.mutation(invite, {
      target: {
        kind: 'LISTING',
        listingPublicId: base.listing.listingPublicId,
        expectedListingVersion: base.listing.version
      },
      username: 'AdmissionPlayer'
    })
    const before = await base.snapshot()
    await expect(
      base.owner.caller.mutation(invite, {
        target: campaignTarget(base),
        username: 'AdmissionPlayer'
      })
    ).rejects.toThrow('already has a pending invitation')
    expect(await base.snapshot()).toEqual(before)
  })

  it('refuses a Campaign the actor does not own, and one that is not active', async () => {
    const base = await fixture()
    const before = await base.snapshot()
    await expect(
      base.other.caller.mutation(invite, {
        target: campaignTarget(base),
        username: 'AdmissionHost'
      })
    ).rejects.toThrow('Campaign not found.')
    await expect(
      base.other.caller.mutation(inviteByEmail, {
        target: campaignTarget(base),
        email: 'someone@example.invalid'
      })
    ).rejects.toThrow('Campaign not found.')
    expect(await base.snapshot()).toEqual(before)
    await base.t.run(async (ctx) => {
      const campaign = await ctx.db
        .query('campaigns')
        .withIndex('by_publicId', (q) => q.eq('id', base.campaign.id))
        .unique()
      if (!campaign) throw new Error('Missing Campaign.')
      await ctx.db.patch(campaign._id, { status: 'ARCHIVED' })
    })
    const archived = await base.snapshot()
    await expect(
      base.owner.caller.mutation(invite, {
        target: campaignTarget(base),
        username: 'AdmissionPlayer'
      })
    ).rejects.toThrow('Only an active Campaign can invite players.')
    expect(await base.snapshot()).toEqual(archived)
  })

  it('takes capacity from the account seat limit, at invite and at acceptance', async () => {
    const base = await fixture()
    const invitation = await base.owner.caller.mutation(invite, {
      target: campaignTarget(base),
      username: 'AdmissionPlayer'
    })
    await base.t.run(async (ctx) => {
      for (let index = 0; index < ENTITLEMENT_LIMITS.FREE.playerSeatsPerCampaign; index++)
        await ctx.db.insert('campaignMemberships', {
          campaignId: base.campaign.id,
          userId: crypto.randomUUID(),
          role: 'PLAYER',
          status: 'ACTIVE',
          accessStartedAt: base.campaign.createdAt,
          joinedAt: base.campaign.createdAt,
          leftAt: null
        })
    })
    await base.addActor('LateInvitee')
    const full = await base.snapshot()
    await expect(
      base.owner.caller.mutation(invite, { target: campaignTarget(base), username: 'LateInvitee' })
    ).rejects.toThrow('account player seat limit')
    await expect(
      base.other.caller.mutation(accept, {
        invitePublicId: invitation.invitePublicId,
        expectedVersion: invitation.version
      })
    ).rejects.toThrow('account player seat limit')
    expect(await base.snapshot()).toEqual(full)
  })

  it.each([true, false])(
    'refuses a blocked pair (host-blocks-player=%s) by username and stays silent by email',
    async (hostBlocksPlayer) => {
      const base = await fixture()
      await block(base, hostBlocksPlayer)
      const before = await base.snapshot()
      await expect(
        base.owner.caller.mutation(invite, {
          target: campaignTarget(base),
          username: 'AdmissionPlayer'
        })
      ).rejects.toThrow('Social admission is unavailable.')
      // Email answers the same whatever the address holds, so the host learns nothing.
      await expect(
        base.owner.caller.mutation(inviteByEmail, {
          target: campaignTarget(base),
          email: 'AdmissionPlayer@example.invalid'
        })
      ).resolves.toBeNull()
      const after = await base.snapshot()
      expect(after.invitations).toEqual(before.invitations)
      expect(after.memberships).toEqual(before.memberships)
    }
  )

  it('revokes a pending Campaign invitation when the pair blocks, and listing changes leave it alone', async () => {
    vi.useFakeTimers()
    try {
      const base = await fixture()
      const invitation = await base.owner.caller.mutation(invite, {
        target: campaignTarget(base),
        username: 'AdmissionPlayer'
      })
      await base.owner.caller.mutation(api.social.listings.close, {
        listingPublicId: base.listing.listingPublicId,
        expectedVersion: base.listing.version
      })
      await base.t.finishAllScheduledFunctions(vi.runAllTimers)
      expect((await base.snapshot()).invitations).toEqual([
        expect.objectContaining({ id: invitation.invitePublicId, status: 'PENDING' })
      ])
      const player = await base.t.run((ctx) =>
        ctx.db
          .query('socialProfiles')
          .withIndex('by_userId', (q) => q.eq('userId', base.other.userId))
          .unique()
      )
      if (!player) throw new Error('Missing player profile.')
      await base.owner.caller.mutation(api.social.blocks.create, { profilePublicId: player.id })
      await base.t.finishAllScheduledFunctions(vi.runAllTimers)
      const after = await base.snapshot()
      expect(after.invitations).toEqual([
        expect.objectContaining({ id: invitation.invitePublicId, status: 'REVOKED' })
      ])
      await expect(
        base.other.caller.mutation(accept, {
          invitePublicId: invitation.invitePublicId,
          expectedVersion: invitation.version
        })
      ).rejects.toThrow('unavailable')
      expect(after.memberships.filter((member) => member.role === 'PLAYER')).toEqual([])
    } finally {
      vi.useRealTimers()
    }
  })

  it('expires a pending Campaign invitation when the Campaign is archived', async () => {
    vi.useFakeTimers()
    try {
      const base = await fixture()
      const invitation = await base.owner.caller.mutation(invite, {
        target: campaignTarget(base),
        username: 'AdmissionPlayer'
      })
      await base.owner.caller.mutation(api.campaigns.archive.archive, {
        campaignId: base.campaign.id,
        expectedVersion: base.campaign.version
      })
      await base.t.finishAllScheduledFunctions(vi.runAllTimers)
      expect((await base.snapshot()).invitations).toEqual([
        expect.objectContaining({ id: invitation.invitePublicId, status: 'EXPIRED' })
      ])
    } finally {
      vi.useRealTimers()
    }
  })
})

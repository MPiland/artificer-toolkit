import { rejectDomain } from '@artificer-toolkit/encounter-persistence/domainRejections'
import { v } from 'convex/values'
import { zodToConvex, zodToConvexFields } from 'convex-helpers/server/zod4'
import {
  createCampaignInviteInputSchema,
  createCampaignEmailInviteInputSchema,
  campaignInviteVersionInputSchema,
  campaignInviteDtoSchema,
  campaignDetailDtoSchema,
  type CampaignInviteDto,
  type CampaignDetailDto
} from '@artificer-toolkit/schema/api/campaignCore'
import { campaignStoredEmailInviteSchema } from '@artificer-toolkit/schema/projections/campaignPersistence'
import { mutation } from '../lib/mutations'
import { components, internal } from '../_generated/api'
import { readCampaignDetail, requireCampaignAuthority } from '../campaigns/documents'
import { cancelNotification } from '../notifications/intents'
import { requireSocialViewer } from './visibility'
import { readProfile } from './profiles'
import { consumeSocialRateLimit } from '../lib/rateLimits'
import { readInvitation, presentInvitation, requireAdmissionPair } from './admissionDocuments'
import { acceptAdmission, notifyInvitationDecision } from './admission'
import {
  deliverInvitation,
  invitationEmailDigest,
  requireInvitableTarget
} from './invitationDelivery'

export const create = mutation({
  args: () => zodToConvexFields(createCampaignInviteInputSchema.shape),
  returns: () => zodToConvex(campaignInviteDtoSchema),
  handler: async (ctx, args): Promise<CampaignInviteDto> => {
    const actor = await requireSocialViewer(ctx)
    const input = createCampaignInviteInputSchema.parse(args)
    const { value, expiresAt, now } = await requireInvitableTarget(ctx, actor.userId, input)
    const user = await ctx.runQuery(components.betterAuth.adapter.findOne, {
      model: 'user',
      where: [{ field: 'username', value: input.username.trim().toLowerCase() }]
    })
    const account = user
      ? await ctx.db
          .query('userProfiles')
          .withIndex('by_authUserId', (q) => q.eq('authUserId', user._id))
          .unique()
      : null
    const recipient = account ? (await readProfile(ctx, account.userId))?.profile : null
    if (!recipient)
      rejectDomain(
        'SOCIAL_REFUSED',
        'No account has that username. Check the spelling, or invite them by email.'
      )
    await consumeSocialRateLimit(ctx, actor.userId, 'INVITE')
    const delivered = await deliverInvitation(ctx, value, recipient, {
      expiresAt,
      now,
      addressedByEmail: false
    })
    if (typeof delivered === 'string') rejectDomain('SOCIAL_REFUSED', delivered)
    return presentInvitation(ctx, { ...value, ...delivered }, true)
  }
})

/**
 * Invites by email address and answers the same way whatever the address holds, so the host never
 * learns whether it has an account (SOCIAL-1.12). An account receives the invitation in its inbox;
 * any other address waits for sign-up, and one with no account at all gets an account invitation.
 */
export const createForEmail = mutation({
  args: () => zodToConvexFields(createCampaignEmailInviteInputSchema.shape),
  returns: () => v.null(),
  handler: async (ctx, args): Promise<null> => {
    const actor = await requireSocialViewer(ctx)
    const input = createCampaignEmailInviteInputSchema.parse(args)
    const { value, expiresAt, now } = await requireInvitableTarget(ctx, actor.userId, input)
    await consumeSocialRateLimit(ctx, actor.userId, 'EMAIL_INVITE')
    const user = await ctx.runQuery(components.betterAuth.adapter.findOne, {
      model: 'user',
      where: [{ field: 'email', value: input.email }]
    })
    const account =
      user?.emailVerified === true
        ? await ctx.db
            .query('userProfiles')
            .withIndex('by_authUserId', (q) => q.eq('authUserId', user._id))
            .unique()
        : null
    const recipient = account ? (await readProfile(ctx, account.userId))?.profile : null
    if (recipient) {
      // A refusal here (already a member, blocked, already invited) stays private to the server.
      await deliverInvitation(ctx, value, recipient, { expiresAt, now, addressedByEmail: true })
      return null
    }
    const emailDigest = invitationEmailDigest(input.email)
    const waiting = await ctx.db
      .query('campaignEmailInvites')
      .withIndex('by_campaignId_emailDigest', (q) =>
        q.eq('campaignId', value.campaign.id).eq('emailDigest', emailDigest)
      )
      .unique()
    if (waiting)
      await ctx.db.patch(waiting._id, { expiresAt, listingId: value.listing?.id ?? null })
    else
      await ctx.db.insert(
        'campaignEmailInvites',
        campaignStoredEmailInviteSchema.parse({
          campaignId: value.campaign.id,
          listingId: value.listing?.id ?? null,
          createdBy: actor.userId,
          emailDigest,
          expiresAt,
          createdAt: now
        })
      )
    if (!user)
      await ctx.scheduler.runAfter(0, internal.authInvitationActions.issue, {
        email: input.email,
        expiresAt: Date.parse(expiresAt)
      })
    return null
  }
})

export const accept = mutation({
  args: () => zodToConvexFields(campaignInviteVersionInputSchema.shape),
  returns: () => zodToConvex(campaignDetailDtoSchema),
  handler: async (ctx, args): Promise<CampaignDetailDto> => {
    const actor = await requireSocialViewer(ctx)
    const input = campaignInviteVersionInputSchema.parse(args)
    const value = await acceptAdmission(ctx, actor, {
      kind: 'INVITATION',
      id: input.invitePublicId,
      expectedVersion: input.expectedVersion
    })
    return readCampaignDetail(
      ctx,
      await requireCampaignAuthority(ctx, value.campaign.id, actor.userId)
    )
  }
})

export const decline = mutation({
  args: () => zodToConvexFields(campaignInviteVersionInputSchema.shape),
  returns: () => zodToConvex(campaignInviteDtoSchema),
  handler: async (ctx, args): Promise<CampaignInviteDto> => {
    const actor = await requireSocialViewer(ctx)
    const input = campaignInviteVersionInputSchema.parse(args)
    const value = await readInvitation(ctx, input.invitePublicId)
    if (value.recipient.userId !== actor.userId)
      rejectDomain('SOCIAL_REFUSED', 'Social invitation not found.')
    await requireAdmissionPair(ctx, value.host, value.recipient)
    const { invitation } = value
    if (invitation.status !== 'PENDING' || invitation.version !== input.expectedVersion)
      rejectDomain('SOCIAL_REFUSED', 'Social invitation version conflict.')
    if (Date.parse(invitation.expiresAt) <= Date.now())
      rejectDomain('SOCIAL_REFUSED', 'Social invitation has expired.')
    const now = new Date(Math.max(Date.now(), Date.parse(invitation.updatedAt) + 1)).toISOString()
    const updated = {
      ...invitation,
      status: 'DECLINED' as const,
      respondedAt: now,
      updatedAt: now,
      version: invitation.version + 1
    }
    await ctx.db.replace(value.rowId, updated)
    await notifyInvitationDecision(ctx, value, 'DECLINED', now)
    return presentInvitation(
      ctx,
      { ...value, invitation: updated },
      actor.contentPreference === 'MATURE'
    )
  }
})

export const revoke = mutation({
  args: () => zodToConvexFields(campaignInviteVersionInputSchema.shape),
  returns: () => v.null(),
  handler: async (ctx, args) => {
    const actor = await requireSocialViewer(ctx)
    const input = campaignInviteVersionInputSchema.parse(args)
    const value = await readInvitation(ctx, input.invitePublicId)
    if (value.campaign.ownerUserId !== actor.userId)
      rejectDomain('SOCIAL_REFUSED', 'Social invitation not found.')
    const { invitation } = value
    if (invitation.status !== 'PENDING' || invitation.version !== input.expectedVersion)
      rejectDomain('SOCIAL_REFUSED', 'Social invitation version conflict.')
    const now = new Date(Math.max(Date.now(), Date.parse(invitation.updatedAt) + 1)).toISOString()
    await ctx.db.replace(value.rowId, {
      ...invitation,
      status: 'REVOKED',
      revokedAt: now,
      updatedAt: now,
      version: invitation.version + 1
    })
    await cancelNotification(ctx, {
      recipientUserId: invitation.recipientUserId,
      sourcePublicId: invitation.id,
      workflowKey: 'social-invitation-received',
      occurredAt: now
    })
    return null
  }
})

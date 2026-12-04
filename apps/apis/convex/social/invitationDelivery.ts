import { rejectDomain } from '@artificer-toolkit/encounter-persistence/domainRejections'
import { campaignStoredInviteSchema } from '@artificer-toolkit/schema/projections/campaignPersistence'
import type { SocialStoredProfile } from '@artificer-toolkit/schema/projections/socialPersistence'
import { ENTITLEMENT_LIMITS } from '@artificer-toolkit/shared/account/entitlements'
import { sha256Hex } from '@artificer-toolkit/shared/sha256'
import type { CampaignInviteTarget } from '@artificer-toolkit/schema/api/campaignCore'
import type { MutationCtx } from '../_generated/server'
import { readActiveCampaignMembers } from '../campaigns/documents'
import { cancelNotification, enqueueNotification } from '../notifications/intents'
import {
  findAdmissionCampaign,
  findInvitationTarget,
  readAdmissionListing,
  type AdmissionTarget
} from './admissionDocuments'
import {
  invitationInvalidationPatch,
  invitationListing,
  readAdmissionInvalidation
} from './admissionInvalidation'
import { readBlockInvalidation } from './blockInvalidation'
import { expireInvitation } from './invitationExpiry'
import { readListingInvalidation } from './listingInvalidation'
import { readProfile } from './profiles'
import { hasSocialBlock, presentSocialProfile } from './visibility'

const MAX_EXPIRY_MS = 30 * 86_400_000

/** Invitations are addressed by the digest of the lowercased address, never the address itself. */
export function invitationEmailDigest(email: string) {
  return sha256Hex(email.trim().toLowerCase())
}

/** A listing invitation needs its listing open; a Campaign invitation only the active Campaign. */
function isInvitable({ listing, campaign }: AdmissionTarget, ownerUserId: string) {
  return (
    campaign.ownerUserId === ownerUserId &&
    campaign.status === 'ACTIVE' &&
    (listing === null || (listing.status === 'OPEN' && listing.moderationStatus === 'VISIBLE'))
  )
}

async function readInvitableTarget(
  ctx: MutationCtx,
  ownerUserId: string,
  target: CampaignInviteTarget
): Promise<AdmissionTarget> {
  if (target.kind === 'LISTING') {
    const value = await readAdmissionListing(ctx, target.listingPublicId)
    if (value.campaign.ownerUserId !== ownerUserId)
      rejectDomain('SOCIAL_REFUSED', 'Social listing not found.')
    if (value.listing.version !== target.expectedListingVersion || !isInvitable(value, ownerUserId))
      rejectDomain('SOCIAL_REFUSED', 'This Social listing is not available for invitations.')
    return value
  }
  const value = await findAdmissionCampaign(ctx, target.campaignId)
  if (!value || value.campaign.ownerUserId !== ownerUserId)
    rejectDomain('SOCIAL_REFUSED', 'Campaign not found.')
  if (!isInvitable(value, ownerUserId))
    rejectDomain('SOCIAL_REFUSED', 'Only an active Campaign can invite players.')
  return value
}

/**
 * The checks that do not depend on who is invited, so an email invitation can refuse them openly
 * without revealing anything about the address.
 */
export async function requireInvitableTarget(
  ctx: MutationCtx,
  ownerUserId: string,
  input: { target: CampaignInviteTarget; expiresAt?: string }
) {
  const value = await readInvitableTarget(ctx, ownerUserId, input.target)
  const [members, entitlement] = await Promise.all([
    readActiveCampaignMembers(ctx, value.campaign),
    ctx.db
      .query('accountEntitlements')
      .withIndex('by_userId', (q) => q.eq('userId', ownerUserId))
      .unique()
  ])
  const players = members.filter((member) => member.role === 'PLAYER').length
  if (value.listing && players >= value.listing.capacity)
    rejectDomain('SOCIAL_REFUSED', 'This table no longer has an available seat.')
  if (players >= ENTITLEMENT_LIMITS[entitlement?.tier ?? 'FREE'].playerSeatsPerCampaign)
    rejectDomain('SOCIAL_REFUSED', 'This Campaign has reached its account player seat limit.')
  const nowMs = Date.now()
  const expires = input.expiresAt ? Date.parse(input.expiresAt) : nowMs + 7 * 86_400_000
  if (!Number.isFinite(expires) || expires <= nowMs || expires > nowMs + MAX_EXPIRY_MS)
    rejectDomain('SOCIAL_REFUSED', 'Invite expiry must be within the next 30 days.')
  return {
    value,
    expiresAt: new Date(expires).toISOString(),
    now: new Date(nowMs).toISOString()
  }
}

/**
 * Puts a pending invitation in the recipient's inbox, or returns why it cannot. Username invites
 * show the reason to the host; email invites drop it so the host learns nothing about the address.
 */
export async function deliverInvitation(
  ctx: MutationCtx,
  value: AdmissionTarget,
  recipient: SocialStoredProfile,
  delivery: { expiresAt: string; now: string; addressedByEmail: boolean }
) {
  const { listing, campaign, host } = value
  if (recipient.userId === campaign.ownerUserId)
    return 'The Campaign owner cannot be admitted as a player.'
  const members = await readActiveCampaignMembers(ctx, campaign)
  if (members.some((member) => member.userId === recipient.userId))
    return 'This user is already a Campaign member.'
  if (
    host.status !== 'ACTIVE' ||
    recipient.status !== 'ACTIVE' ||
    (await hasSocialBlock(ctx, host.id, recipient.id))
  )
    return 'Social admission is unavailable.'
  const { invalidation } = await readBlockInvalidation(ctx, host, recipient)
  // One pending invitation per player and Campaign, whether a listing or the Campaign sent it.
  const existing = await ctx.db
    .query('campaignInvites')
    .withIndex('by_campaignId_recipientUserId_status', (q) =>
      q
        .eq('campaignId', campaign.id)
        .eq('recipientUserId', recipient.userId)
        .eq('status', 'PENDING')
    )
    .unique()
  if (existing) {
    const event = await readAdmissionInvalidation(
      ctx,
      host.userId,
      { userId: recipient.userId },
      existing.blockGeneration ?? 0,
      invitationListing(existing),
      existing
    )
    if (event) {
      await ctx.db.patch(existing._id, invitationInvalidationPatch(existing.version, event))
      await cancelNotification(ctx, {
        recipientUserId: existing.recipientUserId,
        sourcePublicId: existing.id,
        workflowKey: 'social-invitation-received',
        occurredAt: event.invalidatedAt
      })
    } else if (!(await expireInvitation(ctx, existing, delivery.now))) {
      // Naming the player shows the host an invitation they already sent by email; nothing new.
      if (!existing.addressedByEmail || delivery.addressedByEmail)
        return 'This user already has a pending invitation.'
      await ctx.db.patch(existing._id, { addressedByEmail: undefined })
      const { _id, _creationTime, ...stored } = existing
      const invitation = campaignStoredInviteSchema.parse({
        ...stored,
        addressedByEmail: undefined
      })
      return { rowId: _id, invitation, recipient }
    }
  }
  const listingInvalidation = listing ? await readListingInvalidation(ctx, listing.id, null) : null
  const invitation = campaignStoredInviteSchema.parse({
    id: crypto.randomUUID(),
    campaignId: campaign.id,
    listingId: listing?.id ?? null,
    createdBy: campaign.ownerUserId,
    recipientUserId: recipient.userId,
    recipientUsername: (await presentSocialProfile(ctx, recipient)).username,
    listingVersion: listing?.version ?? null,
    status: 'PENDING',
    expiresAt: delivery.expiresAt,
    respondedAt: null,
    revokedAt: null,
    expiredAt: null,
    blockGeneration: invalidation?.generation ?? 0,
    ...(listing ? { listingGeneration: listingInvalidation?.generation ?? 0 } : {}),
    ownerProfileGeneration: host.invalidationGeneration ?? 0,
    participantProfileGeneration: recipient.invalidationGeneration ?? 0,
    ...(delivery.addressedByEmail ? { addressedByEmail: true } : {}),
    version: 0,
    createdAt: delivery.now,
    updatedAt: delivery.now
  })
  const rowId = await ctx.db.insert('campaignInvites', invitation)
  await enqueueNotification(ctx, {
    recipientUserId: recipient.userId,
    data: {
      kind: 'SOCIAL_INVITATION_RECEIVED',
      sourcePublicId: invitation.id,
      listingPublicId: listing?.id ?? null,
      listingTitle: campaign.name,
      hostUsername: (await presentSocialProfile(ctx, host)).username,
      expiresAt: invitation.expiresAt,
      occurredAt: delivery.now
    }
  })
  return { rowId, invitation, recipient }
}

/**
 * Turns the email invitations waiting for a newly verified address into inbox invitations. Runs in
 * the account trigger, so the account, its profiles and these invitations commit together.
 */
export async function bindEmailInvitations(ctx: MutationCtx, userId: string, email: string) {
  const recipient = (await readProfile(ctx, userId))?.profile
  if (!recipient) return
  const now = new Date().toISOString()
  const waiting = await ctx.db
    .query('campaignEmailInvites')
    .withIndex('by_emailDigest', (q) => q.eq('emailDigest', invitationEmailDigest(email)))
    .take(100)
  for (const row of waiting) {
    await ctx.db.delete(row._id)
    if (Date.parse(row.expiresAt) <= Date.parse(now)) continue
    const value = await findInvitationTarget(ctx, row)
    if (!value || !isInvitable(value, row.createdBy)) continue
    await deliverInvitation(ctx, value, recipient, {
      expiresAt: row.expiresAt,
      now,
      addressedByEmail: true
    })
  }
}

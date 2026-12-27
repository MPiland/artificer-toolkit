import { rejectDomain } from '@artificer-toolkit/encounter-persistence/domainRejections'
import { v } from 'convex/values'
import { zodToConvex, zodToConvexFields } from 'convex-helpers/server/zod4'
import { publicProfileInputSchema } from '@artificer-toolkit/schema/api/account'
import {
  socialProfileDtoSchema,
  socialProfilePublicIdInputSchema,
  socialListingDtoSchema,
  socialListingPublicIdInputSchema,
  type SocialListingDto,
  type SocialProfileDto
} from '@artificer-toolkit/schema/api/socialHub'
import {
  socialStoredProfileSchema,
  socialStoredListingSchema
} from '@artificer-toolkit/schema/projections/socialPersistence'
import { query } from '../lib/queries'
import { readProfile } from './profiles'
import { presentListing, requireOwnedCampaign } from './listingDocuments'
import { readProfileVisibility, readViewableProfileByUsername } from '../lib/identity'
import { presentSocialProfile, readDiscoverableAccount, requireSocialViewer } from './visibility'
import { resolveListingSuspension } from './profileInvalidation'

export const getProfile = query({
  args: () => zodToConvexFields(socialProfilePublicIdInputSchema.shape),
  returns: () => zodToConvex(socialProfileDtoSchema),
  handler: async (ctx, args): Promise<SocialProfileDto> => {
    const viewer = await requireSocialViewer(ctx)
    const { profilePublicId } = socialProfilePublicIdInputSchema.parse(args)
    const row = await ctx.db
      .query('socialProfiles')
      .withIndex('by_publicId', (q) => q.eq('id', profilePublicId.toLowerCase()))
      .unique()
    if (!row) rejectDomain('SOCIAL_REFUSED', 'Social profile not found.')
    const { _id, _creationTime, ...stored } = row
    const profile = socialStoredProfileSchema.parse(stored)
    const account = await readDiscoverableAccount(ctx, viewer, profile)
    // Account PRIVATE wins over social participation; the owner still resolves their own (D211).
    if (
      !account ||
      (profile.userId !== viewer.userId && readProfileVisibility(account) !== 'PUBLIC')
    )
      rejectDomain('SOCIAL_REFUSED', 'Social profile not found.')
    return presentSocialProfile(ctx, profile)
  }
})

/**
 * The Social profile behind a profile page address, for reporting it. Follows that page's own
 * visibility, so a block does not hide it. Null for the viewer's own profile.
 */
export const getProfileByUsername = query({
  args: () => zodToConvexFields(publicProfileInputSchema.shape),
  returns: () => v.union(v.null(), zodToConvex(socialProfileDtoSchema)),
  handler: async (ctx, args): Promise<SocialProfileDto | null> => {
    const viewer = await requireSocialViewer(ctx)
    const viewable = await readViewableProfileByUsername(
      ctx,
      publicProfileInputSchema.parse(args).username
    )
    if (!viewable || viewable.profile.userId === viewer.userId) return null
    const social = await readProfile(ctx, viewable.profile.userId)
    return social
      ? socialProfileDtoSchema.parse({
          profilePublicId: social.profile.id,
          username: viewable.username
        })
      : null
  }
})

export const getListing = query({
  args: () => zodToConvexFields(socialListingPublicIdInputSchema.shape),
  returns: () => zodToConvex(socialListingDtoSchema),
  handler: async (ctx, args): Promise<SocialListingDto> => {
    const viewer = await requireSocialViewer(ctx)
    const { listingPublicId } = socialListingPublicIdInputSchema.parse(args)
    const row = await ctx.db
      .query('socialListings')
      .withIndex('by_publicId', (q) => q.eq('id', listingPublicId.toLowerCase()))
      .unique()
    if (!row) rejectDomain('SOCIAL_REFUSED', 'Social listing not found.')
    const { _id, _creationTime, ...stored } = row
    const listing = await resolveListingSuspension(ctx, socialStoredListingSchema.parse(stored))
    const host = (await readProfile(ctx, row.ownerUserId))?.profile
    if (!host || !(await readDiscoverableAccount(ctx, viewer, host)))
      rejectDomain('SOCIAL_REFUSED', 'Social listing not found.')
    const campaign = await requireOwnedCampaign(ctx, row.campaignId, row.ownerUserId)
    const owner = campaign.ownerUserId === viewer.userId
    if (
      !owner &&
      (listing.status !== 'OPEN' ||
        row.audience !== 'PUBLIC' ||
        row.moderationStatus !== 'VISIBLE' ||
        campaign.status !== 'ACTIVE')
    )
      rejectDomain('SOCIAL_REFUSED', 'Social listing not found.')
    return presentListing(
      ctx,
      listing,
      campaign,
      await presentSocialProfile(ctx, host),
      campaign.contentMaturity === 'MATURE' &&
        (owner || (viewer.contentPreference === 'MATURE' && viewer.adultAttestedAt !== null))
    )
  }
})

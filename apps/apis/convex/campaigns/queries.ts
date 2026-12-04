import { rejectDomain } from '@artificer-toolkit/encounter-persistence/domainRejections'
import { zodToConvex, zodToConvexFields } from 'convex-helpers/server/zod4'
import { v } from 'convex/values'
import {
  campaignContentUsageDtoSchema,
  campaignDetailDtoSchema,
  type CampaignContentUsageDto,
  type CampaignDetailDto
} from '@artificer-toolkit/schema/api/campaignCore'
import {
  campaignListInputSchema,
  campaignListPageSchema,
  campaignLookupInputSchema,
  type CampaignListPage
} from '@artificer-toolkit/schema/api/campaignList'
import {
  campaignLiveAuthorityDtoSchema,
  type CampaignLiveAuthorityDto
} from '@artificer-toolkit/schema/api/liveSessionState'
import { query } from '../lib/queries'
import { readLiveCampaignAuthority } from '../liveSessions/authorityGuard'
import { requireIdentity } from '../lib/identity'
import { readCampaignContentUsage } from './contentUsage'
import {
  presentCampaignSummary,
  readActiveCampaignMembers,
  readCampaignAttachedCharacters,
  readCampaignDetail,
  requireCampaignAuthority
} from './documents'
import { readCampaignRevision } from './revisions'

export const get = query({
  args: () => zodToConvexFields(campaignLookupInputSchema.shape),
  returns: () => zodToConvex(campaignDetailDtoSchema),
  handler: async (ctx, args): Promise<CampaignDetailDto> => {
    const { userId } = await requireIdentity(ctx)
    const { id } = campaignLookupInputSchema.parse(args)
    return readCampaignDetail(ctx, await requireCampaignAuthority(ctx, id, userId))
  }
})

export const settings = query({
  args: () => zodToConvexFields(campaignLookupInputSchema.shape),
  returns: () => zodToConvex(campaignDetailDtoSchema),
  handler: async (ctx, args): Promise<CampaignDetailDto> => {
    const { userId } = await requireIdentity(ctx)
    const { id } = campaignLookupInputSchema.parse(args)
    return readCampaignDetail(ctx, await requireCampaignAuthority(ctx, id, userId), true)
  }
})

export const contentUsage = query({
  args: () => zodToConvexFields(campaignLookupInputSchema.shape),
  returns: () => zodToConvex(campaignContentUsageDtoSchema),
  handler: async (ctx, args): Promise<CampaignContentUsageDto> => {
    const { userId } = await requireIdentity(ctx)
    const { id } = campaignLookupInputSchema.parse(args)
    const { campaign, membership } = await requireCampaignAuthority(ctx, id, userId)
    // Usage reveals the host's plan, so only the host sees it, beside the owner-only Settings.
    if (membership.role !== 'OWNER')
      rejectDomain('NOT_ALLOWED', 'Only the Campaign owner can view Campaign usage.')
    return readCampaignContentUsage(ctx.db, campaign)
  }
})

/** Any member: routes chat and rolls to the room, and dates the last checkpoint other pages show. */
export const liveAuthority = query({
  args: () => zodToConvexFields(campaignLookupInputSchema.shape),
  returns: () => v.union(v.null(), zodToConvex(campaignLiveAuthorityDtoSchema)),
  handler: async (ctx, args): Promise<CampaignLiveAuthorityDto | null> => {
    const { userId } = await requireIdentity(ctx)
    const { id } = campaignLookupInputSchema.parse(args)
    const { campaign } = await requireCampaignAuthority(ctx, id, userId)
    const authority = await readLiveCampaignAuthority(ctx, campaign.id)
    return authority
      ? campaignLiveAuthorityDtoSchema.parse({
          campaignId: campaign.id,
          epoch: authority.epoch,
          checkpointedAt: authority.checkpointedAt ?? null
        })
      : null
  }
})

export const list = query({
  args: () => zodToConvexFields(campaignListInputSchema.shape),
  returns: () => zodToConvex(campaignListPageSchema),
  handler: async (ctx, args): Promise<CampaignListPage> => {
    const { userId } = await requireIdentity(ctx)
    const { paginationOpts } = campaignListInputSchema.parse(args)
    const result = await ctx.db
      .query('campaignMemberships')
      .withIndex('by_userId_status_joinedAt', (q) => q.eq('userId', userId).eq('status', 'ACTIVE'))
      .order('desc')
      // Bound joins to assigned Character documents as well as the small membership rows.
      .paginate({ ...paginationOpts, maximumRowsRead: 8, maximumBytesRead: 1024 * 1024 })
    return campaignListPageSchema.parse({
      ...result,
      page: (
        await Promise.all(
          result.page.map(async (member) => {
            const [root, deletion] = await Promise.all([
              ctx.db
                .query('campaigns')
                .withIndex('by_publicId', (q) => q.eq('id', member.campaignId))
                .unique(),
              ctx.db
                .query('campaignDeletionJobs')
                .withIndex('by_campaignId', (q) => q.eq('campaignId', member.campaignId))
                .unique()
            ])
            if (!root || deletion) return null
            const { campaign, membership } = await requireCampaignAuthority(
              ctx,
              member.campaignId,
              userId
            )
            const [revision, members, characters] = await Promise.all([
              readCampaignRevision(ctx, campaign.id),
              readActiveCampaignMembers(ctx, campaign),
              readCampaignAttachedCharacters(ctx, campaign, membership)
            ])
            return presentCampaignSummary(campaign, revision, membership, members, characters)
          })
        )
      ).filter((campaign) => campaign !== null)
    })
  }
})

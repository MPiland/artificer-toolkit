import { zodToConvex, zodToConvexFields } from 'convex-helpers/server/zod4'
import type { z } from 'zod'
import {
  campaignContentShareDtoSchema,
  campaignContentRemovalReceiptDtoSchema,
  shareCampaignContentInputSchema,
  unshareCampaignContentInputSchema,
  type CampaignContentRemovalReceiptDto,
  type CampaignContentShareDto
} from '@artificer-toolkit/schema/api/campaignCore'
import { rejectDomain } from '@artificer-toolkit/encounter-persistence/domainRejections'
import {
  CAMPAIGN_CONTENT_SHARE_KEYS_LIMIT,
  campaignContentListInputSchema,
  campaignContentListPageSchema,
  campaignContentShareKeysInputSchema,
  campaignContentShareKeysSchema,
  type CampaignContentListPage,
  type CampaignContentShareKeys
} from '@artificer-toolkit/schema/api/campaignContentList'
import { query } from '../lib/queries'
import { mutation } from '../lib/mutations'
import { requireIdentity } from '../lib/identity'
import { requireCampaignAuthority } from './authority'
import { readCampaignSharedPublication } from './contentAccess'
import { presentCampaignContent } from './contentText'
import { internal } from '../_generated/api'

export const list = query({
  args: () => zodToConvexFields(campaignContentListInputSchema.shape),
  returns: () => zodToConvex(campaignContentListPageSchema),
  handler: async (ctx, args): Promise<CampaignContentListPage> => {
    const input = campaignContentListInputSchema.parse(args)
    const { userId } = await requireIdentity(ctx)
    const { campaign } = await requireCampaignAuthority(ctx, input.campaignId, userId)
    const result = await ctx.db
      .query('campaignContentShares')
      .withIndex('by_campaignId_subjectKind_subjectId', (q) => q.eq('campaignId', campaign.id))
      .paginate({ ...input.paginationOpts, maximumRowsRead: 4, maximumBytesRead: 1024 * 1024 })
    const page: CampaignContentShareDto[] = []
    for (const share of result.page) {
      const publication = await readCampaignSharedPublication(
        ctx,
        campaign,
        share.subjectKind,
        share.subjectId
      )
      if (!publication) continue
      page.push(
        campaignContentShareDtoSchema.parse({
          subjectKind: share.subjectKind,
          subjectId: share.subjectId,
          sharedBy: share.sharedBy,
          createdAt: share.createdAt,
          updatedAt: share.updatedAt,
          document: presentCampaignContent(campaign, share.subjectKind, publication.document)
        })
      )
    }
    return campaignContentListPageSchema.parse({ ...result, page })
  }
})

/** Every share key of one Campaign, so a checklist never shows a share on an unloaded page as unchecked. */
export const keys = query({
  args: () => zodToConvexFields(campaignContentShareKeysInputSchema.shape),
  returns: () => zodToConvex(campaignContentShareKeysSchema),
  handler: async (ctx, args): Promise<CampaignContentShareKeys> => {
    const input = campaignContentShareKeysInputSchema.parse(args)
    const { userId } = await requireIdentity(ctx)
    const { campaign } = await requireCampaignAuthority(ctx, input.campaignId, userId)
    const shares = await ctx.db
      .query('campaignContentShares')
      .withIndex('by_campaignId_subjectKind_subjectId', (q) => q.eq('campaignId', campaign.id))
      .take(CAMPAIGN_CONTENT_SHARE_KEYS_LIMIT + 1)
    if (shares.length > CAMPAIGN_CONTENT_SHARE_KEYS_LIMIT)
      rejectDomain('LIMIT_REACHED', 'This Campaign has more shared content than can be listed.')
    return campaignContentShareKeysSchema.parse(
      shares.map(({ subjectKind, subjectId, sharedBy }) => ({ subjectKind, subjectId, sharedBy }))
    )
  }
})

export const share = mutation({
  args: () => zodToConvexFields(shareCampaignContentInputSchema.shape),
  returns: () =>
    zodToConvex<z.core.$ZodType<CampaignContentShareDto>>(campaignContentShareDtoSchema),
  handler: async (ctx, args): Promise<CampaignContentShareDto> =>
    ctx.runMutation(
      internal.campaigns.contentShareCommands.share,
      shareCampaignContentInputSchema.parse(args)
    )
})

export const unshare = mutation({
  args: () => zodToConvexFields(unshareCampaignContentInputSchema.shape),
  returns: () => zodToConvex(campaignContentRemovalReceiptDtoSchema),
  handler: async (ctx, args): Promise<CampaignContentRemovalReceiptDto> => {
    const request = unshareCampaignContentInputSchema.parse(args)
    return ctx.runMutation(internal.campaigns.contentShareRemoval.unshare, request)
  }
})

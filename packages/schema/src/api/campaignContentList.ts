import { z, lazySchema } from '../zod.js'
import { campaignContentSharesDtoSchema, type CampaignContentShareDto } from './campaignCore.js'
import { authoredSubjectKindSchema } from '../projections/identity.js'
import { uuidSchema } from './campaignContractSchemas.js'
import {
  campaignListInputSchema,
  campaignListPageSchema,
  type CampaignListPage
} from './campaignList.js'

export const campaignContentListInputSchema = lazySchema(() =>
  z.extend(campaignListInputSchema, {
    campaignId: uuidSchema
  })
)
export type CampaignContentListPage = Omit<CampaignListPage, 'page'> & {
  page: CampaignContentShareDto[]
}
export const campaignContentListPageSchema: z.ZodMiniType<CampaignContentListPage> = lazySchema(
  () =>
    z.extend(campaignListPageSchema, {
      page: campaignContentSharesDtoSchema
    })
)
export type CampaignContentListInput = z.infer<typeof campaignContentListInputSchema>

/** The most share keys one Campaign read returns; a Campaign over it is refused, never cut short. */
export const CAMPAIGN_CONTENT_SHARE_KEYS_LIMIT = 500

export const campaignContentShareKeysInputSchema = lazySchema(() =>
  z.strictObject({ campaignId: uuidSchema })
)
/** Which content is shared and by whom, without the documents the paginated list presents. */
export const campaignContentShareKeysSchema = lazySchema(() =>
  z.array(
    z.strictObject({
      subjectKind: authoredSubjectKindSchema,
      subjectId: uuidSchema,
      sharedBy: uuidSchema
    })
  )
)
export type CampaignContentShareKeys = z.infer<typeof campaignContentShareKeysSchema>

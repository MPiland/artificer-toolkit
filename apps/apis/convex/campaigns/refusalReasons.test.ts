import { makeFunctionReference } from 'convex/server'
import { describe, expect, it } from 'vitest'
import type { z } from 'zod'
import type {
  CampaignDetailDto,
  CreateCampaignInput
} from '@artificer-toolkit/schema/api/campaignCore'
import type {
  CampaignNotebookSectionDto,
  createCampaignNotebookSectionInputSchema,
  updateCampaignNotebookSectionInputSchema,
  deleteCampaignNotebookSectionInputSchema
} from '@artificer-toolkit/schema/api/campaignSessions'
import { DOMAIN_REJECTION_MESSAGES } from '@artificer-toolkit/schema/api/domainRejections'
import { SRD_RULES_CATALOGUE } from '@artificer-toolkit/source-data/srd/catalogue.js'
import { srdSystemRecord } from '@artificer-toolkit/source-data/srd/vocabulary.js'
import { domainRejection } from '../../tests/fixtures/playerControl'
import { fixture } from '../../tests/fixtures/characters'

const createCampaign = makeFunctionReference<'mutation', CreateCampaignInput, CampaignDetailDto>(
  'campaigns/create:create'
)
const create = makeFunctionReference<
  'mutation',
  z.input<typeof createCampaignNotebookSectionInputSchema>,
  CampaignNotebookSectionDto
>('campaigns/notebooks:create')
const update = makeFunctionReference<
  'mutation',
  z.input<typeof updateCampaignNotebookSectionInputSchema>,
  CampaignNotebookSectionDto
>('campaigns/notebooks:update')
const remove = makeFunctionReference<
  'mutation',
  z.input<typeof deleteCampaignNotebookSectionInputSchema>,
  { ok: true }
>('campaigns/notebooks:remove')
const archive = makeFunctionReference<
  'mutation',
  { campaignId: string; expectedVersion: number },
  CampaignDetailDto
>('campaigns/archive:archive')

async function setup() {
  const base = await fixture()
  const campaign = await base.owner.caller.mutation(createCampaign, {
    name: 'Refusal test',
    format: 'ONGOING',
    toneTags: ['HEROIC'],
    contentMaturity: 'STANDARD',
    gameSystemId: srdSystemRecord.id,
    primaryRulesCatalogueId: SRD_RULES_CATALOGUE.id
  })
  const now = new Date().toISOString()
  await base.t.run((ctx) =>
    ctx.db.insert('campaignMemberships', {
      campaignId: campaign.id,
      userId: base.other.userId,
      role: 'PLAYER',
      status: 'ACTIVE',
      accessStartedAt: now,
      joinedAt: now,
      leftAt: null
    })
  )
  const section = await base.owner.caller.mutation(create, {
    campaignId: campaign.id,
    title: 'Shared',
    content: 'Text',
    visibility: 'SHARED'
  })
  return { ...base, campaign, section }
}

/**
 * Deployed Convex hides a plain Error as "Server Error", so each refusal a user can act on carries
 * its reason and message as ConvexError data (PLATFORM-30).
 */
describe('Campaign refusals reach the caller with their reason', () => {
  it('names a record that is not there', async () => {
    const { owner, campaign } = await setup()
    expect(
      await domainRejection(
        owner.caller.mutation(remove, { campaignId: campaign.id, sectionId: crypto.randomUUID() })
      )
    ).toStrictEqual({
      code: 'DOMAIN_REJECTED',
      reason: 'NOT_FOUND',
      message: 'Notebook section not found.'
    })
  })

  it('names the permission a caller lacks', async () => {
    const { other, campaign, section } = await setup()
    expect(
      await domainRejection(
        other.caller.mutation(update, {
          campaignId: campaign.id,
          sectionId: section.id,
          expectedVersion: 0,
          title: 'x'
        })
      )
    ).toStrictEqual({
      code: 'DOMAIN_REJECTED',
      reason: 'NOT_ALLOWED',
      message: 'Only the author can edit this entry.'
    })
  })

  it('names a stale version', async () => {
    const { owner, campaign, section } = await setup()
    expect(
      await domainRejection(
        owner.caller.mutation(update, {
          campaignId: campaign.id,
          sectionId: section.id,
          expectedVersion: 99,
          title: 'x'
        })
      )
    ).toStrictEqual({
      code: 'DOMAIN_REJECTED',
      reason: 'VERSION_STALE',
      message: 'Notebook section version conflict.'
    })
  })

  it('names an archived Campaign', async () => {
    const { owner, campaign } = await setup()
    await owner.caller.mutation(archive, {
      campaignId: campaign.id,
      expectedVersion: campaign.version
    })
    expect(
      await domainRejection(
        owner.caller.mutation(create, { campaignId: campaign.id, title: 'x', content: '' })
      )
    ).toStrictEqual({
      code: 'DOMAIN_REJECTED',
      reason: 'CAMPAIGN_NOT_ACTIVE',
      message: DOMAIN_REJECTION_MESSAGES.CAMPAIGN_NOT_ACTIVE
    })
  })

  it('leaves the sign-in guard a plain Error', async () => {
    const { t, campaign } = await setup()
    await expect(
      t.mutation(create, { campaignId: campaign.id, title: 'x', content: '' })
    ).rejects.toThrow('Unauthenticated')
  })
})

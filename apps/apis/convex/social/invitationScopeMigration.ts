import { Migrations } from '@convex-dev/migrations'
import { components, internal } from '../_generated/api'
import type { Doc } from '../_generated/dataModel'
import type { MutationCtx } from '../_generated/server'
import schema from '../schema'
import { eagerInternalMutation } from '../lib/mutations'

/**
 * SOCIAL-1.T1 widening: an invitation names its Campaign (`campaignId`) and may carry no listing.
 * A row stored before the change gets `campaignId` from its listing; a row whose listing is gone
 * can no longer be accepted or shown, so it is deleted. Idempotent: a row that has `campaignId` is
 * left alone. Run it in a deploy with `schemaValidation: false`, because the committed schema
 * already rejects the old rows (docs/architecture/persistence.md, Social Hub).
 */
const migrations = new Migrations(components.migrations, {
  schema,
  internalMutation: eagerInternalMutation
})

async function scopeToCampaign(
  ctx: MutationCtx,
  row: Doc<'campaignInvites'> | Doc<'campaignEmailInvites'>
) {
  if (row.campaignId) return
  const listingId = row.listingId
  const listing = listingId
    ? await ctx.db
        .query('socialListings')
        .withIndex('by_publicId', (q) => q.eq('id', listingId))
        .unique()
    : null
  if (listing) await ctx.db.patch(row._id, { campaignId: listing.campaignId })
  else await ctx.db.delete(row._id)
}

export const runInvites = migrations.define({
  table: 'campaignInvites',
  migrateOne: scopeToCampaign
})

export const runEmailInvites = migrations.define({
  table: 'campaignEmailInvites',
  migrateOne: scopeToCampaign
})

export const run = migrations.runner([
  internal.social.invitationScopeMigration.runInvites,
  internal.social.invitationScopeMigration.runEmailInvites
])

import migrations from '@convex-dev/migrations/test'
import { defineSchema, makeFunctionReference } from 'convex/server'
import { expect, it, vi } from 'vitest'
import { fixture } from '../../tests/fixtures/socialWriters'
import { api } from '../_generated/api'
import schema from '../schema'

const runMigration = makeFunctionReference<'mutation', Record<string, never>, unknown>(
  'social/invitationScopeMigration:run'
)

it('scopes stored listing invitations to their Campaign and drops rows whose listing is gone', async ({
  onTestFinished
}) => {
  // The committed schema rejects rows without campaignId, so seed them with validation off, as the
  // transitional deploy runs the migration.
  const base = await fixture(defineSchema(schema.tables, { schemaValidation: false }))
  onTestFinished(() => {
    vi.useRealTimers()
  })
  migrations.register(base.t)
  const target = {
    kind: 'LISTING' as const,
    listingPublicId: base.listing.listingPublicId,
    expectedListingVersion: base.listing.version
  }
  const kept = await base.owner.caller.mutation(api.social.invitations.create, {
    target,
    username: 'AdmissionPlayer'
  })
  await base.addActor('OrphanInvitee')
  const orphan = await base.owner.caller.mutation(api.social.invitations.create, {
    target,
    username: 'OrphanInvitee'
  })
  await base.owner.caller.mutation(api.social.invitations.createForEmail, {
    target,
    email: 'waiting@example.invalid'
  })
  const missingListingId = crypto.randomUUID()
  // The pre-change shape: no campaignId; the orphan's listing no longer exists.
  await base.t.run(async (ctx) => {
    for (const row of await ctx.db.query('campaignInvites').collect()) {
      const { _id, _creationTime, campaignId: _campaignId, ...legacy } = row
      const listingId = row.id === orphan.invitePublicId ? missingListingId : row.listingId
      await ctx.db.replace(_id, JSON.parse(JSON.stringify({ ...legacy, listingId })))
    }
    for (const row of await ctx.db.query('campaignEmailInvites').collect()) {
      const { _id, _creationTime, campaignId: _campaignId, ...legacy } = row
      await ctx.db.replace(_id, JSON.parse(JSON.stringify(legacy)))
    }
  })

  vi.useFakeTimers()
  await base.t.mutation(runMigration, {})
  await base.t.finishAllScheduledFunctions(vi.runAllTimers)
  const migrated = await base.t.run(async (ctx) => ({
    invites: await ctx.db.query('campaignInvites').collect(),
    emailInvites: await ctx.db.query('campaignEmailInvites').collect()
  }))
  expect(migrated.invites).toEqual([
    expect.objectContaining({
      id: kept.invitePublicId,
      campaignId: base.campaign.id,
      listingId: base.listing.listingPublicId
    })
  ])
  expect(migrated.emailInvites).toEqual([
    expect.objectContaining({
      campaignId: base.campaign.id,
      listingId: base.listing.listingPublicId
    })
  ])

  // A second run changes nothing.
  await base.t.mutation(runMigration, {})
  await base.t.finishAllScheduledFunctions(vi.runAllTimers)
  expect(
    await base.t.run(async (ctx) => ({
      invites: await ctx.db.query('campaignInvites').collect(),
      emailInvites: await ctx.db.query('campaignEmailInvites').collect()
    }))
  ).toEqual(migrated)
})

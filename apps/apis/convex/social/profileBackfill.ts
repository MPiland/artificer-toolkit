import { Migrations } from '@convex-dev/migrations'
import { components, internal } from '../_generated/api'
import { eagerInternalMutation } from '../lib/mutations'
import schema from '../schema'
import { createSocialProfile, readProfile } from './profiles'

const migrations = new Migrations(components.migrations, {
  schema,
  internalMutation: eagerInternalMutation
})

/** Gives every account created before SOCIAL-1.14 the Social profile new accounts get at creation. */
export const profiles = migrations.define({
  table: 'userProfiles',
  batchSize: 16,
  migrateOne: async (ctx, account) => {
    if (!(await readProfile(ctx, account.userId))) await createSocialProfile(ctx, account.userId)
  }
})

export const run = migrations.runner(internal.social.profileBackfill.profiles)

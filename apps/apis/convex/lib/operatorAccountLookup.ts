import type { MutationCtx } from '../_generated/server'
import { components } from '../_generated/api'

/**
 * Resolves the account an operator names by sign-in email (stored trimmed and lowercase by Better
 * Auth) to its auth user and application profile. Shared by the deployment-admin functions so
 * none of them asks the operator to copy internal ids between tables.
 */
export async function readAccountByEmail(ctx: MutationCtx, email: string) {
  const normalized = email.trim().toLowerCase()
  const user = await ctx.runQuery(components.betterAuth.adapter.findOne, {
    model: 'user',
    where: [{ field: 'email', value: normalized }]
  })
  const profile = user
    ? await ctx.db
        .query('userProfiles')
        .withIndex('by_authUserId', (query) => query.eq('authUserId', user._id))
        .unique()
    : null
  if (!user || !profile) throw new Error(`No account has the email "${normalized}"`)
  return { user, profile }
}

import type { TestConvex } from 'convex-test'
import { components } from '../../convex/_generated/api'
import type schema from '../../convex/schema'

/** The sign-in email stored for a public account id, which operator functions now address. */
export async function accountEmail(t: TestConvex<typeof schema>, userId: string): Promise<string> {
  return t.run(async (ctx) => {
    const profile = await ctx.db
      .query('userProfiles')
      .withIndex('by_userId', (query) => query.eq('userId', userId))
      .unique()
    if (!profile) throw new Error('Missing account profile.')
    const user = await ctx.runQuery(components.betterAuth.adapter.findOne, {
      model: 'user',
      where: [{ field: '_id', value: profile.authUserId }]
    })
    if (!user) throw new Error('Missing auth user.')
    return user.email
  })
}

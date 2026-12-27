import { v } from 'convex/values'
import { components } from './_generated/api'
import { isAuthUserBanned } from './lib/authUserReads'
import { internalMutation } from './lib/mutations'
import { readAccountByEmail } from './lib/operatorAccountLookup'

// Deployment-admin CLI only, addressed by sign-in email. Application clients cannot change roles.
export const setRole = internalMutation({
  args: () => ({ email: v.string(), role: v.union(v.literal('user'), v.literal('superadmin')) }),
  returns: () => v.null(),
  handler: async (ctx, args) => {
    const { user } = await readAccountByEmail(ctx, args.email)
    if (args.role === 'superadmin' && (!user.emailVerified || isAuthUserBanned(user))) {
      throw new Error('A verified, active account is required')
    }
    if (user.role !== args.role) {
      await ctx.runMutation(components.betterAuth.adapter.updateOne, {
        input: {
          model: 'user',
          where: [{ field: '_id', value: user._id }],
          update: { role: args.role, updatedAt: Date.now() }
        }
      })
    }
    return null
  }
})

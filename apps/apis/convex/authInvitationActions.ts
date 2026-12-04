'use node'

import { randomBytes } from 'node:crypto'
import {
  authInvitationRedeemInputSchema,
  authPendingInvitationIssueInputSchema
} from '@artificer-toolkit/schema/api/auth'
import { hashPassword } from 'better-auth/crypto'
import { zodToConvexFields } from 'convex-helpers/server/zod4'
import { v } from 'convex/values'
import { internal } from './_generated/api'
import { internalAction } from './_generated/server'

/** Social email invitations mint their account-invitation token here, out of logged args. */
export const issue = internalAction({
  args: zodToConvexFields(authPendingInvitationIssueInputSchema.shape),
  returns: v.null(),
  handler: async (ctx, args): Promise<null> => {
    const { email, expiresAt } = authPendingInvitationIssueInputSchema.parse(args)
    await ctx.runMutation(internal.authInvitations.issue, {
      email,
      token: randomBytes(32).toString('hex'),
      pendingInvitationExpiresAt: expiresAt
    })
    return null
  }
})

export const redeem = internalAction({
  args: zodToConvexFields(authInvitationRedeemInputSchema.shape),
  returns: v.null(),
  handler: async (ctx, args): Promise<null> => {
    const input = authInvitationRedeemInputSchema.parse(args)
    const passwordHash = await hashPassword(input.password)
    await ctx.runMutation(internal.authInvitations.redeem, { ...input, passwordHash })
    return null
  }
})

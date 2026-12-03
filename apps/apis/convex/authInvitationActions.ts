'use node'

import { randomBytes } from 'node:crypto'
import {
  authInvitationIssueInputSchema,
  authInvitationRedeemInputSchema
} from '@artificer-toolkit/schema/api/auth'
import { hashPassword } from 'better-auth/crypto'
import { zodToConvexFields } from 'convex-helpers/server/zod4'
import { v } from 'convex/values'
import { internal } from './_generated/api'
import { internalAction } from './_generated/server'

/** Server-sent account invitations (Social email invites) mint the token here, out of logged args. */
export const issue = internalAction({
  args: zodToConvexFields(authInvitationIssueInputSchema.shape),
  returns: v.null(),
  handler: async (ctx, args): Promise<null> => {
    const { email } = authInvitationIssueInputSchema.parse(args)
    await ctx.runMutation(internal.authInvitations.issue, {
      email,
      token: randomBytes(32).toString('hex')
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

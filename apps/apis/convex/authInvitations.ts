import * as zMini from 'zod/mini'
import {
  authInvitationCredentialsInputSchema,
  authPendingInvitationIssueInputSchema,
  authInvitationRedeemPreparedInputSchema,
  type AuthInvitationCredentialsInput,
  type AuthInvitationRedeemPreparedInput,
  type AuthInvitationStatusDto
} from '@artificer-toolkit/schema/api/auth'
import { betterAuth } from 'better-auth/minimal'
import { zodToConvexFields } from 'convex-helpers/server/zod4'
import { v } from 'convex/values'
import { internal } from './_generated/api'
import { internalMutation } from './lib/mutations'
import { createAuth, createAuthOptions } from './authFactory.helper'

const issueInput = zMini.extend(authInvitationCredentialsInputSchema, {
  // Set for a pending Campaign email invitation (see authPendingInvitationIssueInputSchema).
  pendingInvitationExpiresAt: zMini.optional(authPendingInvitationIssueInputSchema.shape.expiresAt)
})
const DIRECT_INVITATION_LIFETIME_MS = 24 * 60 * 60 * 1000

async function tokenDigest(token: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token))
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

const invitationIdentifier = (email: string) => `account-invitation:${email}`

/** An invitation completes an account only while unexpired, unwithdrawn and unused by any account. */
async function isRedeemable(
  internalAdapter: Awaited<ReturnType<typeof createAuth>['$context']>['internalAdapter'],
  { email, token }: AuthInvitationCredentialsInput
) {
  const invitation = await internalAdapter.findVerificationValue(invitationIdentifier(email))
  return Boolean(
    invitation &&
    Number(invitation.expiresAt) > Date.now() &&
    invitation.value === (await tokenDigest(token)) &&
    !(await internalAdapter.findUserByEmail(email))
  )
}

export const issue = internalMutation({
  args: () => zodToConvexFields(issueInput.shape),
  returns: () => v.null(),
  handler: async (ctx, args): Promise<null> => {
    const { email, token, pendingInvitationExpiresAt } = issueInput.parse(args)
    const { internalAdapter } = await createAuth(ctx).$context
    if (await internalAdapter.findUserByEmail(email)) {
      if (pendingInvitationExpiresAt !== undefined) return null
      throw new Error('Account already exists.')
    }
    const identifier = invitationIdentifier(email)
    await internalAdapter.deleteVerificationByIdentifier(identifier)
    await internalAdapter.createVerificationValue({
      identifier,
      value: await tokenDigest(token),
      expiresAt: new Date(pendingInvitationExpiresAt ?? Date.now() + DIRECT_INVITATION_LIFETIME_MS)
    })
    const actionUrl = new URL('/update-password?flow=invite', process.env.SITE_URL)
    // Fragment credentials are not sent in HTTP requests, server logs, or Referer headers.
    actionUrl.hash = new URLSearchParams({ email, token }).toString()
    await ctx.scheduler.runAfter(0, internal.email.send, {
      action: 'invite',
      recipient: email,
      actionUrl: actionUrl.href
    })
    return null
  }
})

export const redeem = internalMutation({
  args: () => zodToConvexFields(authInvitationRedeemPreparedInputSchema.shape),
  returns: () => v.null(),
  handler: async (ctx, args: AuthInvitationRedeemPreparedInput): Promise<null> => {
    const input = authInvitationRedeemPreparedInputSchema.parse(args)
    const options = createAuthOptions(ctx)
    const { internalAdapter } = await createAuth(ctx).$context
    if (!(await isRedeemable(internalAdapter, input))) {
      throw new Error('Invalid or expired invitation.')
    }

    // Only this token-authorized mutation bypasses closed signup. The public provider
    // options never change. Reuse its username policy and user hooks.
    const invitedAuth = betterAuth({
      ...options,
      emailAndPassword: {
        ...options.emailAndPassword,
        disableSignUp: false,
        autoSignIn: false,
        password: {
          hash: async () => input.passwordHash
        }
      },
      emailVerification: { ...options.emailVerification, sendOnSignUp: false }
    })
    const created = await invitedAuth.api.signUpEmail({
      body: {
        email: input.email,
        username: input.username,
        name: input.username,
        password: input.password
      }
    })
    // Email possession was proven by the invitation, not by a client emailVerified flag.
    await internalAdapter.updateUser(created.user.id, { emailVerified: true })
    await internalAdapter.deleteVerificationByIdentifier(invitationIdentifier(input.email))
    // No session is issued. The web form signs in normally after this commits. Nested
    // component writes, profile creation and token consumption share this transaction.
    return null
  }
})

/** The link's state before the form shows; Better Auth's verification read may prune expired rows. */
export const status = internalMutation({
  args: () => zodToConvexFields(authInvitationCredentialsInputSchema.shape),
  returns: () => v.object({ redeemable: v.boolean() }),
  handler: async (ctx, args): Promise<AuthInvitationStatusDto> => {
    const input = authInvitationCredentialsInputSchema.parse(args)
    const { internalAdapter } = await createAuth(ctx).$context
    return { redeemable: await isRedeemable(internalAdapter, input) }
  }
})

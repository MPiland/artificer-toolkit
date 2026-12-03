import { v } from 'convex/values'
import { internalMutation } from './lib/mutations'
import {
  onAuthUserCreate,
  onAuthUserDelete,
  onAuthUserEmailVerified,
  onAuthUserUpdate
} from './lib/authTriggers.helper'
import { tables } from './betterAuth/schema'

function authUser(args: {
  model: string
  doc: unknown
}): { _id: string; verifiedEmail: string | null } | null {
  if (args.model !== 'user') return null
  if (
    typeof args.doc !== 'object' ||
    args.doc === null ||
    !('_id' in args.doc) ||
    typeof args.doc._id !== 'string'
  ) {
    throw new Error('Invalid Better Auth user trigger.')
  }
  const verified = 'emailVerified' in args.doc && args.doc.emailVerified === true
  const email = 'email' in args.doc && typeof args.doc.email === 'string' ? args.doc.email : null
  return { _id: args.doc._id, verifiedEmail: verified ? email : null }
}

export const onCreate = internalMutation({
  args: () => ({ doc: v.any(), model: v.string() }),
  handler: async (ctx, args) => {
    const user = authUser(args)
    if (!user) return
    await onAuthUserCreate(ctx, user)
    if (user.verifiedEmail)
      await onAuthUserEmailVerified(ctx, { _id: user._id, email: user.verifiedEmail })
  }
})

export const onDelete = internalMutation({
  args: () => ({ doc: v.any(), model: v.string() }),
  handler: async (ctx, args) => {
    const user = authUser(args)
    if (user) await onAuthUserDelete(ctx, user)
  }
})

const storedAuthUser = v.object({
  ...tables.user.validator.fields,
  _id: v.string(),
  _creationTime: v.number()
})

export const onUpdate = internalMutation({
  args: () => ({ newDoc: storedAuthUser, oldDoc: storedAuthUser, model: v.literal('user') }),
  handler: async (ctx, { newDoc, oldDoc }) => {
    if (newDoc._id !== oldDoc._id) throw new Error('Better Auth user identity changed.')
    if (newDoc.emailVerified && (!oldDoc.emailVerified || newDoc.email !== oldDoc.email))
      await onAuthUserEmailVerified(ctx, newDoc)
    if (
      (newDoc.displayUsername ?? newDoc.username ?? null) ===
      (oldDoc.displayUsername ?? oldDoc.username ?? null)
    )
      return
    await onAuthUserUpdate(ctx, newDoc)
  }
})

import { convexTest } from '../tests/convexTest'
import { register as registerRateLimiter } from '@convex-dev/rate-limiter/test'
import { describe, expect, it } from 'vitest'
import {
  PASSWORD_UNCHANGED_CODE,
  PASSWORD_UNCHANGED_MESSAGE
} from '@artificer-toolkit/schema/api/auth'
import { components, internal } from './_generated/api'
import { createAuth } from './authFactory.helper'
import schema from './schema'
import authSchema from './betterAuth/schema'
import type { Doc as AuthDoc } from './betterAuth/_generated/dataModel'

process.env.SITE_URL = 'http://localhost:3000'
process.env.BETTER_AUTH_SECRET = 'test-secret-that-is-long-enough'

function fixture() {
  const t = convexTest(schema, import.meta.glob('./**/*.*s'))
  t.registerComponent('betterAuth', authSchema, import.meta.glob('./betterAuth/**/*.*s'))
  registerRateLimiter(t)
  const email = `${crypto.randomUUID()}@example.invalid`
  const identifier = `forget-password-otp-${email}`
  return {
    t,
    email,
    identifier,
    async user() {
      await t.run(async (ctx) =>
        ctx.runMutation(components.betterAuth.adapter.create, {
          input: {
            model: 'user',
            data: {
              email,
              name: 'Recovery proof',
              emailVerified: true,
              createdAt: Date.now(),
              updatedAt: Date.now()
            }
          }
        })
      )
    },
    async code(code: string, createdAt: number) {
      const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(code))
      const hashed = Buffer.from(digest).toString('base64url')
      return await t.run(async (ctx) =>
        ctx.runMutation(components.betterAuth.adapter.create, {
          input: {
            model: 'verification',
            data: {
              identifier,
              value: `${hashed}:0`,
              createdAt,
              updatedAt: createdAt,
              expiresAt: Date.now() + 60_000
            }
          }
        })
      )
    }
  }
}

describe('transactional password recovery', () => {
  it('throttles resends for nonexistent accounts too and canonicalizes email casing', async () => {
    const { t, email } = fixture()
    for (let attempt = 0; attempt < 3; attempt++) {
      await expect(
        t.mutation(internal.authRecovery.execute, {
          command: { operation: 'REQUEST', email: attempt % 2 ? email.toUpperCase() : email }
        })
      ).resolves.toEqual({ success: true })
    }
    await expect(
      t.mutation(internal.authRecovery.execute, {
        command: { operation: 'REQUEST', email }
      })
    ).resolves.toMatchObject({ success: false, status: 429 })
  })

  it('updates attempts on the exact newest row and consumes all older codes on success', async () => {
    const { t, email, identifier, user, code } = fixture()
    await user()
    const older = await code('123456', Date.now() - 1000)
    const latest = await code('654321', Date.now())
    await expect(
      t.mutation(internal.authRecovery.execute, {
        command: { operation: 'CHECK', email, token: '000000' }
      })
    ).resolves.toMatchObject({ success: false, status: 400 })
    const rows: { page: Array<{ _id: string; value: string }> } = await t.run(async (ctx) =>
      ctx.runQuery(components.betterAuth.adapter.findMany, {
        model: 'verification',
        where: [{ field: 'identifier', operator: 'eq', value: identifier }],
        paginationOpts: { cursor: null, numItems: 10 }
      })
    )
    expect(rows.page.find((row) => row._id === older._id)?.value).toMatch(/:0$/)
    expect(rows.page.find((row) => row._id === latest._id)?.value).toMatch(/:1$/)
    const password = 'Local-secure-replacement-8175!'
    await expect(
      t.mutation(internal.authRecovery.execute, {
        command: { operation: 'RESET', email, token: '654321', password }
      })
    ).resolves.toEqual({ success: true })
    for (const token of ['654321', '123456']) {
      await expect(
        t.mutation(internal.authRecovery.execute, {
          command: { operation: 'RESET', email, token, password }
        })
      ).resolves.toMatchObject({ success: false, status: 400 })
    }
  })

  it('commits failed attempts rather than rolling them back with the expected error', async () => {
    const { t, email, user, code } = fixture()
    await user()
    await code('654321', Date.now())
    const password = 'Local-secure-replacement-8175!'
    for (let attempt = 0; attempt < 3; attempt++) {
      await expect(
        t.mutation(internal.authRecovery.execute, {
          command: { operation: 'RESET', email, token: '000000', password }
        })
      ).resolves.toMatchObject({ success: false, status: 400 })
    }
    await expect(
      t.mutation(internal.authRecovery.execute, {
        command: { operation: 'RESET', email, token: '654321', password }
      })
    ).resolves.toMatchObject({ success: false, status: 403 })
  })

  it('refuses a reset to the current password with a visible reason, leaving the password and code intact', async () => {
    const { t, email, code } = fixture()
    const current = 'Current-recovery-password-4417!'
    const credentialHash = async () =>
      await t.run(async (ctx) => {
        const found = await (
          await createAuth(ctx).$context
        ).internalAdapter.findUserByEmail(email, { includeAccounts: true })
        return found?.accounts.find((account) => account.providerId === 'credential')?.password
      })
    await t.run(async (ctx) => {
      const user: AuthDoc<'user'> = await ctx.runMutation(components.betterAuth.adapter.create, {
        input: {
          model: 'user',
          data: {
            email,
            name: 'Recovery proof',
            emailVerified: true,
            createdAt: Date.now(),
            updatedAt: Date.now()
          }
        }
      })
      await ctx.runMutation(components.betterAuth.adapter.create, {
        input: {
          model: 'account',
          data: {
            accountId: user._id,
            providerId: 'credential',
            userId: user._id,
            password: await (await createAuth(ctx).$context).password.hash(current),
            createdAt: Date.now(),
            updatedAt: Date.now()
          }
        }
      })
    })
    await code('654321', Date.now())
    const before = await credentialHash()
    // Without a valid code the caller learns nothing about the current password.
    const withoutCode = await t.mutation(internal.authRecovery.execute, {
      command: { operation: 'RESET', email, token: '000000', password: current }
    })
    expect(withoutCode).toMatchObject({ success: false, status: 400 })
    expect(withoutCode).not.toMatchObject({ code: PASSWORD_UNCHANGED_CODE })
    await expect(
      t.mutation(internal.authRecovery.execute, {
        command: { operation: 'RESET', email, token: '654321', password: current }
      })
    ).resolves.toEqual({
      success: false,
      status: 400,
      code: PASSWORD_UNCHANGED_CODE,
      message: PASSWORD_UNCHANGED_MESSAGE
    })
    expect(await credentialHash()).toBe(before)
    await expect(
      t.mutation(internal.authRecovery.execute, {
        command: {
          operation: 'RESET',
          email,
          token: '654321',
          password: 'Local-secure-replacement-8175!'
        }
      })
    ).resolves.toEqual({ success: true })
    expect(await credentialHash()).not.toBe(before)
  })

  it('does not revive a superseded code when CHECK exhausts the current code', async () => {
    const { t, email, user, code } = fixture()
    await user()
    await code('123456', Date.now() - 1000)
    await code('654321', Date.now())
    for (let attempt = 0; attempt < 3; attempt++) {
      await expect(
        t.mutation(internal.authRecovery.execute, {
          command: { operation: 'CHECK', email, token: '000000' }
        })
      ).resolves.toMatchObject({ success: false, status: 400 })
    }
    await expect(
      t.mutation(internal.authRecovery.execute, {
        command: { operation: 'CHECK', email, token: '654321' }
      })
    ).resolves.toMatchObject({ success: false, status: 403 })
    for (const token of ['123456', '654321']) {
      await expect(
        t.mutation(internal.authRecovery.execute, {
          command: { operation: 'RESET', email, token, password: 'Local-secure-replacement-8175!' }
        })
      ).resolves.toMatchObject({ success: false, status: 400 })
    }
  })
})

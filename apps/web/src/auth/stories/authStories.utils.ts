import { fn } from 'storybook/test'
import type { AuthClient, AuthResult } from '../authClient'

interface MockAuthClientOptions {
  result?: AuthResult
  delayMs?: number
}

async function wait(delayMs = 0) {
  if (delayMs <= 0) return
  await new Promise((resolve) => window.setTimeout(resolve, delayMs))
}

export function createMockAuthClient(options: MockAuthClientOptions = {}): AuthClient {
  const result = options.result ?? { ok: true }

  return {
    isInvitationRedeemable: fn(async () => {
      await wait(options.delayMs)
      return true
    }),
    completeInvitation: fn(async () => {
      await wait(options.delayMs)
      return result
    }),
    signIn: fn(async () => {
      await wait(options.delayMs)
      return result
    }),
    signUp: fn(async () => {
      await wait(options.delayMs)
      return result
    }),
    requestPasswordReset: fn(async () => {
      await wait(options.delayMs)
      return result
    }),
    verifyPasswordRecovery: fn(async () => {
      await wait(options.delayMs)
      return result
    }),
    resetPassword: fn(async () => {
      await wait(options.delayMs)
      return result
    }),
    signOut: fn(async () => {
      await wait(options.delayMs)
      return result
    })
  }
}

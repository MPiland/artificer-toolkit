import { ConvexError } from 'convex/values'
import { EncounterDomainRejection } from '@artificer-toolkit/encounter-persistence/domainRejections'
import { CharacterSheetCommandError } from '@artificer-toolkit/rules-runtime/character/sheetCommandError'
import {
  DOMAIN_REJECTION_MESSAGE_MAX,
  type DomainRejectionErrorData
} from '@artificer-toolkit/schema/api/domainRejections'

function translate(error: unknown): unknown {
  if (error instanceof EncounterDomainRejection) return new ConvexError(error.data)
  // The rules runtime refuses a Sheet command with a message written for the user.
  if (error instanceof CharacterSheetCommandError)
    return new ConvexError({
      code: 'DOMAIN_REJECTED',
      reason: 'INVALID_STATE',
      message: error.message.slice(0, DOMAIN_REJECTION_MESSAGE_MAX)
    } satisfies DomainRejectionErrorData)
  return error
}

/**
 * A handler that reports `EncounterDomainRejection` (and a Sheet command refusal) as a `ConvexError`
 * with the same data. Every query, mutation and action builder wraps its handlers with this once,
 * so no handler translates on its own.
 */
export function translateDomainRejections<Ctx, Args extends unknown[], Result>(
  handler: (ctx: Ctx, ...args: Args) => Result | Promise<Result>
): (ctx: Ctx, ...args: Args) => Promise<Result> {
  return async (ctx, ...args) => {
    try {
      return await handler(ctx, ...args)
    } catch (error) {
      throw translate(error)
    }
  }
}

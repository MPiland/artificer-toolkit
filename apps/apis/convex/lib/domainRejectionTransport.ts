import { ConvexError } from 'convex/values'
import { EncounterDomainRejection } from '@artificer-toolkit/encounter-persistence/domainRejections'

function translate(error: unknown): unknown {
  if (error instanceof EncounterDomainRejection) return new ConvexError(error.data)
  return error
}

/**
 * A handler that reports `EncounterDomainRejection` as a `ConvexError`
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

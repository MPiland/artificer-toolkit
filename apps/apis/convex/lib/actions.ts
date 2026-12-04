import { action as rawAction, type ActionCtx } from '../_generated/server'
import { translateDomainRejections } from './domainRejectionTransport'

/**
 * `action` with Convex's own signature whose handler reports a domain rejection as a `ConvexError`,
 * so a refusal thrown by the action itself reaches the client with its reason, as one from a query
 * or mutation does. Refusals raised inside the mutations an action runs arrive already translated.
 */
export const action = ((definition: { handler: (ctx: ActionCtx, ...args: never) => unknown }) =>
  rawAction({
    ...definition,
    handler: translateDomainRejections(definition.handler)
  })) as unknown as typeof rawAction

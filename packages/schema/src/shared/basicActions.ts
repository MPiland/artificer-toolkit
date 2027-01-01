import { featureEffectDtoSchema } from '../effects/effect.js'
import { z, lazySchema } from '../zod.js'

import { authoredNestedCollectionSchema } from './authoredLimits.js'
import { facetAt, facetDtoSchema } from './facet.js'
import { postgresUuidSchema } from './postgresUuid.js'

/**
 * The allowance a basic action spends; a free one spends none. A reaction is offered on its
 * trigger, never in the turn list (D231).
 */
export const basicActionCostDtoSchema = lazySchema(() =>
  z.enum(['ACTION', 'ATTACK', 'BONUS_ACTION', 'REACTION', 'FREE'])
)

/**
 * One System-authored basic combat action (Q11): the System names it and writes its rules text.
 * Its `effects` are authored actions, compiled and resolved through RESOLVE_ACTION like a
 * Feature's; the activation is the cost. `restrictions` limit which actors the entry applies to
 * (null = every actor) and are carried until the offering rules read them.
 */
export const basicActionReusableDefinitionDocumentDtoSchema = lazySchema(() =>
  z.strictObject({
    schemaVersion: z.literal(1),
    kind: z.literal('BASIC_ACTION'),
    id: postgresUuidSchema,
    gameSystemId: postgresUuidSchema,
    rulesText: z.string().check(z.trim()).check(z.minLength(1)).check(z.maxLength(4_000)),
    actionCost: basicActionCostDtoSchema,
    restrictions: z.nullable(facetAt('BASIC_ACTION', facetDtoSchema)),
    effects: authoredNestedCollectionSchema(featureEffectDtoSchema)
  })
)
export type BasicActionReusableDefinitionDocumentDto = z.infer<
  typeof basicActionReusableDefinitionDocumentDtoSchema
>

/**
 * What of a basic action's stored document says when it can be taken; a catalogue list reads this
 * and never validates the whole document.
 */
export const basicActionTimingDtoSchema = lazySchema(() =>
  z.object({
    effects: z.array(
      z.object({
        invocation: z.object({
          kind: z.optional(z.string()),
          reactionTrigger: z.optional(z.unknown())
        })
      })
    )
  })
)
export type BasicActionTimingDto = z.infer<typeof basicActionTimingDtoSchema>

/** A reaction-bound Effect is offered on its trigger, never taken from the turn (D231). */
export function isTurnBasicActionEffect({
  invocation
}: BasicActionTimingDto['effects'][number]): boolean {
  return invocation.kind === 'ACTION' && !invocation.reactionTrigger
}

import { z, lazySchema } from '../zod.js'
import { authoredIdentifierSchema } from '../shared/authoredLimits.js'
import { durationDtoSchema } from '../shared/duration.js'
import { pathLifecycleEndTriggersDtoSchema } from '../shared/reaction.js'

export const conditionDtoSchema = lazySchema(() =>
  z.object({
    id: authoredIdentifierSchema,
    effectKind: z.literal('CONDITION'),
    conditionId: authoredIdentifierSchema,
    /** The creature taking the action is this condition's source (Frightened's "source of its fear"). */
    recordsSource: z.optional(z.boolean()),
    /** The condition's holder must Dash away from its source (Fear's "must Dash away"); needs `recordsSource`. */
    fleesSource: z.optional(z.boolean()),
    /** How long a gated band's condition lasts; the band's conditions each count their own. */
    duration: z.optional(durationDtoSchema),
    /** A sibling condition of the same band this one ends with (paralyzed "while poisoned this way"). */
    endsWithOutcomeId: z.optional(authoredIdentifierSchema),
    /** Events that end this condition and leave the ones beside it; see `checkConditionEndTriggers`. */
    endTriggers: z.optional(pathLifecycleEndTriggersDtoSchema)
  })
)

/**
 * A condition ends on events of its own only where it times itself: with its own duration, in the
 * failure of a save made once, at once (`timesItself`). Anywhere else its result's "Ends early when"
 * does that, so the events are refused there rather than left unread.
 */
export function checkConditionEndTriggers(
  outcomes: readonly unknown[],
  timesItself: boolean,
  context: z.core.$RefinementCtx,
  path: readonly PropertyKey[]
) {
  outcomes.forEach((outcome, index) => {
    const { effectKind, endTriggers, duration } = outcome as Partial<ConditionDto>
    if (effectKind !== 'CONDITION' || endTriggers === undefined) return
    if (!timesItself || duration === undefined)
      context.addIssue({
        code: 'custom',
        path: [...path, index, 'endTriggers'],
        message: timesItself
          ? 'Give this condition a duration. End On ends it before that time is up.'
          : 'End On works only on a condition in the On Failure result of an immediate follow-up save made once. Remove it here, or use the result’s Ends early when.'
      })
  })
}

export type ConditionDto = z.infer<typeof conditionDtoSchema>

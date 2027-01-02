import { diceConfigurationError, type DiceLimits } from '@artificer-toolkit/shared/rolls'
import { authoredShortTextSchema } from './authoredLimits.js'
import { z, lazySchema } from '../zod.js'

export const diceExpressionDtoSchema = lazySchema(() =>
  z.object({
    count: z.number().check(z.int()).check(z.positive()),
    die: z.number().check(z.int()).check(z.gte(2)),
    modifier: z.number().check(z.int())
  })
)

export type DiceExpressionDto = z.infer<typeof diceExpressionDtoSchema>

/** Authored dice text that its place can roll. */
export const diceTextSchema = (limits?: DiceLimits) =>
  authoredShortTextSchema.check(
    z.superRefine((value, context) => {
      const message = diceConfigurationError(value, limits)
      if (message) context.addIssue({ code: 'custom', message })
    })
  )

import { z, lazySchema } from '../zod.js'

import { authoredPlainTextSchema } from '../shared/authoredLimits.js'

export const castingTimeUnitDtoSchema = lazySchema(() =>
  z.enum(['ACTION', 'BONUS_ACTION', 'REACTION', 'MINUTE', 'HOUR'])
)

/** A casting time as the spell's line prints it (D243): only minutes and hours state an amount. */
export const castingTimeDtoSchema = lazySchema(() =>
  z.discriminatedUnion('unit', [
    z.object({ unit: z.enum(['ACTION', 'BONUS_ACTION']) }),
    z.object({
      unit: z.literal('REACTION'),
      reactionText: z.optional(authoredPlainTextSchema)
    }),
    z.object({
      unit: z.enum(['MINUTE', 'HOUR']),
      amount: z.number().check(z.int()).check(z.gte(1))
    })
  ])
)

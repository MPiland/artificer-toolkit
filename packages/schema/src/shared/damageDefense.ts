import { z, lazySchema } from '../zod.js'
import { damageDefenseBypassCodeSchema, damageDefenseKindSchema } from './enums.js'
import { postgresUuidSchema } from './postgresUuid.js'

/** A damage defense as a stat block prints it, read from a modifier; see `PrintedDamageDefense`. */
export const printedDamageDefenseDtoSchema = lazySchema(() =>
  z.strictObject({
    kind: damageDefenseKindSchema,
    damageTypeIds: z.array(postgresUuidSchema).check(z.minLength(1)),
    restriction: z.optional(
      z.strictObject({
        constraint: z.enum(['INCLUDE', 'EXCLUDE']),
        traits: z.array(damageDefenseBypassCodeSchema).check(z.minLength(1))
      })
    )
  })
)

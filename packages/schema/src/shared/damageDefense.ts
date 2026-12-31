import { z, lazySchema } from '../zod.js'
import { authoredReferenceCollectionSchema } from './authoredLimits.js'
import { damageDefenseBypassCodeSchema, damageDefenseKindSchema } from './enums.js'
import { postgresUuidSchema } from './postgresUuid.js'

/** A damage defense of a Creature or a summoned stat block; see `DamageDefenseAuthored`. */
export const damageDefenseDtoSchema = lazySchema(() =>
  z
    .strictObject({
      kind: damageDefenseKindSchema,
      damageTypeIds: authoredReferenceCollectionSchema(postgresUuidSchema).check(z.minLength(1)),
      bypassedBy: z.optional(authoredReferenceCollectionSchema(damageDefenseBypassCodeSchema))
    })
    .check(
      z.refine((defense) => defense.kind !== 'VULNERABILITY' || !defense.bypassedBy?.length, {
        path: ['bypassedBy'],
        message: 'A vulnerability applies to every attack.'
      })
    )
)

export type DamageDefenseDto = z.infer<typeof damageDefenseDtoSchema>

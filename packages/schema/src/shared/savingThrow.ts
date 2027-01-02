import { z, lazySchema } from '../zod.js'
import { authoredIdentifierSchema, authoredNestedCollectionSchema } from './authoredLimits.js'
import { outcomeBonusDtoSchemas } from './outcomeBonus.js'
import { postgresUuidSchema } from './postgresUuid.js'

export const savingThrowDtoSchema = lazySchema(() =>
  z.union([
    z.strictObject({
      id: authoredIdentifierSchema,
      dcMethod: z.literal('SOURCE_SAVE_DC'),
      abilityDefinitionId: postgresUuidSchema
    }),
    z.strictObject({
      id: authoredIdentifierSchema,
      dcMethod: z.literal('FIXED_DC'),
      abilityDefinitionId: postgresUuidSchema,
      baseDc: z.number().check(z.int())
    }),
    z.strictObject({
      id: authoredIdentifierSchema,
      dcMethod: z.literal('DERIVED_DC'),
      abilityDefinitionId: postgresUuidSchema,
      baseDc: z.number().check(z.int()),
      bonuses: authoredNestedCollectionSchema(outcomeBonusDtoSchemas.SAVE_DC)
    })
  ])
)

export type SavingThrowDto = z.infer<typeof savingThrowDtoSchema>

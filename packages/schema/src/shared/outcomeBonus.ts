import { z, lazySchema, lazySchemaParts } from '../zod.js'
import { authoredIdentifierSchema, authoredNonnegativeNumberSchema } from './authoredLimits.js'
import { systemCoreCodeSchema } from './systemCoreCode.js'

const rowShape = lazySchemaParts(() => ({
  id: authoredIdentifierSchema,
  min: z.optional(authoredNonnegativeNumberSchema),
  max: z.optional(authoredNonnegativeNumberSchema),
  multiplier: z.optional(authoredNonnegativeNumberSchema),
  order: z.number().check(z.int())
}))

const abilityBonusSchema = lazySchema(() =>
  z.object({
    ...rowShape(),
    bonusKind: z.literal('ABILITY_BONUS'),
    ability: systemCoreCodeSchema
  })
)
const proficiencyBonusSchema = lazySchema(() =>
  z.object({ ...rowShape(), bonusKind: z.literal('PROFICIENCY_BONUS') })
)
const skillBonusSchema = lazySchema(() =>
  z.object({
    ...rowShape(),
    bonusKind: z.literal('SKILL_BONUS'),
    skillId: authoredIdentifierSchema
  })
)
const classLevelBonusSchema = lazySchema(() =>
  z.object({
    ...rowShape(),
    bonusKind: z.literal('CLASS_LEVEL'),
    classId: authoredIdentifierSchema
  })
)

const abilityOrProficiencyRowSchema = lazySchema(() =>
  z.discriminatedUnion('bonusKind', [abilityBonusSchema, proficiencyBonusSchema])
)
const skillRowSchema = lazySchema(() =>
  z.discriminatedUnion('bonusKind', [abilityBonusSchema, proficiencyBonusSchema, skillBonusSchema])
)
const classLevelRowSchema = lazySchema(() =>
  z.discriminatedUnion('bonusKind', [
    abilityBonusSchema,
    proficiencyBonusSchema,
    classLevelBonusSchema
  ])
)

/** One row that adds to an amount, by the place that reads it (`OUTCOME_BONUS_PLACES`). */
export const outcomeBonusDtoSchemas = {
  DAMAGE: skillRowSchema,
  HEALING: classLevelRowSchema,
  DAMAGE_REDUCTION: classLevelRowSchema,
  CHARGES: skillRowSchema,
  SAVE_DC: abilityOrProficiencyRowSchema
}

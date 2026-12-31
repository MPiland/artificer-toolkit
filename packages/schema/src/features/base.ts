import { z, lazySchema } from '../zod.js'

import {
  authoredNestedCollectionSchema,
  authoredReferenceCollectionSchema
} from '../shared/authoredLimits.js'
import { featureReferenceDtoSchema } from './reference.js'
import { chargeUseDtoSchema } from '../shared/charge.js'
import { detailDtoSchema } from '../shared/detail.js'
import { facetDtoSchema } from '../shared/facet.js'
import { featureAttributeSchema } from '../shared/enums.js'
import { featureEffectDtoSchema } from '../effects/effect.js'
import { featGrantDtoSchema } from '../grants/feat.js'
import { modifierGrantDtoSchema } from '../grants/modifier.js'
import { proficiencyGrantDtoSchema } from '../grants/proficiency.js'
import { senseGrantDtoSchema } from '../grants/sense.js'
import { spellGrantDtoSchema } from '../grants/spell.js'
import { spellSlotTableDtoSchema } from '../grants/spellSlots.js'

const featureGrantsDtoSchemaBase = lazySchema(() =>
  z.object({
    feats: z.optional(authoredNestedCollectionSchema(featGrantDtoSchema)),
    modifiers: z.optional(authoredNestedCollectionSchema(modifierGrantDtoSchema)),
    proficiencies: z.optional(authoredNestedCollectionSchema(proficiencyGrantDtoSchema)),
    senses: z.optional(authoredNestedCollectionSchema(senseGrantDtoSchema)),
    spells: z.optional(authoredNestedCollectionSchema(spellGrantDtoSchema)),
    spellSlots: z.optional(spellSlotTableDtoSchema)
  })
)

export { featureRollDefinitionDtoSchema, type FeatureRollDefinitionDto } from './reference.js'

export type FeatureGrantsDto = z.infer<typeof featureGrantsDtoSchemaBase>
export const featureGrantsDtoSchema: z.ZodMiniType<FeatureGrantsDto> = featureGrantsDtoSchemaBase

const featureBaseDtoSchemaBase = lazySchema(() =>
  z.object({
    id: featureReferenceDtoSchema.shape.id,
    label: featureReferenceDtoSchema.shape.label,
    description: featureReferenceDtoSchema.shape.description,
    attributes: z.optional(authoredReferenceCollectionSchema(featureAttributeSchema)),
    detail: z.optional(z.never()),
    details: z.optional(authoredNestedCollectionSchema(detailDtoSchema)),
    effects: z.optional(authoredNestedCollectionSchema(featureEffectDtoSchema)),
    rollDefinitions: featureReferenceDtoSchema.shape.rollDefinitions,
    charges: z.optional(chargeUseDtoSchema),
    grants: z.optional(featureGrantsDtoSchema),
    restrictions: z.optional(facetDtoSchema),
    order: z.number().check(z.int())
  })
)

export type FeatureBaseDto = z.infer<typeof featureBaseDtoSchemaBase>
export const featureBaseDtoSchema: z.ZodMiniType<FeatureBaseDto> = featureBaseDtoSchemaBase
export const featureBaseDtoObject = featureBaseDtoSchemaBase

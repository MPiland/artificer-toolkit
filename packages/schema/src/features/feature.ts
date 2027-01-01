import { unreadFeatureParts, type FeatureHolder } from '@artificer-toolkit/shared/core'

import { z, lazySchema } from '../zod.js'

import { featureBaseDtoObject } from './base.js'
import { featureReferenceDtoSchema } from './reference.js'
import { featureOptionDtoSchema } from './option.js'
import { attackSlotSetDtoSchema } from './attackSlots.js'
import { authoredNestedCollectionSchema } from '../shared/authoredLimits.js'
import { facetAt, facetDtoSchema } from '../shared/facet.js'

export const featureOptionChoiceDtoSchema = lazySchema(() =>
  z.object({
    level: z.number().check(z.int()),
    count: z.number().check(z.int()),
    replaceCount: z.optional(z.nullable(z.number().check(z.int())))
  })
)

export const featureDtoSchema = lazySchema(() =>
  z.extend(featureBaseDtoObject, {
    section: featureReferenceDtoSchema.shape.section,
    optionChoices: z.optional(authoredNestedCollectionSchema(featureOptionChoiceDtoSchema)),
    options: z.optional(authoredNestedCollectionSchema(featureOptionDtoSchema)),
    restrictions: z.optional(facetAt('FEATURE', facetDtoSchema)),
    availableAtLevel: z.optional(z.number().check(z.int())),
    /** A Creature's Multiattack-style feature: the attack slots it opens for the turn (D93). */
    attackSlots: z.optional(attackSlotSetDtoSchema)
  })
)

export type FeatureDto = z.infer<typeof featureDtoSchema>

/**
 * What publication asks of a document's Features. Publication only: stored documents are read with
 * the authored schema, which accepts a blank name.
 */
export const featuresPublicationSchema = lazySchema(() =>
  z.looseObject({
    features: z.optional(
      z
        .array(
          z.looseObject({
            label: z.string(),
            charges: z.optional(z.unknown()),
            grants: z.optional(
              z.looseObject({
                modifiers: z.optional(
                  z.array(z.looseObject({ valueDomainCode: z.optional(z.string()) }))
                )
              })
            )
          })
        )
        .check(
          z.superRefine((features, context) => {
            features.forEach(({ label, charges, grants }, index) => {
              if (!label.trim())
                context.addIssue({
                  code: 'custom',
                  path: [index, 'label'],
                  message: `Feature ${index + 1} needs a name.`
                })
              // The modifier spends a use of the Feature that grants it; with none it never applies.
              const spending = grants?.modifiers?.findIndex(
                ({ valueDomainCode }) => valueDomainCode === 'FAILED_SAVE_SUCCESS'
              )
              if (spending !== undefined && spending >= 0 && !charges)
                context.addIssue({
                  code: 'custom',
                  path: [index, 'grants', 'modifiers', spending, 'valueDomainCode'],
                  message: `Feature ${index + 1} needs uses: turning a failed save into a success spends one.`
                })
            })
          })
        )
    )
  })
)

/** Refuses on a Creature or a Vehicle the parts of its features that nothing reads for it. */
export const validateFeaturesHeldBy =
  (holder: FeatureHolder) =>
  (
    { features = [] }: { features?: z.infer<typeof featureDtoSchema>[] },
    context: z.core.$RefinementCtx
  ) => {
    for (const { path, message } of unreadFeatureParts(holder, features))
      context.addIssue({ code: 'custom', path: ['features', ...path], message })
  }

import type { SpellAuthored } from '@artificer-toolkit/shared/authored'
import { misstatedCastingEffects } from '@artificer-toolkit/shared/compilers'
import { formatCastingTime } from '@artificer-toolkit/shared/subjects/core'
import { z, lazySchema } from '../zod.js'

import { castingTimeDtoSchema } from './castingTime.js'
import { spellEffectDtoSchema } from '../effects/effect.js'
import {
  authoredIdentifierSchema,
  authoredNestedCollectionSchema,
  authoredReferenceCollectionSchema,
  authoredRichTextSchema,
  authoredShortTextSchema
} from '../shared/authoredLimits.js'
import {
  authoredRecordStatusSchema,
  spellAttributeSchema,
  spellComponentSchema
} from '../shared/enums.js'

/**
 * An Effect that answers a reaction trigger and states no activation is cast as that reaction, so
 * the spell's casting time must be a reaction (D243).
 */
function checkReactionCastingEffects(
  spell: Pick<SpellAuthored, 'castingTime' | 'effects'>,
  context: z.core.$RefinementCtx
) {
  if (spell.castingTime.unit === 'REACTION') return
  spell.effects?.forEach(({ invocation }, index) => {
    if (invocation.kind !== 'PASSIVE' && invocation.reactionTrigger && !invocation.activation)
      context.addIssue({
        code: 'custom',
        path: ['effects', index, 'invocation', 'reactionTrigger'],
        message: `Effect ${index + 1} answers a reaction trigger, so the spell is cast as a reaction. Set the spell's casting time to Reaction, or remove the effect's reaction trigger.`
      })
  })
}

/**
 * An Effect that happens as the spell is cast takes the spell's casting time, so it may not state
 * a different activation (D243). Checked when a spell is published: stored spells stay readable.
 */
function checkCastingEffectActivations(
  spell: Pick<SpellAuthored, 'castingTime' | 'effects'>,
  context: z.core.$RefinementCtx
) {
  const misstated = new Set(misstatedCastingEffects(spell))
  spell.effects?.forEach((effect, index) => {
    if (misstated.has(effect))
      context.addIssue({
        code: 'custom',
        path: ['effects', index, 'invocation', 'activation'],
        message: `Effect ${index + 1} happens when the spell is cast, so it takes the spell's casting time (${formatCastingTime(spell.castingTime)}). Clear its "Action used". If the caster uses this effect on a later turn instead, name it as the "Effect Repeated" of an offer on the effect that starts the spell.`
      })
  })
}

const spellAuthoredDtoObject = lazySchema(() =>
  z.object({
    kind: z.literal('SPELL'),
    id: authoredIdentifierSchema,
    label: authoredShortTextSchema,
    status: z.optional(authoredRecordStatusSchema),
    attributes: z.optional(authoredReferenceCollectionSchema(spellAttributeSchema)),
    components: z.optional(authoredReferenceCollectionSchema(spellComponentSchema)),
    description: authoredRichTextSchema,
    castingTime: castingTimeDtoSchema,
    effects: z.optional(authoredNestedCollectionSchema(spellEffectDtoSchema)),
    level: z.number().check(z.int()).check(z.gte(0)).check(z.lte(9)),
    classIds: authoredReferenceCollectionSchema(authoredIdentifierSchema),
    magicSchoolId: authoredIdentifierSchema,
    materialDescription: z.optional(authoredRichTextSchema),
    userId: authoredIdentifierSchema,
    systemId: authoredIdentifierSchema
  })
)

export const spellAuthoredDtoSchema = lazySchema(() =>
  spellAuthoredDtoObject.check(z.superRefine(checkReactionCastingEffects))
)

/** The Spell a publication (platform seed or owner publish) may commit. */
export const spellPublicationDtoSchema = lazySchema(() =>
  spellAuthoredDtoSchema.check(z.superRefine(checkCastingEffectActivations))
)

export type SpellAuthoredDto = z.infer<typeof spellAuthoredDtoSchema>

export const spellAuthoringInputDtoSchema = lazySchema(() =>
  z
    .extend(spellAuthoredDtoObject, { userId: z.optional(authoredIdentifierSchema) })
    .check(z.superRefine(checkReactionCastingEffects))
)

export type SpellAuthoringInputDto = z.infer<typeof spellAuthoringInputDtoSchema>

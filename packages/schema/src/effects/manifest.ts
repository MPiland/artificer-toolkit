import type { SummonStatBlockAuthored } from '@artificer-toolkit/shared/authored'
import { z, lazySchema } from '../zod.js'
import { heldEscapeDcDtoSchema } from './check.js'
import { zoneMoveDtoSchema } from './effectOffer.js'
import { manifestDestructionCriterionDtoSchema } from './destructionCriterion.js'
import { manifestNestedBehaviorDtoSchema } from './effect.js'
import { modifierGrantDtoSchema } from '../grants/modifier.js'
import { shapeDtoSchema } from '../shared/shape.js'
import { speedDtoSchema } from '../shared/speed.js'
import { numericExprSchema } from '../shared/numericExpr.js'
import { createBreakpointScalingDtoSchema } from '../shared/scaling.js'
import {
  lengthUnitCodeSchema,
  manifestBlockingRuleSchema,
  manifestRequiredSightSchema
} from '../shared/enums.js'
import { systemCoreCodeSchema } from '../shared/systemCoreCode.js'
import {
  authoredIdentifierSchema,
  authoredLengthAmountSchema,
  authoredNestedCollectionSchema,
  authoredNonnegativeNumberSchema,
  authoredPlainTextSchema,
  authoredPositiveLengthAmountSchema,
  authoredReferenceCollectionSchema,
  authoredShortTextSchema
} from '../shared/authoredLimits.js'

/**
 * One form the caster may give the chosen creatures (Giant Insect: centipedes, spiders, wasps or a
 * scorpion): the Creature they become and how many the option allows.
 */
const manifestCreatureFormDtoSchema = lazySchema(() =>
  z.object({
    id: authoredIdentifierSchema,
    order: z.number().check(z.int()),
    label: authoredShortTextSchema,
    creatureId: z.optional(authoredIdentifierSchema),
    statBlock: z.optional(summonStatBlockDtoSchema),
    maxTargets: z.number().check(z.int()).check(z.positive()),
    maxTargetsScaling: z.optional(
      createBreakpointScalingDtoSchema(
        z.object({ amount: z.number().check(z.int()).check(z.positive()) })
      )
    ),
    speeds: z.optional(authoredNestedCollectionSchema(speedDtoSchema))
  })
)

/**
 * The rule a caster-chosen Creature must meet to be a form (Polymorph: a beast whose challenge rating
 * does not exceed the target's), checked at cast against the System creature corpus. A `SCALED` cap
 * (Wild Shape) is the authored cap below every breakpoint row, and the row the caster's level reaches
 * above it; its rows replace the cap and the excluded speeds together.
 */
const manifestCreatureFormFilterDtoSchema = lazySchema(() =>
  z.object({
    id: authoredIdentifierSchema,
    creatureTypeId: z.optional(authoredIdentifierSchema),
    challengeRatingCapKind: z.enum(['TARGET', 'FIXED', 'SCALED']),
    maxChallengeRatingId: z.optional(authoredIdentifierSchema),
    excludedSpeedIds: z.optional(authoredReferenceCollectionSchema(authoredIdentifierSchema)),
    scaling: z.optional(
      createBreakpointScalingDtoSchema(
        z.object({
          maxChallengeRatingId: authoredIdentifierSchema,
          excludedSpeedIds: z.optional(authoredReferenceCollectionSchema(authoredIdentifierSchema))
        })
      )
    )
  })
)

/**
 * A continuous bonus a zone gives the creatures standing in it (D155: Aura of Protection): added to
 * every saving throw of an occupant its disposition filter matches, while the zone is unsuppressed. A
 * source ability modifier is resolved against the zone's source when it is placed, then pinned.
 */
const manifestOccupantSaveBonusDtoSchema = lazySchema(() => {
  const shared = {
    id: authoredIdentifierSchema,
    domain: z.literal('EVERY_SAVING_THROW'),
    dispositionFilter: z.literal('ALLIES_AND_SOURCE')
  }
  return z.union([
    z.object({
      ...shared,
      amountKind: z.literal('FIXED'),
      amount: z.number().check(z.int()).check(z.positive())
    }),
    z.object({
      ...shared,
      amountKind: z.literal('SOURCE_ABILITY_MODIFIER'),
      ability: systemCoreCodeSchema,
      minimum: z.optional(z.number().check(z.int()))
    })
  ])
})

/**
 * Conditions a zone keeps off the creatures standing in it (D155 amendment: Aura of Courage): an
 * occupant its disposition filter matches cannot be given them while the zone holds it and its
 * Character source is conscious.
 */
const manifestOccupantConditionImmunityDtoSchema = lazySchema(() =>
  z.object({
    id: authoredIdentifierSchema,
    conditionTypeIds: authoredReferenceCollectionSchema(authoredIdentifierSchema).check(
      z.minLength(1)
    ),
    dispositionFilter: z.literal('ALLIES_AND_SOURCE')
  })
)

export const manifestLightDtoSchema = lazySchema(() =>
  z.object({
    bright: z.object({
      amount: authoredLengthAmountSchema,
      unit: lengthUnitCodeSchema
    }),
    dimAdditional: z.object({
      amount: authoredLengthAmountSchema,
      unit: lengthUnitCodeSchema
    })
  })
)

/** Where a manifestation sits: its caster, the primary target, a placed space or a touched object. */
export const manifestAttachmentKindSchema = lazySchema(() =>
  z.enum(['SOURCE', 'PRIMARY_TARGET', 'PLACED_SPACE', 'TOUCHED_OBJECT'])
)

/** The rules an object manifestation's authored properties name. */
export const manifestPropertyKindSchema = lazySchema(() =>
  z.enum([
    'NO_HEAT',
    'NO_OXYGEN_USE',
    'CANNOT_BE_SMOTHERED',
    'CANNOT_BE_QUENCHED',
    'CAN_BE_COVERED_OR_HIDDEN'
  ])
)

const manifestProximityRuleDtoSchema = lazySchema(() =>
  z.object({
    id: authoredIdentifierSchema,
    events: authoredReferenceCollectionSchema(z.enum(['MOVE_WITHIN', 'START_TURN'])).check(
      z.minLength(1)
    ),
    distance: z.object({
      amount: authoredLengthAmountSchema,
      unit: lengthUnitCodeSchema
    }),
    requiresSight: z.boolean(),
    behavior: z.lazy(() => manifestNestedBehaviorDtoSchema)
  })
)

const summonAbilityScoresDtoSchema = lazySchema(() =>
  z.record(systemCoreCodeSchema, numericExprSchema)
)

/** When a summon acts (D200); absent means on its owner's turn. */
const summonTurnTimingSchema = lazySchema(() =>
  z.enum(['OWNER_TURN', 'AFTER_OWNER', 'OWN_INITIATIVE'])
)

const summonDamageabilityKindSchema = lazySchema(() =>
  z.enum(['NORMAL', 'INVULNERABLE', 'SPECIAL'])
)

/**
 * The body rules a conjured creature's Run actor keeps in its snapshot (`buildEncounterSummon`),
 * read from its stat block with the defaults resolved: whether damage reaches it, and whether its
 * token fills its space.
 */
export const summonBodyDtoSchema = lazySchema(() =>
  z.strictObject({
    damageabilityKind: summonDamageabilityKindSchema,
    occupiesSpace: z.boolean(),
    /** The creature's summon says it makes no attack of its own. */
    cannotAttack: z.optional(z.literal(true))
  })
)

const summonAttackDtoSchema = lazySchema(() =>
  z.object({
    id: authoredIdentifierSchema,
    order: z.number().check(z.int()),
    label: authoredShortTextSchema,
    attackBonus: z.number().check(z.int()),
    reachFeet: z.number().check(z.int()).check(z.positive()),
    damageTypeId: authoredIdentifierSchema,
    diceConfig: authoredShortTextSchema
  })
)

const SUMMON_GRANT_DOMAINS: ReadonlySet<string> = new Set([
  'DAMAGE_VULNERABILITY',
  'DAMAGE_RESISTANCE',
  'DAMAGE_IMMUNITY',
  'CONDITION_IMMUNITY'
])

/**
 * A conjured creature applies its defenses; any other modifier would do nothing, so it is refused.
 * Typed by name, so a schema that holds a stat block does not restate every modifier domain.
 */
const summonGrantsDtoSchema: z.ZodMiniType<NonNullable<SummonStatBlockAuthored['grants']>> =
  lazySchema(() =>
    z.object({
      modifiers: z.optional(
        authoredNestedCollectionSchema(modifierGrantDtoSchema).check(
          z.superRefine((modifiers, ctx) => {
            modifiers.forEach(({ valueDomainCode }, index) => {
              if (!SUMMON_GRANT_DOMAINS.has(valueDomainCode))
                ctx.addIssue({
                  code: 'custom',
                  message:
                    "A summoned creature's stat block grants only resistances, immunities and vulnerabilities.",
                  path: [index, 'valueDomainCode']
                })
            })
          })
        )
      )
    })
  )

export const summonStatBlockDtoSchema = lazySchema(() =>
  z.object({
    creatureTypeId: z.optional(authoredIdentifierSchema),
    size: z.optional(systemCoreCodeSchema),
    attacks: z.optional(authoredNestedCollectionSchema(summonAttackDtoSchema)),
    armorClass: z.optional(numericExprSchema),
    armorClassNote: z.optional(authoredPlainTextSchema),
    hitPoints: z.optional(numericExprSchema),
    speeds: z.optional(authoredNestedCollectionSchema(speedDtoSchema)),
    abilityScores: z.optional(summonAbilityScoresDtoSchema),
    senses: z.optional(authoredReferenceCollectionSchema(authoredShortTextSchema)),
    passivePerception: z.optional(numericExprSchema),
    grants: z.optional(summonGrantsDtoSchema),
    damageabilityKind: z.optional(summonDamageabilityKindSchema),
    visibilityKind: z.optional(z.enum(['VISIBLE', 'INVISIBLE', 'SPECIAL'])),
    occupiesSpace: z.optional(z.boolean())
  })
)
export type SummonStatBlockDto = z.infer<typeof summonStatBlockDtoSchema>

export const manifestDtoSchema: z.ZodMiniType = lazySchema(() =>
  z.lazy(() => {
    const manifestInteractionKindSchema = z.enum([
      'ENTER_OR_PASS_THROUGH',
      'MOVE_ACROSS',
      'ENTER_SPACE',
      'LEAVE_SPACE',
      'START_TURN_IN_SPACE',
      'END_TURN_IN_SPACE',
      'START_OF_SOURCE_TURN',
      'MELEE_HIT_ON_SOURCE',
      'SOURCE_HIT',
      'TARGET_TAKES_FIRE_DAMAGE',
      'START_OF_ATTACHED_TARGET_TURN',
      'END_OF_ATTACHED_TARGET_NEXT_TURN'
    ])
    const attachmentKindSchema = manifestAttachmentKindSchema
    const baseSchema = z.object({
      id: authoredIdentifierSchema,
      effectKind: z.literal('MANIFEST'),
      label: z.optional(authoredShortTextSchema),
      shape: z.optional(shapeDtoSchema),
      attachmentKind: z.optional(attachmentKindSchema),
      applicationTargetKind: z.optional(z.enum(['WEAPON', 'AMMUNITION'])),
      applicationCount: z.optional(z.number().check(z.int()).check(z.positive())),
      qualifyingDamageTypeIds: z.optional(
        authoredReferenceCollectionSchema(authoredIdentifierSchema)
      )
    })

    // WEAPON/OBJECT/ILLUSION; ZONE extends it with a required attachmentKind.
    const plainManifestSchema = z.extend(baseSchema, {
      manifestKind: z.enum(['WEAPON', 'OBJECT', 'ILLUSION']),
      behaviors: z.optional(authoredNestedCollectionSchema(manifestNestedBehaviorDtoSchema)),
      components: z.optional(
        authoredNestedCollectionSchema(
          z.object({
            id: authoredIdentifierSchema,
            order: z.number().check(z.int()),
            label: authoredShortTextSchema,
            region: z.optional(
              z.object({
                kind: z.literal('SIDE_BAND'),
                distance: z.object({
                  amount: authoredPositiveLengthAmountSchema,
                  unit: lengthUnitCodeSchema
                })
              })
            ),
            interactionKinds: z.optional(
              authoredReferenceCollectionSchema(manifestInteractionKindSchema)
            ),
            bypassAtHalfSpeed: z.optional(z.boolean()),
            choosesUnaffected: z.optional(z.boolean()),
            movementCostMultiplier: z.optional(z.number().check(z.positive())),
            perDistanceMoved: z.optional(
              z.object({ amount: authoredPositiveLengthAmountSchema, unit: lengthUnitCodeSchema })
            ),
            requiresFullyWithin: z.optional(z.boolean()),
            requiredSight: z.optional(
              authoredReferenceCollectionSchema(manifestRequiredSightSchema)
            ),
            automaticSaveSuccessImmunityDamageTypeId: z.optional(authoredIdentifierSchema),
            occupantSaveBonus: z.optional(manifestOccupantSaveBonusDtoSchema),
            occupantConditionImmunity: z.optional(manifestOccupantConditionImmunityDtoSchema),

            requiresIgnition: z.optional(z.boolean()),
            maxApplicationsPerTurn: z.optional(z.number().check(z.int()).check(z.positive())),
            maxApplicationsTotal: z.optional(z.number().check(z.int()).check(z.positive())),
            armorClass: z.optional(authoredNonnegativeNumberSchema),
            hitPoints: z.optional(authoredNonnegativeNumberSchema),
            behaviors: z.optional(authoredNestedCollectionSchema(manifestNestedBehaviorDtoSchema)),
            blockingRules: z.optional(
              authoredReferenceCollectionSchema(manifestBlockingRuleSchema)
            ),
            destructionCriteria: z.optional(
              authoredNestedCollectionSchema(manifestDestructionCriterionDtoSchema)
            ),
            releaseCriteria: z.optional(
              authoredNestedCollectionSchema(manifestDestructionCriterionDtoSchema)
            )
          })
        )
      ),
      componentsMustResolveInOrder: z.optional(z.boolean()),
      destructionMustResolveInOrder: z.optional(z.boolean()),
      destroyedComponentsRemainDestroyed: z.optional(z.boolean()),
      placementMustBeUnoccupied: z.optional(z.boolean()),
      invalidPlacementConsumesInvocation: z.optional(z.boolean()),
      designatedCreatureImmunity: z.optional(z.boolean()),
      maximumTargetSize: z.optional(systemCoreCodeSchema),
      excludesFormlessTargets: z.optional(z.boolean()),
      proximityRule: z.optional(manifestProximityRuleDtoSchema),
      light: z.optional(manifestLightDtoSchema),
      hollow: z.optional(z.boolean()),
      wallThickness: z.optional(
        z.object({
          amount: authoredPositiveLengthAmountSchema,
          unit: lengthUnitCodeSchema
        })
      ),
      spreadsAroundCorners: z.optional(z.boolean()),
      obscurementKind: z.optional(z.enum(['LIGHT', 'HEAVY'])),
      properties: z.optional(authoredReferenceCollectionSchema(manifestPropertyKindSchema)),
      destructionCriteria: z.optional(
        authoredNestedCollectionSchema(manifestDestructionCriterionDtoSchema)
      ),
      suppressionImmunities: z.optional(
        authoredReferenceCollectionSchema(z.literal('ANTIMAGIC_FIELD'))
      )
    })

    return z.discriminatedUnion('manifestKind', [
      z.extend(baseSchema, {
        manifestKind: z.literal('CREATURE'),
        forms: z.optional(authoredNestedCollectionSchema(manifestCreatureFormDtoSchema)),
        formFilter: z.optional(manifestCreatureFormFilterDtoSchema),
        excessDamageCarriesOver: z.optional(z.boolean()),
        /** The holder's own ability scores the form keeps (Wild Shape: Intelligence, Wisdom, Charisma). */
        retainedAbilityDefinitionIds: z.optional(
          authoredReferenceCollectionSchema(authoredIdentifierSchema)
        ),
        /** The holder keeps its own proficiencies (Wild Shape); absent, the form's stat block replaces them (Polymorph). */
        retainsProficiencies: z.optional(z.boolean())
      }),
      z.extend(baseSchema, {
        manifestKind: z.literal('SUMMON'),
        /** System Creatures the caster picks one of at cast, in place of a stat block (a familiar). */
        forms: z.optional(authoredNestedCollectionSchema(manifestCreatureFormDtoSchema)),
        /** Creature Types the caster picks one of to replace the chosen form's. */
        creatureTypeIds: z.optional(authoredReferenceCollectionSchema(authoredIdentifierSchema)),
        /** The creature makes no attack of its own; one its owner's grant delegates still resolves. */
        cannotAttack: z.optional(z.boolean()),
        turnTiming: z.optional(summonTurnTimingSchema),
        /** When the effect holding it ends, the creature stays and turns hostile toward its owner's allies. */
        turnsHostileOnRelease: z.optional(z.boolean()),
        statBlock: z.optional(summonStatBlockDtoSchema),
        behaviors: z.optional(authoredNestedCollectionSchema(manifestNestedBehaviorDtoSchema))
      }),
      plainManifestSchema,
      z.extend(plainManifestSchema, {
        manifestKind: z.literal('ZONE'),
        attachmentKind: attachmentKindSchema,
        camouflage: z.optional(z.object({ spotDc: heldEscapeDcDtoSchema })),
        move: z.optional(zoneMoveDtoSchema)
      })
    ])
  })
)

export type ManifestDto = z.infer<typeof manifestDtoSchema>

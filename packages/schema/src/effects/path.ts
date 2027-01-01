import { z, convexOpaqueSchema, lazySchema } from '../zod.js'
import { facetPlaceIssues, pathFacetPlace } from '@artificer-toolkit/shared/core'

import { modifierGrantDtoSchema } from '../grants/modifier.js'
import { effectOffersDtoSchema } from './effectOffer.js'
import { grantedActionsDtoSchema } from './grantedAction.js'
import { applyGrantDtoSchema } from './applyGrant.js'
import { conditionDtoSchema } from './condition.js'
import { damageDtoSchema } from './damage.js'
import { hitPointMaximumReductionDtoSchema } from './hitPointMaximumReduction.js'
import { scalarReductionDtoSchema } from './scalarReduction.js'
import { forcedMovementDtoSchema } from './forcedMovement.js'
import { createFollowUpSaveDtoSchema, failedByDtoSchema } from './followUpSave.js'
import { resultBlockGateDtoSchema } from './resultBlockGate.js'
import { createFollowUpCheckDtoSchema } from './followUpCheck.js'
import { healDtoSchema } from './heal.js'
import { manifestDtoSchema } from './manifest.js'
import { manualAdjudicationDtoSchema } from './manualAdjudication.js'
import { movementRuleDtoSchema } from './movementRule.js'
import { actionEconomyRuleDtoSchema } from './actionEconomyRule.js'
import { stabilizeDtoSchema } from './stabilize.js'
import { killDtoSchema } from './kill.js'
import { hitPointsToZeroDtoSchema } from './hitPointsToZero.js'
import { reviveDtoSchema } from './revive.js'
import { restoreResourceDtoSchema } from './restoreResource.js'
import { spellSlotExchangeDtoSchema } from './spellSlotExchange.js'
import { telepathicLinkDtoSchema } from './telepathicLink.js'
import { plantPortalDtoSchema } from './plantPortal.js'
import { actorRelationshipDtoSchema } from './actorRelationship.js'
import { activationDtoSchema } from './activation.js'
import { checkChoiceDtoSchema, heldEscapeDcDtoSchema } from './check.js'
import { concealFromObserversDtoSchema } from './concealFromObservers.js'
import { removeFromPlayDtoSchema } from './removeFromPlay.js'
import { detectConcealedDtoSchema } from './detectConcealed.js'
import { cancelTriggeringEventDtoSchema } from './cancelTriggeringEvent.js'
import { imposeRollModeOnTriggeringRollDtoSchema } from './imposeRollModeOnTriggeringRoll.js'
import { subtractFromTriggeringRollDtoSchema } from './subtractFromTriggeringRoll.js'
import { sourceImmunityDtoSchema } from './sourceImmunity.js'
import { releaseChosenItemDtoSchema } from './releaseChosenItem.js'
import { endEffectsDtoSchema } from './endEffects.js'
import { degradeEquipmentDtoSchema } from './degradeEquipment.js'
import { targetingDtoSchema } from './targeting.js'
import { systemCoreCodeSchema } from '../shared/systemCoreCode.js'
import { teleportDtoSchema } from './teleport.js'
import { durationDtoSchema } from '../shared/duration.js'
import { activeEffectUsesSchema } from '../shared/activeRuleEffectLifecycle.js'
import {
  activationCodeSchema,
  equipmentCategoryCodeSchema,
  equipmentPropertyCodeSchema,
  pathCodeSchema,
  pathGroupTypeSchema,
  pathLifecycleRecurringKindSchema,
  pathLifecycleReturnsOnSchema,
  pathLifecycleExclusivitySchema,
  pathLifecycleTurnAnchorDtoSchema,
  pathOriginKindSchema,
  pathRollTableKindSchema,
  pathUsageSchema
} from '../shared/enums.js'
import { facetDtoSchema, type FacetDto } from '../shared/facet.js'
import { rangeDtoSchema } from '../shared/range.js'
import { postgresUuidSchema } from '../shared/postgresUuid.js'
import { damageTypeFilterDtoSchema, pathLifecycleEndTriggersDtoSchema } from '../shared/reaction.js'
import {
  authoredIdentifierSchema,
  authoredNestedCollectionSchema,
  authoredReferenceCollectionSchema,
  authoredRichTextSchema,
  authoredShortTextSchema
} from '../shared/authoredLimits.js'

const createOutcomePayloadDtoSchema = ({ includeManifest }: { includeManifest: boolean }) => {
  const outcomePayloadDtoSchema: z.ZodMiniType = z.lazy(() =>
    // Common manual leaves avoid failed parsing of the deeper recursive branches.
    z.union(
      includeManifest
        ? [
            manualAdjudicationDtoSchema,
            damageDtoSchema,
            hitPointMaximumReductionDtoSchema,
            scalarReductionDtoSchema,
            conditionDtoSchema,
            healDtoSchema,
            applyGrantDtoSchema,
            forcedMovementDtoSchema,
            teleportDtoSchema,
            z.lazy(() => manifestDtoSchema),
            createFollowUpSaveDtoSchema(outcomePayloadDtoSchema),
            createFollowUpCheckDtoSchema(outcomePayloadDtoSchema),
            movementRuleDtoSchema,
            actionEconomyRuleDtoSchema,
            stabilizeDtoSchema,
            killDtoSchema,
            hitPointsToZeroDtoSchema,
            reviveDtoSchema,
            restoreResourceDtoSchema,
            spellSlotExchangeDtoSchema,
            telepathicLinkDtoSchema,
            plantPortalDtoSchema,
            actorRelationshipDtoSchema,
            concealFromObserversDtoSchema,
            removeFromPlayDtoSchema,
            detectConcealedDtoSchema,
            cancelTriggeringEventDtoSchema,
            subtractFromTriggeringRollDtoSchema,
            imposeRollModeOnTriggeringRollDtoSchema,
            sourceImmunityDtoSchema,
            releaseChosenItemDtoSchema,
            endEffectsDtoSchema,
            degradeEquipmentDtoSchema
          ]
        : [
            manualAdjudicationDtoSchema,
            damageDtoSchema,
            hitPointMaximumReductionDtoSchema,
            scalarReductionDtoSchema,
            conditionDtoSchema,
            healDtoSchema,
            applyGrantDtoSchema,
            forcedMovementDtoSchema,
            teleportDtoSchema,
            createFollowUpSaveDtoSchema(outcomePayloadDtoSchema),
            createFollowUpCheckDtoSchema(outcomePayloadDtoSchema),
            movementRuleDtoSchema,
            actionEconomyRuleDtoSchema,
            stabilizeDtoSchema,
            killDtoSchema,
            hitPointsToZeroDtoSchema,
            reviveDtoSchema,
            restoreResourceDtoSchema,
            spellSlotExchangeDtoSchema,
            telepathicLinkDtoSchema,
            plantPortalDtoSchema,
            actorRelationshipDtoSchema,
            concealFromObserversDtoSchema,
            removeFromPlayDtoSchema,
            detectConcealedDtoSchema,
            cancelTriggeringEventDtoSchema,
            subtractFromTriggeringRollDtoSchema,
            imposeRollModeOnTriggeringRollDtoSchema,
            sourceImmunityDtoSchema,
            releaseChosenItemDtoSchema,
            endEffectsDtoSchema,
            degradeEquipmentDtoSchema
          ]
    )
  )

  return outcomePayloadDtoSchema
}

export const pathLifecycleDtoSchema = lazySchema(() =>
  z.object({
    recurringKind: z.optional(pathLifecycleRecurringKindSchema),
    turnAnchor: z.optional(pathLifecycleTurnAnchorDtoSchema),
    endTriggers: z.optional(pathLifecycleEndTriggersDtoSchema),
    /** Condition type ids; the effect ends early while its holder has any of them. */
    endOnConditionIds: z.optional(authoredReferenceCollectionSchema(postgresUuidSchema)),
    /** See `PathLifecycleAuthored.returnsOn`. */
    returnsOn: z.optional(pathLifecycleReturnsOnSchema),
    /** The holder may end the effect themselves, at the cost of this activation. */
    holderEnd: z.optional(z.strictObject({ activation: activationCodeSchema })),
    /** See `PathLifecycleAuthored.endsWithHeldEffectId`. */
    endsWithHeldEffectId: z.optional(authoredIdentifierSchema),
    /** See `PathLifecycleAuthored.fromSourceOnly`. */
    fromSourceOnly: z.optional(z.boolean()),
    /** See `PathLifecycleAuthored.exclusivity`. */
    exclusivity: z.optional(pathLifecycleExclusivitySchema),
    /** See `PathLifecycleAuthored.uses`. */
    uses: z.optional(activeEffectUsesSchema),
    /** See `PathLifecycleAuthored.activeOnlyOnFinalAnchorTurn`. */
    activeOnlyOnFinalAnchorTurn: z.optional(z.boolean()),
    /** The zone holds the condition (D146); see `PathLifecycleAuthored.heldBySource`. */
    heldBySource: z.optional(z.boolean()),
    /** The check a creature the zone holds may make to free itself. */
    escape: z.optional(
      z.object({
        activation: activationDtoSchema,
        checks: checkChoiceDtoSchema,
        dc: heldEscapeDcDtoSchema
      })
    ),
    /** What the holder is left with when the effect ends; see `PathLifecycleAuthored.onEnd`. */
    onEnd: z.optional(
      z.object({
        turns: z.number().check(z.int()).check(z.gte(1)).check(z.lte(255)),
        modifiers: authoredNestedCollectionSchema(modifierGrantDtoSchema)
      })
    ),
    /** The d20 that gates the held outcomes each turn; see `PathLifecycleAuthored.turnEndGate`. */
    turnEndGate: z.optional(
      z.object({ minimumRoll: z.number().check(z.int()).check(z.gte(2)).check(z.lte(20)) })
    ),
    /** Actions the holder may take while the effect is held; see `PathLifecycleAuthored.grantedActions`. */
    grantedActions: z.optional(grantedActionsDtoSchema),
    /** Choices offered beside the holder's turns; see `PathLifecycleAuthored.effectOffers`. */
    effectOffers: z.optional(effectOffersDtoSchema)
  })
)

/** See `PathChosenItemAuthored`. */
export const pathChosenItemDtoSchema = lazySchema(() =>
  z.strictObject({
    category: z.optional(equipmentCategoryCodeSchema),
    requiredProperties: z.optional(authoredReferenceCollectionSchema(equipmentPropertyCodeSchema)),
    excludedProperties: z.optional(authoredReferenceCollectionSchema(equipmentPropertyCodeSchema)),
    equipmentIds: z.optional(authoredReferenceCollectionSchema(postgresUuidSchema))
  })
)

const choiceOptionMetadataDtoSchema = lazySchema(() =>
  z.object({
    label: authoredShortTextSchema,
    description: authoredRichTextSchema
  })
)

const createResultBlockDtoSchema = (outcomePayloadDtoSchema: z.ZodMiniType) =>
  z.object({
    id: authoredIdentifierSchema,
    order: z.number().check(z.int()),
    resultKind: z.enum(['SINGLE', 'SEQUENCE']),
    maintenanceDefinitionId: z.optional(postgresUuidSchema),
    duration: z.optional(durationDtoSchema),
    lifecycle: z.optional(pathLifecycleDtoSchema),
    gate: z.optional(resultBlockGateDtoSchema),
    suppressedByDamageTypeIds: z.optional(damageTypeFilterDtoSchema),
    outcomes: authoredNestedCollectionSchema(outcomePayloadDtoSchema)
  })

export const PATH_RESTRICTIONS_MESSAGE =
  "Only an ON_HIT or ON_CRIT path, an activated action's ON_USE path, or a save result path that checks its target's creature type, size or hit points can carry restrictions."

export const MANIFEST_BEHAVIOR_RESTRICTIONS_MESSAGE =
  "Restrictions cannot be used on a manifest's behavior."

/** A path's restrictions may ask only what its path code can read (`PATH_FACET_PLACE`). */
function checkPathRestrictionPlace(
  path: { pathCode: string; restrictions?: FacetDto },
  context: z.core.$RefinementCtx
) {
  if (!path.restrictions) return
  const place = pathFacetPlace(path.pathCode)
  const issues = place
    ? facetPlaceIssues(place, path.restrictions)
    : [{ path: [], message: PATH_RESTRICTIONS_MESSAGE }]
  for (const issue of issues)
    context.addIssue({
      code: 'custom',
      path: ['restrictions', ...issue.path],
      message: issue.message
    })
}

const createPathDtoSchema = (outcomePayloadDtoSchema: z.ZodMiniType) => {
  // Typed loosely here: spelling the block out in every entry overflows the compiler's type printer.
  const resultBlockDtoSchema: z.ZodMiniType = z.lazy(() =>
    createResultBlockDtoSchema(outcomePayloadDtoSchema)
  )
  const resultBlocksDtoSchema = authoredNestedCollectionSchema(resultBlockDtoSchema).check(
    z.minLength(1)
  )

  const choiceOptionDtoSchema = z.object({
    id: authoredIdentifierSchema,
    order: z.number().check(z.int()),
    groupType: z.optional(z.literal(pathGroupTypeSchema._zod.def.entries.CHOICE)),
    ...choiceOptionMetadataDtoSchema.shape,
    initiatorCheckInfluence: z.optional(systemCoreCodeSchema),
    /** See `PathChoiceOptionAuthored.requiresOptionalRule`. */
    requiresOptionalRule: z.optional(z.strictObject({ definitionId: postgresUuidSchema })),
    resultBlocks: resultBlocksDtoSchema
  })

  const hitPointTierRowDtoSchema = z.object({
    id: authoredIdentifierSchema,
    order: z.number().check(z.int()),
    atMost: z.number().check(z.int()).check(z.gte(1)),
    resultBlocks: resultBlocksDtoSchema
  })

  const failedByTierRowDtoSchema = z.object({
    id: authoredIdentifierSchema,
    order: z.number().check(z.int()),
    failedBy: failedByDtoSchema,
    resultBlocks: resultBlocksDtoSchema
  })

  const rollTableRowResolutionDtoSchema = z.discriminatedUnion('resolutionKind', [
    z.object({
      resolutionKind: z.literal('RESULT'),
      resultBlocks: resultBlocksDtoSchema
    }),
    z.object({
      resolutionKind: z.literal('REPEAT_TABLE'),
      repeat: z.object({
        count: z.number().check(z.int()).check(z.gte(1)).check(z.lte(100)),
        rerollValues: authoredNestedCollectionSchema(
          z.object({
            id: authoredIdentifierSchema,
            order: z.number().check(z.int()),
            value: z.number().check(z.int())
          })
        )
      })
    })
  ])

  const exactRollTableRowDtoSchema = z.intersection(
    z.object({
      id: authoredIdentifierSchema,
      order: z.number().check(z.int()),
      rollValue: z.number()
    }),
    rollTableRowResolutionDtoSchema
  )

  const rangeRollTableRowDtoSchema = z.intersection(
    z.object({
      id: authoredIdentifierSchema,
      order: z.number().check(z.int()),
      rollRange: z.tuple([z.number(), z.number()])
    }),
    rollTableRowResolutionDtoSchema
  )

  return z.intersection(
    z
      .object({
        id: authoredIdentifierSchema,
        order: z.number().check(z.int()),
        pathCode: pathCodeSchema,
        groupType: pathGroupTypeSchema,
        originKind: z.optional(pathOriginKindSchema),
        restrictions: z.optional(facetDtoSchema),
        usage: z.optional(pathUsageSchema),
        rangeOverride: z.optional(rangeDtoSchema),
        targetingOverride: z.optional(targetingDtoSchema),
        chosenItem: z.optional(pathChosenItemDtoSchema)
      })
      .check(z.superRefine(checkPathRestrictionPlace)),
    z.union([
      z.object({
        selectionKind: z.literal('FIXED'),
        results: resultBlocksDtoSchema
      }),
      z.object({
        selectionKind: z.literal('CHOICE'),
        results: authoredNestedCollectionSchema(choiceOptionDtoSchema).check(z.minLength(1))
      }),
      z.object({
        selectionKind: z.literal('HIT_POINT_TIERS'),
        results: authoredNestedCollectionSchema(hitPointTierRowDtoSchema).check(z.minLength(1))
      }),
      z.object({
        selectionKind: z.literal('FAILED_BY_TIERS'),
        results: authoredNestedCollectionSchema(failedByTierRowDtoSchema).check(z.minLength(1))
      }),
      z.object({
        selectionKind: z.literal('ROLL_TABLE'),
        rollTableKind: z.literal(pathRollTableKindSchema._zod.def.entries.EXACT),
        dieConfig: authoredIdentifierSchema,
        results: authoredNestedCollectionSchema(exactRollTableRowDtoSchema).check(z.minLength(1))
      }),
      z.object({
        selectionKind: z.literal('ROLL_TABLE'),
        rollTableKind: z.literal(pathRollTableKindSchema._zod.def.entries.RANGE),
        dieConfig: authoredIdentifierSchema,
        results: authoredNestedCollectionSchema(rangeRollTableRowDtoSchema).check(z.minLength(1))
      })
    ])
  )
}

const outcomePayloadDtoSchema = lazySchema(() =>
  createOutcomePayloadDtoSchema({
    includeManifest: true
  })
)

const nonManifestOutcomePayloadDtoSchema = lazySchema(() =>
  createOutcomePayloadDtoSchema({
    includeManifest: false
  })
)

export const pathDtoSchema = lazySchema(() =>
  convexOpaqueSchema(createPathDtoSchema(outcomePayloadDtoSchema))
)
export const manifestBehaviorPathDtoSchema = lazySchema(() =>
  createPathDtoSchema(nonManifestOutcomePayloadDtoSchema).check(
    z.superRefine(({ restrictions }, context) => {
      // Its On Use paths admit no user, and its saves are frozen before their targets are known.
      if (restrictions)
        context.addIssue({
          code: 'custom',
          path: ['restrictions'],
          message: MANIFEST_BEHAVIOR_RESTRICTIONS_MESSAGE
        })
    })
  )
)

export type PathDto = z.infer<typeof pathDtoSchema>

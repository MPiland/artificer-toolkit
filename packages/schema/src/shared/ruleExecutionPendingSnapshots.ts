import { z, lazySchema } from '../zod.js'

import { checksumRuleDocument } from '@artificer-toolkit/shared/rules/checksum'

import { authoredIdentifierSchema, MAX_ENCOUNTER_ACTORS } from './authoredLimits.js'
import { rangeDtoSchema, type RangeDto } from './range.js'
import {
  MAX_FORCED_MOVEMENT_DESTINATIONS,
  spatialPointDtoSchema,
  type SpatialPointDto
} from './spatialFacts.js'
import { encounterInitiativePendingContextDtoSchema } from './ruleExecutionInitiativePending.js'
import {
  optionalCombatPassageContinuationDtoSchema,
  serverContestCheckPendingContextDtoSchema
} from './ruleExecutionOptionalCombatPending.js'
import {
  encounterFailedSaveChoicePinDtoSchema,
  heldDamageSaveDtoSchema,
  type HeldDamageSaveDto,
  failedSaveChoiceDecisionFields,
  validateEncounterFailedSaveChoicePin
} from './ruleExecutionFailedSaveChoice.js'
import {
  MAX_RULE_EXECUTION_AUTOMATIC_EVIDENCE_REQUESTS,
  serverRuleExecutionD20PolicyDtoSchema
} from './ruleExecutionEvidence.js'
import {
  encounterReactionOfferPendingContextDtoSchema,
  type EncounterReactionOfferPendingContextDto
} from './ruleExecutionReactionOffer.js'
import {
  movementPendingDamageSave,
  movementReactionPendingContextDtoSchema,
  spatialPendingContextDtoSchema
} from './ruleExecutionSpatialPendingContexts.js'
import {
  serverRuleExecutionPendingApplicationContextDtoSchema,
  type ServerRuleExecutionPendingApplicationContextDto
} from './ruleExecutionPendingApplication.js'
import {
  ruleExecutionPhaseReceiptsDtoSchema,
  serverRuleExecutionContinuationDtoSchema,
  serverInitiativeDeclarationRequestDtoSchema,
  type RuleExecutionPhaseReceiptsDto,
  type ServerRuleExecutionContinuationDto
} from './ruleExecutionProtocol.js'
import {
  ruleExecutionCapabilityKeySchema as capabilityKeySchema,
  ruleExecutionChecksumSchema as checksumSchema,
  ruleExecutionContractVersionSchema as contractVersionSchema,
  ruleExecutionIdentifierSchema as identifierSchema,
  ruleExecutionIntegerSchema as integerSchema,
  ruleExecutionLocalNodeIdSchema as localNodeIdSchema,
  ruleExecutionNonNegativeIntegerSchema as nonNegativeIntegerSchema,
  ruleExecutionPositiveIntegerSchema as positiveIntegerSchema,
  ruleExecutionUuidSchema as uuidSchema
} from './ruleExecutionPrimitives.js'
import { legendaryActionChoicePendingContextDtoSchema } from './ruleExecutionTurnPending.js'
import {
  encounterOnHitAuditDtoSchema,
  type EncounterOnHitAuditDto
} from './ruleExecutionOnHitChoice.js'
import {
  damageRerollCostDtoSchema,
  type DamageRerollCostDto
} from './ruleExecutionDamageRollWindow.js'
import {
  encounterFailedWardGateDtoSchema,
  encounterSettledIncomingGateDtoSchema,
  type EncounterFailedWardGateDto,
  type EncounterSettledIncomingGateDto
} from './ruleExecutionReactionChoice.js'

export type ServerKernelRuleExecutionPendingSnapshotDto = ServerRuleExecutionContinuationDto & {
  snapshotKind: 'KERNEL_EVIDENCE'
  optionalCombatSnapshotChecksum?: string | null
  applicationContext: ServerRuleExecutionPendingApplicationContextDto
  phaseReceipts?: RuleExecutionPhaseReceiptsDto
  /** One sealed Cleaving choice resumes after the concentration damage children finish. */
  deferredCleaving?: OptionalCombatCleavingChoicePendingContextDto
  /** The damage save failed, and waits for its creature's choice instead of its d20. */
  heldDamageSave?: HeldDamageSaveDto
}

/**
 * Aggregate-owned intent choice for Speed Factor initiative.  It retains the
 * same frozen Encounter root/staged participant snapshot as subsequent score
 * evaluation, but intentionally carries no executable graph or dice evidence.
 */
const initiativeDeclarationAggregateChoicePendingContextDtoSchema = lazySchema(() =>
  z
    .strictObject({
      kind: z.literal('ENCOUNTER_INITIATIVE_DECLARATION'),
      schemaVersion: z.literal(1),
      root: encounterInitiativePendingContextDtoSchema.shape.root,
      request: serverInitiativeDeclarationRequestDtoSchema
    })
    .check(
      z.superRefine((value, context) => {
        const participant = value.root.stagedInitiativeRoundState.participants.find(
          (candidate) => candidate.actorId === value.request.actorId
        )
        if (
          value.request.encounterId !== value.root.stagedInitiativeRoundState.round.encounterId ||
          value.request.round !== value.root.round ||
          !participant ||
          participant.version !== value.request.participantExpectedVersion
        ) {
          context.addIssue({
            code: 'custom',
            path: ['request'],
            message:
              'Initiative declaration request must bind its exact staged Encounter participant.'
          })
        }
      })
    )
)

/**
 * A completed action may expose one bounded, human-confirmed Cleaving step.
 * It retains facts only: the original action receipt is terminal and neither
 * executable graphs nor damage formulas cross this aggregate-choice boundary.
 */
type OptionalCombatCleavingChoicePendingContextDto = {
  kind: 'ENCOUNTER_OPTIONAL_COMBAT_CLEAVING'
  schemaVersion: 1
  parentOccurrenceId: string
  parentResultChecksum: string
  sourceActorId: string
  sourceControllerCharacterId: string | null
  action: {
    actionId: string
    publishedDefinitionId: string
    publishedDefinitionChecksum: string
    attackKind: 'MELEE' | 'RANGED' | 'OTHER'
    range: RangeDto
  }
  sourceCurrentness:
    | {
        kind: 'CHARACTER'
        actorId: string
        characterId: string
        streamVersion: number
        projectionChecksum: string
        mechanicalContextChecksum: string
      }
    | {
        kind: 'ENCOUNTER_ACTOR'
        actorId: string
        sourceRevision: number
        sourceVersionId: string
        sourceChecksum: string
        stateChecksum: string
      }
  initialTargetActorId: string
  chainStep: number
  optionalCombat: {
    definitionId: string
    definitionVersion: number
    definitionChecksum: string
  }
  scene: {
    sceneId: string
    sceneVersion: number
    effectiveGridChecksum: string
    sourceTokenId: string
  }
  originalAttack: { total: number; naturalRoll: number }
  damage: {
    sourceNodeId: string
    sourceOperationKey: string
    damageTypeId: string
    resolvedAmount: number
    appliedAmount: number
    remainingAmount: number
    envelopeChecksum: string
  }
  visitedTargetActorIds: string[]
  options: {
    optionId: string
    targetActorId: string
    targetTokenId: string
    targetActorVersion: number
    /** Exact mutable target state sealed when this option was offered. */
    targetStateChecksum: string
    armorClass: number
    footprintChecksum: string
  }[]
}

const optionalCombatCleavingChoicePendingContextDtoSchema = lazySchema(() =>
  z
    .strictObject({
      kind: z.literal('ENCOUNTER_OPTIONAL_COMBAT_CLEAVING'),
      schemaVersion: z.literal(1),
      parentOccurrenceId: uuidSchema,
      parentResultChecksum: checksumSchema,
      sourceActorId: uuidSchema,
      sourceControllerCharacterId: z.nullable(uuidSchema),
      /** Exact authored action facts revalidated before a Cleaving choice applies. */
      action: z.strictObject({
        actionId: identifierSchema,
        publishedDefinitionId: uuidSchema,
        publishedDefinitionChecksum: checksumSchema,
        attackKind: z.enum(['MELEE', 'RANGED', 'OTHER']),
        range: z.custom<RangeDto>((value) => rangeDtoSchema.safeParse(value).success)
      }),
      /**
       * Source facts are deliberately separate from the offered target options:
       * an old choice can never authorize a changed Character or Creature action.
       */
      sourceCurrentness: z.discriminatedUnion('kind', [
        z.strictObject({
          kind: z.literal('CHARACTER'),
          actorId: uuidSchema,
          characterId: uuidSchema,
          streamVersion: nonNegativeIntegerSchema,
          projectionChecksum: checksumSchema,
          mechanicalContextChecksum: checksumSchema
        }),
        z.strictObject({
          kind: z.literal('ENCOUNTER_ACTOR'),
          actorId: uuidSchema,
          sourceRevision: positiveIntegerSchema,
          sourceVersionId: uuidSchema,
          sourceChecksum: checksumSchema,
          stateChecksum: checksumSchema
        })
      ]),
      initialTargetActorId: uuidSchema,
      chainStep: z
        .number()
        .check(z.int())
        .check(z.gte(1))
        .check(z.lte(MAX_ENCOUNTER_ACTORS - 1)),
      optionalCombat: z.strictObject({
        definitionId: uuidSchema,
        definitionVersion: positiveIntegerSchema,
        definitionChecksum: checksumSchema
      }),
      scene: z.strictObject({
        sceneId: uuidSchema,
        sceneVersion: nonNegativeIntegerSchema,
        effectiveGridChecksum: checksumSchema,
        sourceTokenId: uuidSchema
      }),
      originalAttack: z.strictObject({
        total: integerSchema,
        naturalRoll: integerSchema.check(z.gte(1)).check(z.lte(20))
      }),
      damage: z
        .strictObject({
          sourceNodeId: localNodeIdSchema,
          sourceOperationKey: capabilityKeySchema,
          damageTypeId: uuidSchema,
          resolvedAmount: positiveIntegerSchema,
          appliedAmount: nonNegativeIntegerSchema,
          remainingAmount: positiveIntegerSchema,
          envelopeChecksum: checksumSchema
        })
        .check(
          z.superRefine((damage, context) => {
            if (damage.resolvedAmount - damage.appliedAmount !== damage.remainingAmount) {
              context.addIssue({
                code: 'custom',
                path: ['remainingAmount'],
                message: 'Cleaving must retain the exact finalized excess damage.'
              })
            }
          })
        ),
      visitedTargetActorIds: z
        .array(uuidSchema)
        .check(z.minLength(1))
        .check(z.maxLength(MAX_ENCOUNTER_ACTORS - 1)),
      options: z
        .array(
          z.strictObject({
            optionId: checksumSchema,
            targetActorId: uuidSchema,
            targetTokenId: uuidSchema,
            targetActorVersion: nonNegativeIntegerSchema,
            targetStateChecksum: checksumSchema,
            armorClass: nonNegativeIntegerSchema,
            footprintChecksum: checksumSchema
          })
        )
        .check(z.minLength(1))
        .check(z.maxLength(MAX_ENCOUNTER_ACTORS - 1))
    })
    .check(
      z.superRefine((value, context) => {
        if (
          value.sourceCurrentness.actorId !== value.sourceActorId ||
          value.action.attackKind !== 'MELEE'
        ) {
          context.addIssue({
            code: 'custom',
            path: ['sourceCurrentness'],
            message: 'Cleaving must retain the exact melee action source currentness.'
          })
        }
        const visited = new Set<string>()
        for (const [index, actorId] of value.visitedTargetActorIds.entries()) {
          if (visited.has(actorId)) {
            context.addIssue({
              code: 'custom',
              path: ['visitedTargetActorIds', index],
              message: 'Cleaving visited targets must be unique.'
            })
          }
          visited.add(actorId)
        }
        if (value.visitedTargetActorIds[0] !== value.initialTargetActorId) {
          context.addIssue({
            code: 'custom',
            path: ['visitedTargetActorIds', 0],
            message: 'Cleaving must retain its original defeated target as the chain root.'
          })
        }
        const options = new Set<string>()
        for (const [index, option] of value.options.entries()) {
          if (
            options.has(option.optionId) ||
            visited.has(option.targetActorId) ||
            option.targetActorId === value.sourceActorId
          ) {
            context.addIssue({
              code: 'custom',
              path: ['options', index],
              message: 'Cleaving options must be unique, unvisited, and non-self targets.'
            })
          }
          options.add(option.optionId)
        }
      })
    )
)

const serverKernelRuleExecutionPendingSnapshotObjectSchema = lazySchema(() =>
  z
    .extend(serverRuleExecutionContinuationDtoSchema, {
      snapshotKind: z.literal('KERNEL_EVIDENCE'),
      optionalCombatSnapshotChecksum: z.optional(z.nullable(checksumSchema)),
      applicationContext: serverRuleExecutionPendingApplicationContextDtoSchema,
      deferredCleaving: z.optional(optionalCombatCleavingChoicePendingContextDtoSchema),
      heldDamageSave: z.optional(heldDamageSaveDtoSchema),
      /**
       * Completed TEST evidence retained only while the bounded OUTCOME phase is
       * pending. This is receipt material, never an executable graph.
       */
      phaseReceipts: z.optional(z.lazy(() => ruleExecutionPhaseReceiptsDtoSchema))
    })
    .check(
      z.superRefine((snapshot, context) => {
        const movementDamageSave =
          snapshot.applicationContext.kind === 'ENCOUNTER_MOVEMENT_REACTION'
            ? movementPendingDamageSave(snapshot.applicationContext.phase)
            : null
        if (
          movementDamageSave &&
          (snapshot.occurrenceId === movementDamageSave.context.parentOccurrenceId ||
            (movementDamageSave.context.source === 'CONCENTRATION' &&
              (snapshot.graph.source.definitionId !==
                movementDamageSave.context.concentrationDefinition.id ||
                snapshot.graph.source.checksum !==
                  movementDamageSave.context.concentrationDefinition.checksum)) ||
            snapshot.request.kind !== 'INTEGER_RANGE' ||
            snapshot.request.min !== 1 ||
            snapshot.request.max !== 20)
        )
          context.addIssue({
            code: 'custom',
            path: ['applicationContext', 'phase'],
            message:
              'Movement damage-save evidence must retain its child continuation identity, exact graph, and d20 request.'
          })
        const heldSave =
          movementDamageSave?.context ??
          (snapshot.applicationContext.kind === 'ENCOUNTER_DAMAGE_SAVE_CHECK'
            ? snapshot.applicationContext
            : null)
        if (
          snapshot.heldDamageSave &&
          (snapshot.heldDamageSave.pin.targetActorId !== heldSave?.application.targetActorId ||
            snapshot.heldDamageSave.d20.requestId !== snapshot.request.requestId)
        )
          context.addIssue({
            code: 'custom',
            path: ['heldDamageSave'],
            message: 'A held damage save must be the one its occurrence rolled.'
          })
        // A damage save's d20 window pends in the save's place, so it keeps the save's deferred choice.
        const concentrationParent =
          snapshot.applicationContext.kind === 'ENCOUNTER_DAMAGE_SAVE_CHECK'
            ? snapshot.applicationContext
            : snapshot.applicationContext.kind === 'ENCOUNTER_D20_WINDOW' &&
                snapshot.applicationContext.source.kind === 'DAMAGE_SAVE_CHECK'
              ? snapshot.applicationContext.source.context
              : null
        if (
          snapshot.deferredCleaving &&
          (concentrationParent === null ||
            snapshot.deferredCleaving.parentOccurrenceId !==
              concentrationParent.parentOccurrenceId ||
            snapshot.optionalCombatSnapshotChecksum == null)
        )
          context.addIssue({
            code: 'custom',
            path: ['deferredCleaving'],
            message:
              'Deferred Cleaving requires its concentration parent and pinned optional-combat policy.'
          })
        if (
          snapshot.phaseReceipts &&
          (snapshot.phaseReceipts.length !== 1 || snapshot.phaseReceipts[0]?.phase !== 'TEST')
        ) {
          context.addIssue({
            code: 'custom',
            path: ['phaseReceipts'],
            message: 'A pending phased occurrence may retain only its completed TEST receipt.'
          })
        }
        const twoPhase =
          snapshot.applicationContext.kind === 'ENCOUNTER_ACTION' &&
          snapshot.applicationContext.twoPhase?.phase === 'OUTCOME'
            ? snapshot.applicationContext.twoPhase
            : null
        if (!twoPhase) return
        const receipt = snapshot.phaseReceipts?.[0]
        if (
          !receipt ||
          receipt.phase !== 'TEST' ||
          checksumRuleDocument(receipt.execution) !== twoPhase.testExecutionChecksum ||
          checksumRuleDocument(twoPhase.testExecution) !== twoPhase.testExecutionChecksum ||
          receipt.template.checksum !== twoPhase.testTemplateChecksum ||
          receipt.specializedChecksum !== receipt.execution.evidence.source.checksum ||
          checksumRuleDocument(receipt.execution) !== checksumRuleDocument(twoPhase.testExecution)
        )
          context.addIssue({
            code: 'custom',
            path: ['phaseReceipts'],
            message: 'Pending OUTCOME must retain its exact sealed TEST receipt.'
          })
      })
    )
)

const optionalCombatPassageChoiceOptionDtoSchema = lazySchema(() =>
  z.strictObject({
    optionId: checksumSchema,
    ruleKind: z.enum(['OVERRUN', 'TUMBLE', 'CLIMB_ONTO_LARGER_CREATURE']),
    economy: z.enum(['ACTION', 'BONUS_ACTION']),
    /** The check the mover rolls, for a rule that lets it choose between authored checks. */
    initiatorCheckDefinitionId: uuidSchema,
    initiatorCheckLabel: identifierSchema,
    definitionId: uuidSchema,
    definitionVersion: positiveIntegerSchema,
    definitionChecksum: checksumSchema,
    moduleKey: capabilityKeySchema,
    moduleContractVersion: contractVersionSchema
  })
)

const optionalCombatPassageChoicePendingContextDtoSchema = lazySchema(() =>
  z
    .strictObject({
      kind: z.literal('ENCOUNTER_MOVEMENT_PASSAGE_CHOICE'),
      schemaVersion: z.literal(1),
      movement: optionalCombatPassageContinuationDtoSchema,
      sourceActorId: uuidSchema,
      sourceTokenId: uuidSchema,
      sourceControllerCharacterId: z.nullable(uuidSchema),
      options: z
        .array(optionalCombatPassageChoiceOptionDtoSchema)
        .check(z.minLength(1))
        .check(z.maxLength(16)),
      optionsChecksum: checksumSchema
    })
    .check(
      z.superRefine((value, context) => {
        if (value.movement.root.tokenId !== value.sourceTokenId) {
          context.addIssue({
            code: 'custom',
            path: ['sourceTokenId'],
            message: 'Passage choice source token must own the sealed movement root.'
          })
        }
        const ids = new Set<string>()
        for (const [index, option] of value.options.entries()) {
          if (ids.has(option.optionId)) {
            context.addIssue({
              code: 'custom',
              path: ['options', index, 'optionId'],
              message: 'Passage choice options must have unique deterministic identities.'
            })
          }
          ids.add(option.optionId)
        }
        if (checksumRuleDocument(value.options) !== value.optionsChecksum) {
          context.addIssue({
            code: 'custom',
            path: ['optionsChecksum'],
            message: 'Passage choice options checksum must bind the complete issued option set.'
          })
        }
      })
    )
)

export type OptionalCombatPassageChoicePendingContextDto = z.infer<
  typeof optionalCombatPassageChoicePendingContextDtoSchema
>

/**
 * A point-area action waits on one save per caught creature at once. Each target keeps its own sealed
 * kernel continuation (a derived occurrence id keeps their request ids apart); the aggregate keeps the
 * caught set, sealed with a checksum of the Scene facts that decided it.
 */
/**
 * A caught creature's choice to turn its failed save into a success: the offer sealed against that save
 * when it was made, then the controller's decision once taken. The use is spent when the area commits,
 * never here.
 */
const encounterAreaFailedSaveChoiceDtoSchema = lazySchema(() =>
  z.strictObject({
    originalExecutionChecksum: checksumSchema,
    targetStateChecksum: checksumSchema,
    d20: z.lazy(() => serverRuleExecutionD20PolicyDtoSchema),
    pin: encounterFailedSaveChoicePinDtoSchema,
    decision: z.optional(z.strictObject(failedSaveChoiceDecisionFields()))
  })
)
export type EncounterAreaFailedSaveChoiceDto = z.infer<
  typeof encounterAreaFailedSaveChoiceDtoSchema
>

export type EncounterAreaActionPendingContextDto = {
  kind: 'ENCOUNTER_AREA_ACTION'
  schemaVersion: 1
  commandJson: string
  commandFingerprint: string
  initiatorUserId: string
  casterActorId: string
  /**
   * Whether the action leaves a zone at the origin; such an area catches no creature by itself
   * unless `zoneAppearSave`, when each creature in it saves as the zone appears (D154). With no
   * area, the zone is left around the chosen creature that fails the save (QUALITY-15.T3y6a).
   */
  placesZone: boolean
  zoneAppearSave: boolean
  /** Whether the action conjures a creature at the origin; such an area catches no creature. */
  placesSummon: boolean
  /** The Scene the action was read against; null for a list of chosen creatures that read none. */
  scene: { sceneId: string; sceneVersion: number } | null
  /**
   * The origin and the compiled shape (a directed shape holds its direction), in Scene units; null
   * for a list of chosen creatures that names no area, whose creatures are the ones it chose.
   */
  area: { origin: { x: number; y: number }; shape: EncounterAreaShapeDto } | null
  /** Binds the Scene version, the area, and every creature still caught with its token footprint. */
  caughtChecksum: string
  /** Creatures the GM took out of the area while the saves were pending. */
  removedActorIds: string[]
  /**
   * Creatures the area caught that the action has no effect on, so took no save: immune to this
   * source's use of it (D156), or of a creature type it excludes.
   */
  unaffectedActorIds?: string[]
  /**
   * Once every save settled, the pushes whose source picks where each creature lands (D157): the
   * landings picked so far, farthest creature first, and the pick owed next. The area commits once
   * no pick is owed. `rays` seals the direction each random push rolled when the pick was first
   * held, so a replan after an answer lands the same rays the offers were derived with.
   */
  forcedMovement?: {
    landed: { targetActorId: string; position: SpatialPointDto }[]
    rays?: { targetActorId: string; ray: SpatialPointDto }[]
    pick?: { requestId: string; targetActorId: string; positions: SpatialPointDto[] }
  }
  /**
   * Once every save settled, the area's one shared damage roll when its caster holds a damage reroll
   * (D208): the frozen roll tape in roll order (each roll's width and zero-based value), the window the
   * caster answers while it is open, and the cost they paid once they rerolled. Every later replan
   * settles on these rolls, so the damage never changes after the window.
   */
  damageRoll?: {
    rolls: { maximum: number; value: number }[]
    window?: ServerKernelRuleExecutionPendingSnapshotDto
    reroll?: DamageRerollCostDto
  }
  targets: {
    actorId: string
    /** The footprint of the creature's token when the area caught it; null when it has none on the Scene read. */
    token: EncounterAreaTokenDto | null
    /** Sealed against this creature's own source and target facts, so its save resumes only if they hold. */
    snapshot: ServerKernelRuleExecutionPendingSnapshotDto
    /** Whether the caster perceived the creature when the area opened; sealed, so it cannot drift. */
    perceivedByCaster: boolean
    /** Set once the creature's own roller answered its save; the GM can no longer take it out. */
    testedJson?: string
    /**
     * The dice the System rolled in the answered save's TEST after its d20 (a roll table's die and its
     * repeats), kept with the answer so the area replays them and never rolls them again.
     */
    testDice?: { requestId: string; value: number }[]
    /**
     * The roll of a creature holding after-roll saving-throw dice, kept until its d20 window settles
     * (D168); `testedJson` then holds the settled window. The windows open one at a time, in initiative order.
     */
    rolledJson?: string
    /**
     * The roll tape of an answered attack roll its caster makes one at a time (a ray): every die its
     * roll and its outcome rolled, in roll order, each with its width and zero-based value. A later
     * ray at the creature and the commit replay it, so no die is rolled twice.
     */
    rolls?: { maximum: number; value: number }[]
    /**
     * The facts an answered ray's roll was made against, kept once the creature it is aimed at chose a
     * reaction to a later ray's hit (D219): that reaction's child action changes the creature under the
     * pending list, and the ray's roll still replays against the creature as it stood when rolled.
     */
    testBindingJson?: string
    /**
     * What the caster decided at the on-hit offer an answered ray's hit was held on: the rider used and
     * what pays for it, or the decline. The ray's outcome replays with it, the commit spends it, and a
     * slot or pool it spent is not offered on a later ray of the list.
     */
    onHit?: EncounterOnHitAuditDto
    /**
     * Marks a ray lost at the incoming gate of the creature it was aimed at: its caster failed the
     * roll that creature's ward asks, kept here as rolled, so the ray is answered by that roll alone.
     * It is never rolled, deals nothing and the rays behind it go on.
     */
    lost?: { gate: EncounterSettledIncomingGateDto }
    /**
     * The evidence of a ray its caster turned on this creature after a ward stopped it
     * (`ATTACK_RETARGET`): each failed ward save that turned it, in order. The first ward's holder is
     * the creature the list named for this ray, so the ray keeps that creature's entry and occurrence.
     */
    retargeted?: EncounterFailedWardGateDto[]
    /** Set when the answered save failed and the creature may choose to succeed instead. */
    failedSaveChoice?: EncounterAreaFailedSaveChoiceDto
    /**
     * Marks the save of a creature a forced mover struck (D159) rather than one the area caught: the
     * mover, and the authored collision it makes, with the damage dice the mover travelled for (null
     * when it travelled under 10 feet).
     */
    collision?: {
      moverActorId: string
      damageDiceConfig: string | null
      damageTypeId: string
      abilityDefinitionId: string
      dc: number
      conditionId: string
    }
  }[]
}

const encounterAreaShapeDtoSchema = lazySchema(() =>
  z.discriminatedUnion('kind', [
    z.strictObject({ kind: z.literal('RADIUS'), radius: z.number().check(z.positive()) }),
    z.strictObject({ kind: z.literal('CUBE'), edgeLength: z.number().check(z.positive()) }),
    z.strictObject({
      kind: z.literal('CONE'),
      length: z.number().check(z.positive()),
      toward: spatialPointDtoSchema
    }),
    z.strictObject({
      kind: z.literal('LINE'),
      length: z.number().check(z.positive()),
      width: z.number().check(z.positive()),
      toward: spatialPointDtoSchema
    }),
    z.strictObject({
      kind: z.literal('CUBE_FROM_SIDE'),
      edgeLength: z.number().check(z.positive()),
      cellSize: z.number().check(z.positive()),
      gridOrigin: spatialPointDtoSchema,
      toward: spatialPointDtoSchema
    }),
    z.strictObject({
      kind: z.literal('WALL'),
      to: spatialPointDtoSchema,
      thickness: z.number().check(z.positive())
    }),
    z.strictObject({
      kind: z.literal('RING'),
      outerRadius: z.number().check(z.positive()),
      innerRadius: z.number().check(z.positive())
    })
  ])
)
export type EncounterAreaShapeDto = z.infer<typeof encounterAreaShapeDtoSchema>

const encounterAreaTokenDtoSchema = lazySchema(() =>
  z.strictObject({
    tokenId: uuidSchema,
    position: spatialPointDtoSchema,
    width: z.number().check(z.positive()),
    height: z.number().check(z.positive()),
    rotationDegrees: z.number().check(z.gte(0)).check(z.lt(360))
  })
)
export type EncounterAreaTokenDto = z.infer<typeof encounterAreaTokenDtoSchema>

/** A frozen roll tape in roll order: each roll's width and its zero-based value. */
const encounterFrozenRollsSchema = lazySchema(() =>
  z
    .array(
      z
        .strictObject({ maximum: positiveIntegerSchema, value: nonNegativeIntegerSchema })
        .check(z.refine(({ maximum, value }) => value < maximum, 'A roll is under its width.'))
    )
    .check(z.minLength(1))
    .check(z.maxLength(MAX_RULE_EXECUTION_AUTOMATIC_EVIDENCE_REQUESTS))
)

const encounterAreaActionPendingContextDtoSchema = lazySchema(() =>
  z
    .strictObject({
      kind: z.literal('ENCOUNTER_AREA_ACTION'),
      schemaVersion: z.literal(1),
      commandJson: z.string(),
      commandFingerprint: checksumSchema,
      initiatorUserId: uuidSchema,
      casterActorId: uuidSchema,
      placesZone: z.boolean(),
      zoneAppearSave: z.boolean(),
      placesSummon: z.boolean(),
      scene: z.nullable(
        z.strictObject({ sceneId: uuidSchema, sceneVersion: nonNegativeIntegerSchema })
      ),
      area: z.nullable(
        z.strictObject({ origin: spatialPointDtoSchema, shape: encounterAreaShapeDtoSchema })
      ),
      caughtChecksum: checksumSchema,
      removedActorIds: z.array(uuidSchema).check(z.maxLength(MAX_ENCOUNTER_ACTORS)),
      unaffectedActorIds: z.optional(z.array(uuidSchema).check(z.maxLength(MAX_ENCOUNTER_ACTORS))),
      forcedMovement: z.optional(
        z.strictObject({
          landed: z
            .array(z.strictObject({ targetActorId: uuidSchema, position: spatialPointDtoSchema }))
            .check(z.maxLength(MAX_ENCOUNTER_ACTORS)),
          rays: z.optional(
            z
              .array(z.strictObject({ targetActorId: uuidSchema, ray: spatialPointDtoSchema }))
              .check(z.maxLength(MAX_ENCOUNTER_ACTORS))
          ),
          pick: z.optional(
            z.strictObject({
              requestId: z.string().check(z.minLength(1)).check(z.maxLength(256)),
              targetActorId: uuidSchema,
              positions: z
                .array(spatialPointDtoSchema)
                .check(z.minLength(2))
                .check(z.maxLength(MAX_FORCED_MOVEMENT_DESTINATIONS))
            })
          )
        })
      ),
      damageRoll: z.optional(
        z
          .strictObject({
            rolls: encounterFrozenRollsSchema,
            window: z.optional(z.lazy(() => serverKernelRuleExecutionPendingSnapshotDtoSchema)),
            reroll: z.optional(damageRerollCostDtoSchema)
          })
          .check(
            z.refine(
              ({ window, reroll }) => !window || !reroll,
              'A damage roll is paid for only once its window is answered.'
            )
          )
      ),
      targets: z
        .array(
          z.strictObject({
            actorId: uuidSchema,
            token: z.nullable(encounterAreaTokenDtoSchema),
            perceivedByCaster: z.boolean(),
            snapshot: z.lazy(() => serverKernelRuleExecutionPendingSnapshotDtoSchema),
            testedJson: z.optional(z.string()),
            testDice: z.optional(
              z
                .array(
                  z.strictObject({
                    requestId: z.string().check(z.minLength(1)).check(z.maxLength(256)),
                    value: integerSchema
                  })
                )
                .check(z.minLength(1))
                .check(z.maxLength(MAX_RULE_EXECUTION_AUTOMATIC_EVIDENCE_REQUESTS))
            ),
            rolledJson: z.optional(z.string()),
            rolls: z.optional(encounterFrozenRollsSchema),
            testBindingJson: z.optional(z.string()),
            onHit: z.optional(encounterOnHitAuditDtoSchema),
            lost: z.optional(z.strictObject({ gate: encounterSettledIncomingGateDtoSchema })),
            retargeted: z.optional(
              z
                .array(encounterFailedWardGateDtoSchema)
                .check(z.minLength(1))
                .check(z.maxLength(MAX_ENCOUNTER_ACTORS))
            ),
            failedSaveChoice: z.optional(encounterAreaFailedSaveChoiceDtoSchema),
            /**
             * Marks the save of a creature a forced mover struck (D159) rather than one the area caught:
             * the mover, and the authored collision it makes, with the damage dice the mover travelled
             * for (null when it travelled under 10 feet).
             */
            collision: z.optional(
              z.strictObject({
                moverActorId: uuidSchema,
                damageDiceConfig: z.nullable(authoredIdentifierSchema),
                damageTypeId: uuidSchema,
                abilityDefinitionId: uuidSchema,
                dc: z.number().check(z.int()),
                conditionId: uuidSchema
              })
            )
          })
        )
        .check(z.maxLength(MAX_ENCOUNTER_ACTORS))
    })
    .check(
      z.superRefine((value, context) => {
        if ((value.area !== null || value.placesZone) && value.scene === null)
          context.addIssue({
            code: 'custom',
            path: ['scene'],
            message: 'An area and a placed zone are read against a Scene.'
          })
        if (value.zoneAppearSave && !value.placesZone)
          context.addIssue({
            code: 'custom',
            path: ['zoneAppearSave'],
            message: 'Only a placed zone saves as it appears.'
          })
        // A zone with no area is left on the chosen creature that fails its save.
        if (value.placesSummon && value.area === null)
          context.addIssue({
            code: 'custom',
            path: ['area'],
            message: 'A placed summon fills an area.'
          })
        if (value.placesZone && value.placesSummon)
          context.addIssue({
            code: 'custom',
            path: ['placesSummon'],
            message: 'An action places a zone or a summon, not both.'
          })
        const seen = new Set<string>()
        const seenOccurrences = new Set<string>()
        for (const [index, target] of value.targets.entries()) {
          const inner = target.snapshot.applicationContext
          if (target.token !== null && value.scene === null)
            context.addIssue({
              code: 'custom',
              path: ['targets', index, 'token'],
              message: 'A token footprint is sealed only against a Scene that was read.'
            })
          // A creature's own save is rolled by the creature, once. An attack ray is rolled by the
          // caster, and a creature several rays are aimed at has an entry for each; the rays answered
          // before the GM took the creature out stay.
          // A ray held on a reaction offer of its aim (D217), its rolled d20 or its hit (D219) is
          // still the caster's roll; the creature that may react answers the offer.
          const casterRolls =
            inner.kind === 'ENCOUNTER_ACTION' &&
            (inner.rollerActorId === value.casterActorId ||
              (inner.pause?.kind === 'CAST_REACTION' &&
                (inner.pause.payload.kind === 'ATTACK_ON_OTHER' ||
                  inner.pause.payload.kind === 'ATTACK_ROLL_BY_OTHER' ||
                  inner.pause.payload.kind === 'HIT_BY_ATTACK')))
          // A creature a mover struck makes its own save besides any the area caught it for, and may
          // be one the area never kept.
          const struck = target.collision !== undefined
          if (
            inner.kind !== 'ENCOUNTER_ACTION' ||
            seenOccurrences.has(target.snapshot.occurrenceId) ||
            (!struck &&
              ((seen.has(target.actorId) && !casterRolls) ||
                (value.removedActorIds.includes(target.actorId) &&
                  !(casterRolls && target.testedJson !== undefined)) ||
                value.unaffectedActorIds?.includes(target.actorId))) ||
            inner.commandFingerprint !== value.commandFingerprint ||
            inner.initiatorUserId !== value.initiatorUserId ||
            (inner.rollerActorId !== target.actorId && (struck || !casterRolls))
          )
            context.addIssue({
              code: 'custom',
              path: ['targets', index],
              message:
                'Each area roll must be a distinct, kept creature whose sealed continuation shares the area root and is rolled by the creature or the caster; a struck creature rolls its own save.'
            })
          if (!struck) seen.add(target.actorId)
          seenOccurrences.add(target.snapshot.occurrenceId)
          if (target.testDice && target.testedJson === undefined)
            context.addIssue({
              code: 'custom',
              path: ['targets', index, 'testDice'],
              message: 'A save’s TEST dice are kept only with its answer.'
            })
          if (target.rolls && target.testedJson === undefined)
            context.addIssue({
              code: 'custom',
              path: ['targets', index, 'rolls'],
              message: 'A roll tape is kept only with its answer.'
            })
          if (target.testBindingJson !== undefined && target.testedJson === undefined)
            context.addIssue({
              code: 'custom',
              path: ['targets', index, 'testBindingJson'],
              message: 'The facts a roll was made against are kept only with its answer.'
            })
          if (
            target.onHit &&
            (target.testedJson === undefined ||
              inner.kind !== 'ENCOUNTER_ACTION' ||
              inner.pause?.kind !== 'ON_HIT' ||
              inner.pause.payload.testExecutionChecksum !== target.onHit.testExecutionChecksum ||
              (target.onHit.option !== null &&
                !inner.pause.payload.options.some(
                  ({ useOptionId }) => useOptionId === target.onHit?.option?.useOptionId
                )))
          )
            context.addIssue({
              code: 'custom',
              path: ['targets', index, 'onHit'],
              message:
                'An on-hit decision is kept with the answered ray whose held offer it answers, and uses an option of that offer.'
            })
          if (
            target.lost &&
            (target.testedJson === undefined ||
              !casterRolls ||
              struck ||
              target.lost.gate.origin.kind !== 'WARD' ||
              target.lost.gate.origin.holderActorId !== target.actorId ||
              target.rolledJson !== undefined ||
              target.rolls !== undefined ||
              target.testDice !== undefined ||
              target.onHit !== undefined ||
              target.failedSaveChoice !== undefined)
          )
            context.addIssue({
              code: 'custom',
              path: ['targets', index, 'lost'],
              message:
                'A ray is lost at the ward of the creature it was aimed at, answered by that roll alone.'
            })
          if (
            target.retargeted &&
            (!casterRolls ||
              struck ||
              target.retargeted.at(-1)?.origin.holderActorId === target.actorId)
          )
            context.addIssue({
              code: 'custom',
              path: ['targets', index, 'retargeted'],
              message:
                'A ray is turned by its caster, away from the creature whose ward stopped it.'
            })
          // A ray is gated by the ward of the creature it is aimed at, and its caster rolls that save;
          // the retarget offer its failure raises holds that same ward.
          const gates =
            inner.kind === 'ENCOUNTER_ACTION'
              ? [
                  inner.pause?.kind === 'INCOMING_GATE' ? inner.pause.payload : undefined,
                  inner.pause?.kind === 'ATTACK_RETARGET' ? inner.pause.payload.gate : undefined,
                  inner.passedIncomingGate
                ]
              : []
          if (
            gates.some(
              (gate) =>
                gate !== undefined &&
                (!casterRolls ||
                  struck ||
                  gate.origin.kind !== 'WARD' ||
                  gate.origin.holderActorId !== target.actorId)
            )
          )
            context.addIssue({
              code: 'custom',
              path: ['targets', index, 'snapshot'],
              message: 'A ray’s incoming gate is the ward of the creature it is aimed at.'
            })
          if (target.failedSaveChoice) {
            if (
              target.testedJson === undefined ||
              target.failedSaveChoice.pin.targetActorId !== target.actorId
            )
              context.addIssue({
                code: 'custom',
                path: ['targets', index, 'failedSaveChoice'],
                message: 'A failed-save choice belongs to the creature’s own answered save.'
              })
            validateEncounterFailedSaveChoicePin(target.failedSaveChoice.pin, context, [
              'targets',
              index,
              'failedSaveChoice',
              'pin'
            ])
          }
        }
      })
    )
)

export type ServerAggregateChoicePendingSnapshotDto = {
  snapshotKind: 'AGGREGATE_CHOICE'
  schemaVersion: 1
  occurrenceId: string
  optionalCombatSnapshotChecksum?: string | null
  applicationContext:
    | z.infer<typeof legendaryActionChoicePendingContextDtoSchema>
    | z.infer<typeof initiativeDeclarationAggregateChoicePendingContextDtoSchema>
    | OptionalCombatCleavingChoicePendingContextDto
    | OptionalCombatPassageChoicePendingContextDto
    | EncounterAreaActionPendingContextDto
    | EncounterReactionOfferPendingContextDto
}

const serverAggregateChoicePendingSnapshotObjectSchema = lazySchema(() =>
  z.strictObject({
    snapshotKind: z.literal('AGGREGATE_CHOICE'),
    schemaVersion: z.literal(1),
    occurrenceId: uuidSchema,
    optionalCombatSnapshotChecksum: z.optional(z.nullable(checksumSchema)),
    applicationContext: z.discriminatedUnion('kind', [
      legendaryActionChoicePendingContextDtoSchema,
      initiativeDeclarationAggregateChoicePendingContextDtoSchema,
      optionalCombatCleavingChoicePendingContextDtoSchema,
      optionalCombatPassageChoicePendingContextDtoSchema,
      encounterAreaActionPendingContextDtoSchema,
      encounterReactionOfferPendingContextDtoSchema
    ])
  })
)
export type ServerRuleExecutionPendingSnapshotDto =
  | ServerKernelRuleExecutionPendingSnapshotDto
  | ServerAggregateChoicePendingSnapshotDto

export const serverKernelRuleExecutionPendingSnapshotDtoSchema: z.ZodMiniType<ServerKernelRuleExecutionPendingSnapshotDto> =
  serverKernelRuleExecutionPendingSnapshotObjectSchema

export const serverAggregateChoicePendingSnapshotDtoSchema: z.ZodMiniType<ServerAggregateChoicePendingSnapshotDto> =
  serverAggregateChoicePendingSnapshotObjectSchema

/** Reuses snapshot integrity checks while excluding unrelated Scene transport branches. */
export const serverMovementRuleExecutionPendingSnapshotDtoSchema: z.ZodMiniType<ServerRuleExecutionPendingSnapshotDto> =
  lazySchema(() =>
    z.discriminatedUnion('snapshotKind', [
      z.safeExtend(serverKernelRuleExecutionPendingSnapshotObjectSchema, {
        applicationContext: z.discriminatedUnion('kind', [
          spatialPendingContextDtoSchema,
          movementReactionPendingContextDtoSchema,
          serverContestCheckPendingContextDtoSchema
        ])
      }),
      z.safeExtend(serverAggregateChoicePendingSnapshotObjectSchema, {
        applicationContext: optionalCombatPassageChoicePendingContextDtoSchema
      })
    ])
  )

/** Persisted occurrence snapshots are either sealed kernel evidence or an aggregate tactical choice. */
export const serverRuleExecutionPendingSnapshotDtoSchema: z.ZodMiniType<ServerRuleExecutionPendingSnapshotDto> =
  lazySchema(() =>
    z.discriminatedUnion('snapshotKind', [
      serverKernelRuleExecutionPendingSnapshotObjectSchema,
      serverAggregateChoicePendingSnapshotObjectSchema
    ])
  )

export function isServerKernelRuleExecutionPendingSnapshot(
  snapshot: ServerRuleExecutionPendingSnapshotDto
): snapshot is ServerKernelRuleExecutionPendingSnapshotDto {
  return snapshot.snapshotKind === 'KERNEL_EVIDENCE'
}

export function requireServerKernelRuleExecutionPendingSnapshot(
  snapshot: ServerRuleExecutionPendingSnapshotDto
): ServerKernelRuleExecutionPendingSnapshotDto {
  if (!isServerKernelRuleExecutionPendingSnapshot(snapshot)) {
    throw new Error('The pending occurrence does not retain kernel evidence.')
  }
  return snapshot
}

export function isServerAggregateChoicePendingSnapshot(
  snapshot: ServerRuleExecutionPendingSnapshotDto
): snapshot is ServerAggregateChoicePendingSnapshotDto {
  return snapshot.snapshotKind === 'AGGREGATE_CHOICE'
}

export function requireServerAggregateChoicePendingSnapshot(
  snapshot: ServerRuleExecutionPendingSnapshotDto
): ServerAggregateChoicePendingSnapshotDto {
  if (!isServerAggregateChoicePendingSnapshot(snapshot)) {
    throw new Error('The pending occurrence does not retain an aggregate choice.')
  }
  return snapshot
}

/** Returns the aggregate occurrence that owns a pending movement damage-save child. */
export function serverRuleExecutionPendingOccurrenceId(
  snapshot: ServerRuleExecutionPendingSnapshotDto
): string {
  return (
    (snapshot.snapshotKind === 'KERNEL_EVIDENCE' &&
    snapshot.applicationContext.kind === 'ENCOUNTER_MOVEMENT_REACTION'
      ? movementPendingDamageSave(snapshot.applicationContext.phase)?.context.parentOccurrenceId
      : undefined) ?? snapshot.occurrenceId
  )
}

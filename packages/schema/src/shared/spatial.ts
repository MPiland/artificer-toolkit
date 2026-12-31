import { z, lazySchema, lazySchemaParts } from '../zod.js'

import { segmentsIntersect } from '@artificer-toolkit/shared/vtt/segments'

import { activationDtoSchema } from '../effects/activation.js'
import { checkChoiceDtoSchema, heldEscapeDcDtoSchema } from '../effects/check.js'
import { manifestDestructionCriterionDtoSchema } from '../effects/destructionCriterion.js'
import { zoneMoveDtoSchema } from '../effects/effectOffer.js'
import { manifestLightDtoSchema } from '../effects/manifest.js'
import {
  MAX_ACTIVE_EFFECT_TURNS,
  activeEffectSaveThresholdsSchema
} from './activeRuleEffectLifecycle.js'
import { MAX_ENCOUNTER_ACTORS } from './authoredLimits.js'
import { manifestBlockingRuleSchema, manifestRequiredSightSchema } from './enums.js'
import { postgresUuidSchema } from './postgresUuid.js'
import {
  activeEffectFactsSchema,
  activeRuleEffectDefinitionDtoSchema,
  activeRuleEffectLifecycleDtoSchema
} from './activeRuleEffects.js'
import {
  compiledRuleGraphDtoSchema,
  serverPublishedRuleDefinitionDtoSchema
} from './ruleExecutionCore.js'
import {
  ruleExecutionCapabilityKeySchema,
  ruleExecutionLocalNodeIdSchema
} from './ruleExecutionPrimitives.js'
import {
  MAX_SPATIAL_CANDIDATES,
  MAX_SPATIAL_PATH_POINTS,
  SPATIAL_TURN_TRIGGERS,
  spatialMovementKindDtoSchema,
  spatialPointDtoSchema,
  spatialPositiveDistanceDtoSchema,
  spatialTriggerDtoSchema,
  spatialTurnTriggerDtoSchema,
  zoneLayerIndexSchema
} from './spatialFacts.js'

export {
  MAX_SPATIAL_CANDIDATES,
  MAX_SPATIAL_PATH_POINTS,
  MAX_ZONE_LAYERS,
  SPATIAL_TURN_TRIGGERS,
  spatialMovementCandidateDtoSchema,
  spatialMovementKindDtoSchema,
  spatialPointDtoSchema,
  spatialPositiveDistanceDtoSchema,
  spatialTriggerDtoSchema,
  spatialTurnTriggerDtoSchema
} from './spatialFacts.js'
export type { SpatialMovementCandidateDto } from './spatialFacts.js'

const uuidSchema = postgresUuidSchema
const positiveDistanceSchema = spatialPositiveDistanceDtoSchema
const pointSchema = spatialPointDtoSchema
const triggerSchema = spatialTriggerDtoSchema
const turnTriggerSchema = spatialTurnTriggerDtoSchema
const movementSchema = spatialMovementKindDtoSchema
const MAX_SPATIAL_POINTS = 128

/** The bounded aggregate-owned spatial current-state limit for one Encounter Scene. */
export const MAX_SPATIAL_RULE_EFFECTS_PER_SCENE = 64

const triggerOrder = ['ENTER', 'EXIT', 'CROSS'] as const
const movementOrder = ['VOLUNTARY', 'FORCED', 'TELEPORT'] as const

function sortedUniqueEnum<T extends string>(values: readonly T[], order: readonly T[]): boolean {
  return values.every(
    (value, index) =>
      (index === 0 || order.indexOf(values[index - 1]!) < order.indexOf(value)) &&
      order.includes(value)
  )
}

const spatialPolygonDtoSchema = lazySchema(() =>
  z
    .strictObject({
      kind: z.literal('POLYGON'),
      points: z.array(pointSchema).check(z.minLength(3)).check(z.maxLength(MAX_SPATIAL_POINTS))
    })
    .check(
      z.superRefine((polygon, context) => {
        const identities = new Set(polygon.points.map((point) => `${point.x}:${point.y}`))
        const doubledArea = polygon.points.reduce((area, point, index) => {
          const next = polygon.points[(index + 1) % polygon.points.length]!
          return area + point.x * next.y - next.x * point.y
        }, 0)
        if (identities.size !== polygon.points.length || Math.abs(doubledArea) <= Number.EPSILON)
          context.addIssue({
            code: 'custom',
            path: ['points'],
            message: 'Spatial polygons must have distinct non-collinear points.'
          })
        for (let left = 0; left < polygon.points.length; left += 1)
          for (let right = left + 1; right < polygon.points.length; right += 1) {
            const adjacent =
              right === left + 1 || (left === 0 && right === polygon.points.length - 1)
            if (adjacent) continue
            if (
              segmentsIntersect(
                polygon.points[left]!,
                polygon.points[(left + 1) % polygon.points.length]!,
                polygon.points[right]!,
                polygon.points[(right + 1) % polygon.points.length]!
              )
            )
              context.addIssue({
                code: 'custom',
                path: ['points'],
                message: 'Spatial polygons may not self-intersect.'
              })
          }
      })
    )
)

export const spatialGeometryDtoSchema = lazySchema(() =>
  z.discriminatedUnion('kind', [
    z.strictObject({
      kind: z.literal('CIRCLE'),
      center: pointSchema,
      radius: positiveDistanceSchema
    }),
    /** A hollow circle (D154): the band between the inner and the outer radius. */
    z
      .strictObject({
        kind: z.literal('RING'),
        center: pointSchema,
        outerRadius: positiveDistanceSchema,
        innerRadius: positiveDistanceSchema
      })
      .check(
        z.refine((ring) => ring.innerRadius < ring.outerRadius, {
          path: ['innerRadius'],
          message: 'A ring’s inner radius is less than its outer radius.'
        })
      ),
    spatialPolygonDtoSchema
  ])
)

export const spatialPersistedGeometryDtoSchema = lazySchema(() =>
  z.strictObject({
    frame: z.enum(['SCENE_ABSOLUTE', 'TOKEN_LOCAL']),
    shape: spatialGeometryDtoSchema
  })
)

/** The authored name of a placed zone, shown wherever the zone is listed or drawn. */
export const spatialZoneLabelSchema = lazySchema(() =>
  z.string().check(z.trim()).check(z.minLength(1)).check(z.maxLength(240))
)

/**
 * What moving through a zone costs every mover, per unit walked inside it (D154); the highest of
 * the terrain, zone and careful-doubling multipliers applies, never their product.
 */
export const zoneMovementCostMultiplierSchema = lazySchema(() =>
  z.number().check(z.gt(1)).check(z.lte(100))
)

/** What a zone blocks, projected for consumers such as cover (D154); absent when nothing. */
export const zoneBlockingRulesSchema = lazySchema(() =>
  z
    .array(manifestBlockingRuleSchema)
    .check(z.minLength(1))
    .check(z.maxLength(manifestBlockingRuleSchema.options.length))
    .check(
      z.refine((rules) => new Set(rules).size === rules.length, 'Zone blocking rules are unique.')
    )
)

/** The sight an occupant needs to be put through a zone; absent when it needs none. */
export const zoneRequiredSightSchema = lazySchema(() =>
  z
    .array(manifestRequiredSightSchema)
    .check(z.minLength(1))
    .check(z.maxLength(manifestRequiredSightSchema.options.length))
    .check(
      z.refine(
        (sights) => new Set(sights).size === sights.length,
        'Zone required sights are unique.'
      )
    )
)

/**
 * The repeated save a zone-held condition runs on its holder (Prismatic Wall's Indigo layer), as
 * the effect that holds the condition counts it: the save graph, its facts, the turn boundary of
 * its anchor and how long it waits. Compiled, its graph is the published definition and the facts
 * name the cast save DC's key; placed, the graph is compiled and the DC is pinned into the facts.
 */
const heldRepeatSaveShape = lazySchemaParts(() => ({
  compiledEntryId: uuidSchema,
  frozenGraphNodeId: ruleExecutionLocalNodeIdSchema,
  adapterFacts: activeEffectFactsSchema,
  recurrenceStage: z.enum(['START_OF_TURN', 'END_OF_TURN']),
  anchor: z.enum(['HOLDER', 'SOURCE']),
  initialRemaining: z.number().check(z.int()).check(z.gte(1)).check(z.lte(MAX_ACTIVE_EFFECT_TURNS)),
  /** Set on a save counted to thresholds (three failures or three successes). */
  saveThresholds: z.optional(activeEffectSaveThresholdsSchema)
}))

export const compiledSpatialHeldRepeatSaveDtoSchema = lazySchema(() =>
  z.strictObject({
    ...heldRepeatSaveShape(),
    frozenGraph: serverPublishedRuleDefinitionDtoSchema,
    capabilityContractVersion: z.number().check(z.int()).check(z.positive()).check(z.lte(10_000)),
    /** The fact the placement pins the caster's save DC into; null for a save against a fixed DC. */
    castSaveDcFactKey: z.nullable(ruleExecutionCapabilityKeySchema)
  })
)

export const placedSpatialHeldRepeatSaveDtoSchema = lazySchema(() =>
  z.strictObject({ ...heldRepeatSaveShape(), frozenGraph: compiledRuleGraphDtoSchema })
)

/**
 * The condition a zone holds on a creature that fails its save (D146), with the escape it offers:
 * a placed zone pins the escape DC (`dcSchema` is a number there), a compiled one may name its
 * source's save DC. A condition the holder repeats a save against carries that save too.
 */
export function spatialHeldConditionDtoSchema<
  TDc extends z.ZodMiniType,
  TRepeatSave extends z.ZodMiniType
>(dcSchema: TDc, repeatSaveSchema: TRepeatSave) {
  return z.strictObject({
    /** The save the holder repeats; the condition lasts until that save ends it. */
    repeatSave: z.optional(repeatSaveSchema),
    conditionId: uuidSchema,
    /** The condition ends when the creature leaves the zone's area. */
    endsOnLeavingArea: z.optional(z.literal(true)),
    /**
     * The condition ends after this many of its holder's own turns, counted at each turn's end,
     * whether or not the zone lasts.
     */
    holderTurns: z.optional(
      z.number().check(z.int()).check(z.gte(1)).check(z.lte(MAX_ACTIVE_EFFECT_TURNS))
    ),
    /**
     * `holderTurns` is authored "for the turn" (`TURN`), which already counts the turn the
     * condition is gained in; absent, a condition gained during its holder's own turn counts one
     * more turn (RULES-7).
     */
    includesCurrentTurn: z.optional(z.literal(true)),
    /**
     * A condition counted in its holder's turns whose own result names the zone's maintenance, so
     * it also ends when that maintenance does.
     */
    maintained: z.optional(z.literal(true)),
    /** The condition records the zone's source as the creature that applied it. */
    recordsSource: z.optional(z.literal(true)),
    escape: z.optional(
      z.strictObject({
        activation: activationDtoSchema,
        checks: checkChoiceDtoSchema,
        dc: dcSchema
      })
    )
  })
}

/**
 * The conditions a zone keeps off its source and the source's allies inside it (D155 amendment:
 * Aura of Courage), compiled and placed alike: nothing about them is resolved at placement.
 */
export const spatialOccupantConditionImmunityDtoSchema = lazySchema(() =>
  z.strictObject({
    dispositionFilter: z.literal('ALLIES_AND_SOURCE'),
    conditionTypeIds: z.array(uuidSchema).check(z.minLength(1)).check(z.maxLength(16))
  })
)

/** The authored criteria, any one of which destroys a layer of a layered zone (D223). */
export const zoneLayerDestructionCriteriaSchema = lazySchema(() =>
  z.array(manifestDestructionCriterionDtoSchema).check(z.minLength(1)).check(z.maxLength(16))
)

/** The authored criteria that destroy one layer of a layered zone, and their order rule (D223). */
export const spatialLayerDestructionDtoSchema = lazySchema(() =>
  z.strictObject({
    zoneId: uuidSchema,
    inOrder: z.boolean(),
    criteria: zoneLayerDestructionCriteriaSchema
  })
)

/** A compiled zone's held condition; its escape DC may be its source's save DC. */
export const compiledSpatialHeldConditionDtoSchema = lazySchema(() =>
  spatialHeldConditionDtoSchema(heldEscapeDcDtoSchema, compiledSpatialHeldRepeatSaveDtoSchema)
)

/**
 * Encounter/Scene placement, immutable except for a movable zone's geometry, which its source's
 * zone move translates (QUALITY-15.T3y8). Trigger and movement arrays are already canonical when
 * persisted; parsing never silently changes execution order.
 */
export const spatialRuleEffectPlacementDtoSchema = lazySchema(() =>
  z
    .strictObject({
      schemaVersion: z.literal(1),
      anchorKind: z.enum(['FIXED', 'TOKEN']),
      sourceTokenId: z.nullable(uuidSchema),
      geometry: spatialPersistedGeometryDtoSchema,
      triggerModes: z.array(triggerSchema).check(z.maxLength(triggerOrder.length)),
      /**
       * Turn boundaries at which a creature inside is caught. A zone with no movement, turn or
       * melee-hit trigger is one no creature interacts with (D154 amendment).
       */
      turnTriggers: z.optional(
        z
          .array(turnTriggerSchema)
          .check(z.minLength(1))
          .check(z.maxLength(SPATIAL_TURN_TRIGGERS.length))
      ),
      movementKinds: z
        .array(movementSchema)
        .check(z.minLength(1))
        .check(z.maxLength(movementOrder.length)),
      activation: z.enum(['ONE_SHOT', 'REPEATABLE']),
      visibility: z.enum(['PUBLIC', 'HIDDEN']),
      revealOnTrigger: z.boolean(),
      label: z.optional(spatialZoneLabelSchema),
      /** A voluntary mover moving carefully crosses the field at double cost and makes no entry save. */
      bypassAtHalfSpeed: z.optional(z.boolean()),
      /** Creatures the caster designated at cast; the zone never catches them. Absent when none. */
      unaffectedActorIds: z.optional(
        z.array(uuidSchema).check(z.minLength(1)).check(z.maxLength(MAX_ENCOUNTER_ACTORS))
      ),
      /** How many times the zone may catch one creature in one turn; absent for no limit. */
      maxApplicationsPerTurn: z.optional(z.number().check(z.int()).check(z.positive())),
      /** At a turn boundary the zone catches only a creature wholly inside it; absent for overlap. */
      requiresFullyWithin: z.optional(z.boolean()),
      /** The occupant is put through the zone only with this sight between it and the source. */
      requiredSight: z.optional(zoneRequiredSightSchema),
      movementCostMultiplier: z.optional(zoneMovementCostMultiplierSchema),
      /** The zone catches a mover once per whole step (Scene distance units) it moves inside (D156). */
      distanceStep: z.optional(positiveDistanceSchema),
      /**
       * Its place among a layered zone's records, all over one area (D223): a creature meeting them
       * at one point of its move is put through them in this order. Absent for a zone of one layer.
       */
      layerIndex: z.optional(zoneLayerIndexSchema),
      /**
       * How the GM destroys this layer of a layered zone (D223): its component's authored criteria,
       * the id of the zone's own record that every layer of the zone names, and whether the layers
       * before it must be destroyed first. A destroyed layer's record is removed, so it stays
       * destroyed. Absent for a record no criterion destroys.
       */
      destruction: z.optional(spatialLayerDestructionDtoSchema),
      blockingRules: z.optional(zoneBlockingRulesSchema),
      /** A creature failing the zone's save at the start of its turn loses its Action for that turn. */
      failedSaveLosesAction: z.optional(z.boolean()),
      /** The condition the zone holds on a creature failing its save, its escape DC pinned. */
      heldCondition: z.optional(
        spatialHeldConditionDtoSchema(
          z.number().check(z.int()).check(z.positive()),
          placedSpatialHeldRepeatSaveDtoSchema
        )
      ),
      /** The zone catches a creature inside it that hits its source token with a melee attack (D153). */
      retaliatesMeleeHits: z.optional(z.literal(true)),
      /**
       * The bonus to every saving throw the zone lends its source and the source's allies inside it
       * (D155), its amount resolved against the source and pinned at placement. Such a zone has no
       * trigger.
       */
      occupantSaveBonus: z.optional(
        z.strictObject({
          domain: z.literal('EVERY_SAVING_THROW'),
          dispositionFilter: z.literal('ALLIES_AND_SOURCE'),
          amount: z.number().check(z.int()).check(z.minimum(-5)).check(z.maximum(30))
        })
      ),
      /** The conditions the zone keeps off its source and the source's allies inside it. */
      occupantConditionImmunity: z.optional(spatialOccupantConditionImmunityDtoSchema),
      /**
       * How the zone's source moves it while it maintains it (QUALITY-15.T3y8), as authored; absent
       * for a zone that stays where it was placed.
       */
      move: z.optional(zoneMoveDtoSchema),
      /**
       * The light the zone sheds out from its whole area, in its authored lengths; perception converts
       * them on the Scene's grid. Only a zone's own record carries it.
       */
      light: z.optional(manifestLightDtoSchema)
    })
    .check(
      z.superRefine((placement, context) => {
        if (placement.move && placement.anchorKind !== 'FIXED')
          context.addIssue({
            code: 'custom',
            path: ['move'],
            message: 'Only a zone fixed to the Scene is moved by its source.'
          })
        const triggered =
          placement.triggerModes.length > 0 ||
          placement.turnTriggers !== undefined ||
          placement.retaliatesMeleeHits === true
        for (const key of ['occupantSaveBonus', 'occupantConditionImmunity'] as const)
          if (placement[key] && (triggered || placement.anchorKind !== 'TOKEN'))
            context.addIssue({
              code: 'custom',
              path: [key],
              message:
                'A zone lending its occupants a benefit is untriggered and anchored to its source token.'
            })
        if (placement.retaliatesMeleeHits && placement.anchorKind !== 'TOKEN')
          context.addIssue({
            code: 'custom',
            path: ['retaliatesMeleeHits'],
            message: 'Only a zone anchored to its source token answers melee hits.'
          })
        if (
          placement.turnTriggers &&
          !sortedUniqueEnum(placement.turnTriggers, SPATIAL_TURN_TRIGGERS)
        )
          context.addIssue({
            code: 'custom',
            path: ['turnTriggers'],
            message:
              'Spatial turn triggers must be unique and use START_OF_TURN, END_OF_TURN order.'
          })
        if (!sortedUniqueEnum(placement.triggerModes, triggerOrder))
          context.addIssue({
            code: 'custom',
            path: ['triggerModes'],
            message:
              'Spatial trigger modes must be unique and use canonical ENTER, EXIT, CROSS order.'
          })
        if (!sortedUniqueEnum(placement.movementKinds, movementOrder))
          context.addIssue({
            code: 'custom',
            path: ['movementKinds'],
            message:
              'Spatial movement kinds must be unique and use canonical VOLUNTARY, FORCED, TELEPORT order.'
          })
        if (
          (placement.anchorKind === 'FIXED' &&
            (placement.sourceTokenId !== null || placement.geometry.frame !== 'SCENE_ABSOLUTE')) ||
          (placement.anchorKind === 'TOKEN' &&
            (placement.sourceTokenId === null || placement.geometry.frame !== 'TOKEN_LOCAL'))
        )
          context.addIssue({
            code: 'custom',
            path: ['geometry'],
            message: 'Spatial anchor, source token, and geometry frame must agree.'
          })
        // A public effect is already visible; reveal-on-trigger only applies to hidden effects.
        if (placement.visibility === 'PUBLIC' && placement.revealOnTrigger)
          context.addIssue({
            code: 'custom',
            path: ['revealOnTrigger'],
            message: 'Public spatial effects cannot use hidden-only reveal-on-trigger behavior.'
          })
      })
    )
)

/**
 * A placed zone's spot or disarm DC (MOVE-3.3), which the GM types: a flat number, or the result of
 * the placer's roll (Stealth to hide it, Sleight of Hand to make it hard to disarm).
 */
export const zoneDcDtoSchema = lazySchema(() =>
  z.strictObject({
    value: z.number().check(z.int()).check(z.positive()),
    source: z.enum(['FLAT', 'PLACER_ROLL'])
  })
)

/**
 * Mutable presentation and GM-ruled state; execution lifecycle remains separately frozen. A zone with
 * `concealment` is drawn and listed only for the GM and the Characters in `knownByActorIds`; one
 * without it is in plain sight (MOVE-3.3). An `unlit` zone is drawn but catches no one until the GM
 * lights it (QUALITY-15.T3w).
 */
export const spatialRuleEffectStateDtoSchema = lazySchema(() =>
  z.strictObject({
    schemaVersion: z.literal(1),
    revealed: z.boolean(),
    concealment: z.optional(
      z.strictObject({
        spotDc: zoneDcDtoSchema,
        /** The Characters that know of the zone: its placer, sorted. */
        knownByActorIds: z.array(uuidSchema).check(z.maxLength(MAX_ENCOUNTER_ACTORS)),
        /**
         * Characters not in `knownByActorIds` whose passive Perception met the spot DC at a first
         * sighting, sorted by actor (MOVE-3.5): PROMPTED waits on the GM, DISMISSED is settled.
         * GM-only; never reaches a player.
         */
        sightings: z._default(
          z
            .array(
              z.strictObject({
                actorId: uuidSchema,
                status: z.enum(['PROMPTED', 'DISMISSED'])
              })
            )
            .check(z.maxLength(MAX_ENCOUNTER_ACTORS)),
          []
        )
      })
    ),
    /** Shown only to the GM. */
    disarmDc: z.optional(zoneDcDtoSchema),
    /** The zone waits for the GM to light it; absent once lit or for a zone that needs no lighting. */
    unlit: z.optional(z.literal(true))
  })
)

/**
 * Aggregate-owned spatial root state. A target actor is intentionally absent
 * until a contact candidate is evaluated by the shared effect executor.
 */
export const spatialRuleEffectCurrentStateDtoSchema = lazySchema(() =>
  z
    .strictObject({
      definition: activeRuleEffectDefinitionDtoSchema,
      lifecycle: activeRuleEffectLifecycleDtoSchema,
      placement: spatialRuleEffectPlacementDtoSchema,
      spatialState: spatialRuleEffectStateDtoSchema
    })
    .check(
      z.superRefine((current, context) => {
        if (current.placement.visibility === 'PUBLIC' && !current.spatialState.revealed)
          context.addIssue({
            code: 'custom',
            path: ['spatialState', 'revealed'],
            message: 'Public spatial effects must remain revealed.'
          })
        const { concealment, disarmDc } = current.spatialState
        if ((concealment || disarmDc) && current.placement.anchorKind !== 'FIXED')
          context.addIssue({
            code: 'custom',
            path: ['spatialState'],
            message: 'Only a zone fixed to the Scene has a spot or disarm DC.'
          })
        if (
          concealment?.knownByActorIds.some(
            (id, index) => index > 0 && concealment.knownByActorIds[index - 1]! >= id
          )
        )
          context.addIssue({
            code: 'custom',
            path: ['spatialState', 'concealment', 'knownByActorIds'],
            message: 'The Characters that know of a zone must be unique and sorted.'
          })
        if (
          concealment?.sightings.some(
            ({ actorId }, index) =>
              concealment.knownByActorIds.includes(actorId) ||
              (index > 0 && concealment.sightings[index - 1]!.actorId >= actorId)
          )
        )
          context.addIssue({
            code: 'custom',
            path: ['spatialState', 'concealment', 'sightings'],
            message:
              'Sightings must be unique, sorted and exclude the Characters that know of the zone.'
          })
      })
    )
)

export const spatialEffectInstanceDtoSchema = lazySchema(() =>
  z
    .strictObject({
      effectId: uuidSchema,
      sourceActorId: z.nullable(uuidSchema),
      sourceTokenId: z.nullable(uuidSchema),
      anchorKind: z.enum(['FIXED', 'TOKEN']),
      geometry: spatialPersistedGeometryDtoSchema,
      triggerModes: z.array(triggerSchema).check(z.maxLength(3)),
      turnTriggers: z.optional(
        z
          .array(turnTriggerSchema)
          .check(z.minLength(1))
          .check(z.maxLength(SPATIAL_TURN_TRIGGERS.length))
      ),
      movementKinds: z.array(movementSchema).check(z.minLength(1)).check(z.maxLength(3)),
      bypassAtHalfSpeed: z.optional(z.boolean()),
      unaffectedActorIds: z.optional(
        z.array(uuidSchema).check(z.minLength(1)).check(z.maxLength(MAX_ENCOUNTER_ACTORS))
      ),
      maxApplicationsPerTurn: z.optional(z.number().check(z.int()).check(z.positive())),
      requiresFullyWithin: z.optional(z.boolean()),
      retaliatesMeleeHits: z.optional(z.literal(true)),
      distanceStep: z.optional(positiveDistanceSchema),
      layerIndex: z.optional(zoneLayerIndexSchema)
    })
    .check(
      z.superRefine((effect, context) => {
        if (effect.turnTriggers && new Set(effect.turnTriggers).size !== effect.turnTriggers.length)
          context.addIssue({
            code: 'custom',
            path: ['turnTriggers'],
            message: 'Spatial turn triggers must be unique.'
          })
        if (new Set(effect.triggerModes).size !== effect.triggerModes.length)
          context.addIssue({
            code: 'custom',
            path: ['triggerModes'],
            message: 'Spatial trigger modes must be unique.'
          })
        if (new Set(effect.movementKinds).size !== effect.movementKinds.length)
          context.addIssue({
            code: 'custom',
            path: ['movementKinds'],
            message: 'Spatial movement kinds must be unique.'
          })
        if (
          (effect.anchorKind === 'FIXED' &&
            (effect.sourceTokenId !== null || effect.geometry.frame !== 'SCENE_ABSOLUTE')) ||
          (effect.anchorKind === 'TOKEN' &&
            (effect.sourceTokenId === null || effect.geometry.frame !== 'TOKEN_LOCAL'))
        )
          context.addIssue({
            code: 'custom',
            path: ['geometry'],
            message: 'Spatial anchor, source token, and geometry frame must agree.'
          })
      })
    )
)

export const spatialSceneTokenDtoSchema = lazySchema(() =>
  z.strictObject({
    id: uuidSchema,
    actorId: z.nullable(uuidSchema),
    position: pointSchema,
    width: positiveDistanceSchema,
    height: positiveDistanceSchema
  })
)

export const spatialMovementCandidateInputDtoSchema = lazySchema(() =>
  z
    .strictObject({
      effects: z.array(spatialEffectInstanceDtoSchema).check(z.maxLength(MAX_SPATIAL_CANDIDATES)),
      movementKind: movementSchema,
      path: z.array(pointSchema).check(z.minLength(2)).check(z.maxLength(MAX_SPATIAL_PATH_POINTS)),
      tokens: z
        .array(spatialSceneTokenDtoSchema)
        .check(z.minLength(1))
        .check(z.maxLength(MAX_SPATIAL_CANDIDATES)),
      movingTokenId: uuidSchema
    })
    .check(
      z.superRefine((input, context) => {
        if (new Set(input.effects.map((effect) => effect.effectId)).size !== input.effects.length)
          context.addIssue({
            code: 'custom',
            path: ['effects'],
            message: 'Spatial effect IDs must be unique.'
          })
        if (new Set(input.tokens.map((token) => token.id)).size !== input.tokens.length)
          context.addIssue({
            code: 'custom',
            path: ['tokens'],
            message: 'Spatial token IDs must be unique.'
          })
        const tokenIds = new Set(input.tokens.map((token) => token.id))
        if (!tokenIds.has(input.movingTokenId))
          context.addIssue({
            code: 'custom',
            path: ['movingTokenId'],
            message: 'Spatial movement must identify a supplied scene token.'
          })
        for (const [index, effect] of input.effects.entries())
          if (effect.sourceTokenId !== null && !tokenIds.has(effect.sourceTokenId))
            context.addIssue({
              code: 'custom',
              path: ['effects', index, 'sourceTokenId'],
              message: 'Token-anchored spatial effects must reference a supplied scene token.'
            })
        if (input.movementKind === 'TELEPORT' && input.path.length !== 2)
          context.addIssue({
            code: 'custom',
            path: ['path'],
            message: 'Teleport movement requires exactly its origin and destination.'
          })
      })
    )
)

export type SpatialGeometryDto = z.infer<typeof spatialGeometryDtoSchema>
export type SpatialPersistedGeometryDto = z.infer<typeof spatialPersistedGeometryDtoSchema>
export type SpatialRuleEffectPlacementDto = z.infer<typeof spatialRuleEffectPlacementDtoSchema>
export type SpatialLayerDestructionDto = z.infer<typeof spatialLayerDestructionDtoSchema>
export type SpatialRuleEffectStateDto = z.infer<typeof spatialRuleEffectStateDtoSchema>
export type ZoneDcDto = z.infer<typeof zoneDcDtoSchema>
export type SpatialRuleEffectCurrentStateDto = z.infer<
  typeof spatialRuleEffectCurrentStateDtoSchema
>
export type SpatialEffectInstanceDto = z.infer<typeof spatialEffectInstanceDtoSchema>
export type SpatialSceneTokenDto = z.infer<typeof spatialSceneTokenDtoSchema>
export type SpatialMovementCandidateInputDto = z.infer<
  typeof spatialMovementCandidateInputDtoSchema
>

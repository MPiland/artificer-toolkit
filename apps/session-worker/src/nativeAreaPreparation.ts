import {
  areaActionTargetOrigin,
  type AreaActionTargetDto,
  ammunitionCommandChoice,
  castChoiceOptionId,
  castChoice,
  healShareOf,
  type ResolveEncounterActionInputDto,
  type ResolveEncounterActionTargetDto,
  type ResolveRuleOccurrenceInputDto
} from '@artificer-toolkit/schema/api/encounterRuleCommands'
import type { EncounterRuleWarningDto } from '@artificer-toolkit/schema/shared/encounterRuleWarnings'
import type { ScenePoint } from '@artificer-toolkit/shared/vtt'
import {
  pointAreaInSceneCoordinates,
  pointAreaOfShape
} from '@artificer-toolkit/shared/vtt/spatial'
import type { LiveSessionEncounterActionResume } from '@artificer-toolkit/schema/api/liveSessionCommandScopes'
import { type LiveSessionForcedMovement } from '@artificer-toolkit/schema/api/liveSessionEncounterAction'
import type {
  LiveSessionEncounterRulesInput,
  LiveSessionEncounterRulesResponse,
  LiveSessionEncounterRulesRequest
} from '@artificer-toolkit/schema/api/liveSessionEncounterRules'
import {
  type EncounterRunActorState,
  type EncounterRunState
} from '@artificer-toolkit/schema/projections/encounterRunState'
import type { SummonStatBlockDto } from '@artificer-toolkit/schema/effects/manifest'
import type { ActiveRuleEffectRecord } from '@artificer-toolkit/schema/projections/activeRuleEffectPersistence'
import type {
  CompiledActionSummonPlacement,
  CompiledActionTargetPolicy
} from '@artificer-toolkit/schema/projections/characterMechanics'
import {
  encounterActionCurrentnessChecksum,
  prepareEncounterActionMechanics,
  prepareEncounterActionSource
} from '@artificer-toolkit/rules-runtime/encounterActionMechanicsPreparation'
import { encounterSourceHandHolds } from '@artificer-toolkit/rules-runtime/encounterRelationshipActionFacts'
import { reactedUnderAwaitedChild } from '@artificer-toolkit/rules-runtime/encounterActionPendingSnapshot'
import { resolveEncounterActionSource } from '@artificer-toolkit/rules-runtime/encounterActionSources'
import {
  encounterActionSuppressedWarning,
  evaluateEncounterActorsRuleWarnings,
  evaluateEncounterAreaRuleWarnings,
  RULE_WARNINGS_MESSAGE
} from '@artificer-toolkit/rules-runtime/encounterActionRuleWarnings'
import { encounterConditionFleeSources } from '@artificer-toolkit/rules-runtime/encounterConditionMechanics'
import type { EncounterBasicActionCapabilityDescriptor } from '@artificer-toolkit/rules-runtime/encounterBasicActionCapabilityDiscovery'
import {
  encounterActionTargetKind,
  encounterZoneChoiceTarget,
  evaluateEncounterAreaTargetPolicy,
  evaluateEncounterCasterCenteredAreaTarget,
  evaluateEncounterDirectedAreaTarget,
  evaluateEncounterSummonTarget,
  evaluateEncounterZoneTarget,
  zoneAimedPoints
} from '@artificer-toolkit/rules-runtime/encounterAreaAction'
import { occupantActorIdsOfArea } from '@artificer-toolkit/rules-runtime/encounterAreaActionExecution'
import { resolveEncounterSceneGrid } from '@artificer-toolkit/rules-runtime/sceneGridPolicy'
import type { FacingRule } from '@artificer-toolkit/rules-runtime/optionalCombatPolicyCapability'
import type { RulesRuntimeService } from '@artificer-toolkit/rules-runtime/rulesRuntimeService'
import { chosenZonePlacement } from '@artificer-toolkit/rules-runtime/encounterZonePlacement'
import type { EncounterForcedMovementLanding } from '@artificer-toolkit/encounter-persistence/actionCommitRecords'
import { refuseStaleCharacterAction } from '@artificer-toolkit/encounter-persistence/staleCharacterAction'
import type { EncounterActorFormCreature } from '@artificer-toolkit/rules-runtime/encounterActorForm'
import {
  summonFormPick,
  type SummonFormPick
} from '@artificer-toolkit/rules-runtime/spellSummonStatBlock'
import { summonFormActorCreature } from '@artificer-toolkit/rules-runtime/spellSummonFormCreature'
import { withSummonFormSpeeds } from '@artificer-toolkit/rules-runtime/encounterSummon'
import { encounterActiveEffectPlans } from '@artificer-toolkit/rules-runtime/encounterActionEffects'
import { creatureSnapshotSize } from '@artificer-toolkit/rules-runtime/encounterMovementTargets'
import { selectHitPointPoolTargets } from '@artificer-toolkit/rules-runtime/encounterHitPointPool'
import {
  deadCharacterIdsOfTargets,
  isEncounterActorDefeated
} from '@artificer-toolkit/rules-runtime/encounterActorDefeat'
import {
  snapshotAbilityScore,
  snapshotCreatureTypeId
} from '@artificer-toolkit/rules-runtime/encounterActorState'
import type { LiveCaptureReads } from './nativeEncounterReads.js'
import { readNativeLiveCover } from './nativeLiveCover.js'
import {
  readNativeLiveAttackPerception,
  readNativeLivePointPerception,
  readNativeLivePointSight
} from './nativeAttackPerception.js'
import {
  discoverNativeRollReactions,
  nativeRollReactionTurns
} from './nativeEncounterRollReaction.js'
import {
  captureActionEconomyDefinitions,
  evaluateNativeLiveActionEconomy
} from './nativeEncounterActionEconomy.js'
import {
  nativeLiveRelationshipFacts,
  refuseUnmetActionRestrictions
} from './nativeEncounterActionInputs.js'
import { nativeLiveHolderStateReads, readNativeActionSourceOffers } from './nativeTurnUses.js'
import {
  readNativeLiveSpellPins,
  type prepareNativeLiveMovementTarget
} from './nativeEncounterTargets.js'
import { LiveSessionDomainRejectionError } from './liveSessionRoutes.js'
import { type NativeCastReactionAnswer } from './nativeEncounterCastReaction.js'
import { createNativeCastPause } from './nativeEncounterCastPause.js'
import { encounterFleeActionWarnings } from '@artificer-toolkit/rules-runtime/encounterConditionMechanics'

export type AreaCommand = Omit<ResolveEncounterActionInputDto, 'target'> & {
  target: AreaActionTargetDto
}
export type ChosenActorsCommand = Omit<ResolveEncounterActionInputDto, 'target'> & {
  target: Extract<ResolveEncounterActionTargetDto, { kind: 'ACTORS' }>
}
/** A command that opens or resumes a multi-creature action: a point area or a list of chosen creatures. */
export type ReachCommand = Omit<ResolveEncounterActionInputDto, 'target'> & {
  target: AreaCommand['target'] | ChosenActorsCommand['target']
}
export type MovementTargets = Awaited<ReturnType<typeof prepareNativeLiveMovementTarget>>['target']

/** The held reaction window a multi-creature cast leaves by replaying the cast. */
export type ReachCastResume = {
  /**
   * What moves the held cast on: a creature's answer to its offer, or the room's resume from the
   * chosen reaction's committed child action (D219).
   */
  continuation: ResolveRuleOccurrenceInputDto | LiveSessionEncounterActionResume
  /** The answer to the offer; null when the room resumes the cast from a child action. */
  answer: NativeCastReactionAnswer | null
  initiatorUserId: string
  currentnessChecksum: string
}

/**
 * Where a root's forced movements land on the Encounter's Scene (D157): the pick they owe their
 * source next (the farthest creature with two or more legal squares, the farther ones already
 * landed; null when none is), and the landings so far, in the order they land.
 */
export type ForcedMovementPreview = {
  owed: { targetActorId: string; positions: ScenePoint[] } | null
  landings: readonly EncounterForcedMovementLanding[]
}

export type ForcedMovementPick = (input: {
  encounterId: string
  sourceActorId: string
  movements: readonly LiveSessionForcedMovement[]
}) => Promise<ForcedMovementPreview>

/** What every multi-creature plan (a point area, a list of chosen creatures) reads from the room. */
export type AreaPlanBase = {
  /** Set when the plan replays a cast that paused for another Character's reaction. */
  castResume?: ReachCastResume
  /** The reactions chosen against the cast that ran as their holders' own child actions (D219). */
  reactionChildren: Parameters<typeof createNativeCastPause>[0]['reactionChildren']
  forcedMovementPick: ForcedMovementPick
  initial: LiveSessionEncounterRulesInput
  fingerprint: string
  state: EncounterRunState
  system: Extract<LiveSessionEncounterRulesResponse, { kind: 'INPUTS' }>['system']
  actors: readonly EncounterRunActorState[]
  activeEffectsByActorId: Map<string, ActiveRuleEffectRecord[]>
  loadTarget: (
    actor: EncounterRunActorState,
    offeredCharacter?: Parameters<typeof prepareNativeLiveMovementTarget>[0]['offeredCharacter']
  ) => Promise<MovementTargets>
  capture: (
    request: LiveSessionEncounterRulesRequest
  ) => ReturnType<LiveCaptureReads['encounterRules']>
  runtime: RulesRuntimeService
  random?: (maximum: number) => number
  /** Whether the roller who answers this creature's save has "Auto-roll my dice" on. */
  requireAutoRoll: (actorId: string) => boolean
  /** Each actor's roller preference, for the Concentration checks the area's damage asks for. */
  autoRollByActorId: Readonly<Record<string, boolean>>
  /** Reads the Creature a form swaps in; absent where the room offers no creature sources. */
  readFormCreature?: (
    gameSystemId: string,
    creatureId: string
  ) => Promise<EncounterActorFormCreature>
  /** Reads the Campaign clock for an outcome whose effect counts Campaign minutes (D222). */
  readCampaignClockMinute: LiveCaptureReads['readCampaignClockMinute']
}

export type AreaPlanInput = AreaPlanBase & { command: AreaCommand }
export type ReachPlanInput = AreaPlanBase & { command: ReachCommand }

/** Why an area is refused, as the player is told. */
const AREA_REFUSALS = {
  UNSUPPORTED_AREA: "This action's area size is not supported.",
  ORIGIN_OFF_CASTER: 'This area cannot extend from there.',
  AREA_TOO_LARGE: 'This area is larger than the action allows.',
  AREA_TOO_SMALL: 'This area is too small to place.',
  SIDE_REQUIRED: 'Pick the side of the wall this zone also reaches.',
  SIDE_NOT_OFFERED: 'This zone has no side to pick.',
  UNSUPPORTED_SUMMON: "This summon's size or range is not supported.",
  SPACE_OCCUPIED: 'Another creature already fills that space.'
} as const

/** What a command that names the wrong kind of target is told, by the target the action takes. */
const WRONG_TARGET_MESSAGES: Partial<Record<ResolveEncounterActionTargetDto['kind'], string>> = {
  POINT: 'This action must be aimed at a point on the map.',
  DIRECTED: 'This action must be aimed in a direction from the caster.',
  CASTER_CENTERED: 'This action is centered on the caster and takes no aim.',
  WALL: 'This action must be drawn as a wall between two points.',
  RING: 'This action must be drawn as a ring around a point.'
}

/**
 * The caster and the compiled source of a multi-creature action. The action takes the target its
 * policy names (a point, a direction from the caster, a list of chosen creatures), or for an action
 * that places a zone the target of the zone the caster picked (D154); a command that names another
 * kind is refused, saying what the action takes.
 */
export async function prepareCasterSource(
  input: AreaPlanBase & {
    command: Pick<
      ResolveEncounterActionInputDto,
      'actorId' | 'actionId' | 'target' | 'acceptedWieldConflict' | 'castModifierId'
    >
  },
  targetKind: ResolveEncounterActionTargetDto['kind']
) {
  const { command, state, actors } = input
  const caster = actors.find((actor) => actor.id === command.actorId)
  if (!caster) throw new Error('Encounter rules input binding mismatch.')
  const casterFacts = await input.loadTarget(caster)
  const movementTargets = new Map([[caster.id, casterFacts]])
  const { source, targetPolicy } = await prepareEncounterActionSource({
    state,
    actor: caster,
    actionId: command.actionId,
    choiceOptionId: castChoiceOptionId(command.target),
    castModifierId: command.castModifierId,
    sourceFacts: casterFacts,
    loadSource: loadCasterActionSource(input, casterFacts)
  }).catch(refuseStaleCharacterAction)
  // An action that places a zone leaves it where it is aimed instead of putting anyone through it;
  // a cast-time pick places the zone the caster chose (D140).
  const zonePlacement =
    source.kind === 'CHARACTER_ACTION' && source.entry.schemaVersion === 5
      ? source.entry.compilation.zonePlacement
      : null
  const zone = zonePlacement
    ? chosenZonePlacement(zonePlacement, castChoiceOptionId(command.target))
    : null
  if (zonePlacement && !zone)
    throw new LiveSessionDomainRejectionError(422, {
      code: 'DOMAIN_REJECTED',
      reason: 'TARGET_UNAVAILABLE',
      message: 'Pick one of the zones this action offers.'
    })
  const summonPlacement =
    source.kind === 'CHARACTER_ACTION' && source.entry.schemaVersion === 5
      ? (source.entry.compilation.summonPlacement ?? null)
      : null
  // A zone a failed save leaves around its target is aimed by naming that creature.
  const takes = summonPlacement
    ? 'POINT'
    : zone && zone.attachment !== 'PRIMARY_TARGET'
      ? (encounterZoneChoiceTarget(zone, targetPolicy.range.rangeKind)?.kind ?? null)
      : encounterActionTargetKind(targetPolicy)
  if (takes !== targetKind)
    throw new LiveSessionDomainRejectionError(422, {
      code: 'DOMAIN_REJECTED',
      reason: 'TARGET_UNAVAILABLE',
      message: (takes && WRONG_TARGET_MESSAGES[takes]) ?? 'This action does not take that target.'
    })
  await refuseUnmetActionRestrictions(
    { source, acceptedWieldConflict: command.acceptedWieldConflict },
    {
      target: casterFacts,
      gameSystemId: state.gameSystemId,
      definitions: captureActionEconomyDefinitions(input.capture),
      speedDefinitions: input.system.speeds,
      runEffectsByActorId: input.activeEffectsByActorId,
      ...nativeLiveHolderStateReads(input.capture, state.gameSystemId, casterFacts.actor.id)
    }
  )
  // A zone whose cast authors a save puts each creature in its area through it as it appears (D154).
  const appearSave =
    zonePlacement !== null &&
    source.kind === 'CHARACTER_ACTION' &&
    source.entry.schemaVersion === 5 &&
    source.entry.compilation.executionPlan.kind === 'TEST_OUTCOME'
  return {
    caster,
    casterFacts,
    movementTargets,
    source,
    targetPolicy,
    zone,
    summonPlacement,
    appearSave
  }
}

/**
 * What every creature of one area shares: the caster, the Scene the point was picked in, the area,
 * and the zone it places. A list of chosen creatures inside an area passes the caster source it
 * already prepared.
 */
export async function prepareAreaScene(
  input: AreaPlanInput,
  prepared?: Awaited<ReturnType<typeof prepareCasterSource>>
) {
  const { command, state, capture } = input
  const {
    caster,
    casterFacts,
    movementTargets,
    source,
    targetPolicy,
    zone,
    summonPlacement,
    appearSave
  } = prepared ?? (await prepareCasterSource(input, command.target.kind))
  const captured = await capture({
    kind: 'ACTION_AREA_SCENE',
    command: {
      actorId: command.actorId,
      sceneId: command.target.sceneId,
      expectedSceneVersion: command.target.expectedSceneVersion
    }
  })
  if (captured.kind !== 'ACTION_AREA_SCENE') throw new Error('Action Scene context is unavailable.')
  const scene = captured.context
  const grid = resolveEncounterSceneGrid({
    encounter: state,
    sceneGrid: scene.sceneGrid
  })
  const { target } = command
  const seen = async (point: ScenePoint) =>
    (await readNativeLivePointSight({
      state,
      system: input.system,
      observer: casterFacts,
      point,
      sceneContext: { sceneId: scene.sceneId, sceneVersion: scene.sceneVersion, grid },
      capture
    })) === 'SEES'
  const aimedPoints = zoneAimedPoints(zone?.shape.shapeKind ?? null, target)
  const summonBody = await readSummonBody(input, summonPlacement)
  const summonArea =
    summonBody && target.kind === 'POINT'
      ? evaluateEncounterSummonTarget({
          gameSystemId: state.gameSystemId,
          statBlock:
            summonBody.kind === 'CREATURE'
              ? { size: creatureSnapshotSize(summonBody.creature) ?? undefined }
              : summonBody.statBlock,
          range: targetPolicy.range,
          point: target.point,
          grid,
          sourceToken: scene.sourceToken,
          pointSeen: await seen(target.point),
          tokens: scene.tokens,
          actors: input.actors
        })
      : null
  const area =
    summonArea ??
    (zone && target.kind !== 'DIRECTED'
      ? evaluateEncounterZoneTarget({
          zone,
          range: targetPolicy.range,
          target,
          grid,
          sourceToken: scene.sourceToken,
          aimSeen: (await Promise.all(aimedPoints.map(seen))).every(Boolean)
        })
      : target.kind === 'CASTER_CENTERED'
        ? evaluateEncounterCasterCenteredAreaTarget({
            targetPolicy,
            grid,
            sourceToken: scene.sourceToken
          })
        : target.kind === 'DIRECTED'
          ? evaluateEncounterDirectedAreaTarget({
              targetPolicy,
              origin: target.origin,
              toward: target.toward,
              grid,
              sourceToken: scene.sourceToken
            })
          : target.kind === 'POINT'
            ? evaluateEncounterAreaTargetPolicy({
                targetPolicy,
                point: target.point,
                grid,
                sourceToken: scene.sourceToken,
                pointSeen: await seen(target.point)
              })
            : { refusal: 'UNSUPPORTED_AREA' as const })
  if (!area) throw new Error('The selected action area is not supported.')
  if ('refusal' in area)
    throw new LiveSessionDomainRejectionError(422, {
      code: 'DOMAIN_REJECTED',
      reason: 'TARGET_UNAVAILABLE',
      message: AREA_REFUSALS[area.refusal]
    })
  const origin =
    target.kind === 'CASTER_CENTERED' ? scene.sourceToken.position : areaActionTargetOrigin(target)
  // A zone that may not pass through a creature's space is turned away over one, or, when its casting
  // is spent on a placement that fails, left unplaced.
  const overOccupiedSpace =
    zone?.occupiedPlacement !== undefined &&
    occupantActorIdsOfArea({
      origin,
      shape: area.shape,
      casterActorId: caster.id,
      tokens: scene.tokens.map((token) => ({ ...token, id: token.tokenId })),
      actors: input.actors
    }).length > 0
  if (overOccupiedSpace && zone?.occupiedPlacement === 'REFUSED')
    throw new LiveSessionDomainRejectionError(422, {
      code: 'DOMAIN_REJECTED',
      reason: 'TARGET_UNAVAILABLE',
      message: AREA_REFUSALS.SPACE_OCCUPIED
    })
  const unaffectedActorIds = ('unaffectedActorIds' in target && target.unaffectedActorIds) || []
  // A zone names any number to spare; an instant area, only as many as the caster's features allow.
  const sparesMax = zone
    ? zone.choosesUnaffected
      ? Infinity
      : 0
    : source.kind === 'CHARACTER_ACTION'
      ? (source.candidate.sparesCreatures?.max ?? 0)
      : 0
  if (
    unaffectedActorIds.length &&
    (unaffectedActorIds.length > sparesMax ||
      unaffectedActorIds.some((id) => !input.actors.some((actor) => actor.id === id)))
  )
    throw new LiveSessionDomainRejectionError(422, {
      code: 'DOMAIN_REJECTED',
      reason: 'TARGET_UNAVAILABLE',
      message: 'This action cannot spare those creatures.'
    })
  return {
    caster,
    casterFacts,
    movementTargets,
    source,
    targetPolicy,
    summon:
      summonPlacement && summonBody && summonArea && 'shape' in summonArea
        ? {
            placement: summonPlacement,
            body: summonBody,
            point: origin,
            edgeLength: summonArea.shape.edgeLength
          }
        : null,
    scene: { ...scene, grid },
    area: { ...area, origin },
    /** Whether the casting is spent on a zone left unplaced over a creature's space. */
    placementSpent: overOccupiedSpace,
    placement:
      zone && !overOccupiedSpace
        ? {
            zone,
            appearSave,
            origin,
            shape: area.shape,
            regions: 'regions' in area ? area.regions : [],
            distanceStep: 'distanceStep' in area ? area.distanceStep : undefined,
            proximityReach: 'proximityReach' in area ? area.proximityReach : undefined,
            sourceToken: scene.sourceToken ?? null,
            unaffectedActorIds
          }
        : null
  }
}

const summonFormRefusal = (message: string) =>
  new LiveSessionDomainRejectionError(422, {
    code: 'DOMAIN_REJECTED',
    reason: 'TARGET_UNAVAILABLE',
    message
  })

/**
 * The body a summon conjures: its own stat block, or for a summon that authors forms the one the
 * caster picked, read from the System creature corpus, with the creature type the caster picked when
 * the summon offers several. Only a summon that authors forms takes either pick.
 */
async function readSummonBody(
  input: AreaPlanInput,
  placement: CompiledActionSummonPlacement | null
): Promise<
  | { kind: 'STAT_BLOCK'; statBlock: SummonStatBlockDto }
  | {
      kind: 'CREATURE'
      creature: EncounterActorFormCreature
      creatureTypeId: string | null
      count: number | null
      label: string
    }
  | null
> {
  const { target } = input.command
  const pick = summonFormPick(
    placement,
    target.kind === 'POINT'
      ? { formId: target.formId, creatureTypeId: target.creatureTypeId, count: target.count }
      : {}
  )
  if (pick && 'refusal' in pick) throw summonFormRefusal(pick.refusal)
  if (!pick)
    return placement && 'statBlock' in placement
      ? { kind: 'STAT_BLOCK', statBlock: placement.statBlock }
      : null
  const { form } = pick
  const creature = await readFormActorCreature(input, form)
  return {
    kind: 'CREATURE',
    creature: withSummonFormSpeeds(creature, form.speeds),
    creatureTypeId: pick.creatureTypeId,
    count: pick.count,
    label: form.label
  }
}

/** The Creature a summon form is: its System Creature, or the one its authored stat block makes. */
async function readFormActorCreature(input: AreaPlanInput, form: SummonFormPick['form']) {
  if ('statBlock' in form) {
    const response = await input.capture({ kind: 'SYSTEM_VOCABULARY' })
    if (response.kind !== 'SYSTEM_VOCABULARY')
      throw new Error('The System vocabulary is unavailable.')
    return summonFormActorCreature({
      form,
      systemId: input.state.gameSystemId,
      userId: input.initial.expectedUserId,
      vocabulary: response.snapshot
    })
  }
  if (!input.readFormCreature) throw new Error('The creature form cannot be read.')
  return input.readFormCreature(input.state.gameSystemId, form.creatureId)
}

export type AreaScene = Awaited<ReturnType<typeof prepareAreaScene>>
type ReachToken = AreaScene['scene']['tokens'][number]

/**
 * What a multi-creature action reaches: the caster, and the Scene and area the action was aimed in.
 * A list of chosen creatures may be aimed at no Scene at all, and at no area within one.
 */
export type AreaReach = Pick<
  AreaScene,
  'caster' | 'casterFacts' | 'movementTargets' | 'placement'
> & {
  scene: AreaScene['scene'] | null
  area: AreaScene['area'] | null
  /** The creature the action summons at the picked point; only a point action authors one. */
  summon?: AreaScene['summon']
}

/**
 * The Scene a list of chosen creatures was aimed in. Positions are read only when the caster saw the
 * Scene; without them range is unchecked. An action that names an area is aimed at a point on it.
 */
export async function prepareChosenActorsReach(
  input: AreaPlanBase & { command: ChosenActorsCommand },
  sourced: Awaited<ReturnType<typeof prepareCasterSource>>
): Promise<AreaReach> {
  const { command, state, capture } = input
  const { caster, casterFacts, movementTargets, targetPolicy, zone } = sourced
  const request = command.target.scene
  const reach = { caster, casterFacts, movementTargets, scene: null, area: null, placement: null }
  // A zone a failed save leaves around its target is placed on that creature's token.
  const enclosesTarget = zone?.attachment === 'PRIMARY_TARGET'
  if (!request) {
    if (enclosesTarget) throw zoneTargetRefusal()
    return reach
  }
  if (targetPolicy.shape !== null && request.point)
    return {
      ...(await prepareAreaScene(
        {
          ...input,
          command: {
            ...command,
            target: {
              kind: 'POINT',
              sceneId: request.sceneId,
              expectedSceneVersion: request.expectedSceneVersion,
              point: request.point
            }
          }
        },
        sourced
      )),
      placement: null
    }
  const captured = await capture({
    kind: 'ACTION_AREA_SCENE',
    command: {
      actorId: command.actorId,
      sceneId: request.sceneId,
      expectedSceneVersion: request.expectedSceneVersion
    }
  })
  if (captured.kind !== 'ACTION_AREA_SCENE') throw new Error('Action Scene context is unavailable.')
  const scene = {
    ...captured.context,
    grid: resolveEncounterSceneGrid({ encounter: state, sceneGrid: captured.context.sceneGrid })
  }
  if (!enclosesTarget) return { ...reach, scene }
  const [targetActorId] = command.target.actorIds
  const targetToken = scene.tokens.find((token) => token.actorId === targetActorId)
  const area = pointAreaOfShape(zone.shape)
  const shape = area && pointAreaInSceneCoordinates(area, scene.grid)
  if (!targetToken || !shape) throw zoneTargetRefusal()
  return {
    ...reach,
    scene,
    placement: {
      zone,
      appearSave: sourced.appearSave,
      origin: targetToken.position,
      shape,
      regions: [],
      distanceStep: undefined,
      proximityReach: undefined,
      sourceToken: targetToken,
      unaffectedActorIds: []
    }
  }
}

const zoneTargetRefusal = () =>
  new LiveSessionDomainRejectionError(422, {
    code: 'DOMAIN_REJECTED',
    reason: 'TARGET_UNAVAILABLE',
    message: 'This action must name a creature on the map.'
  })

/** The reach of a pending multi-creature action, read again as the room stands now. */
export async function prepareReach(input: ReachPlanInput): Promise<AreaReach> {
  const { command } = input
  if (command.target.kind !== 'ACTORS')
    return prepareAreaScene({ ...input, command: { ...command, target: command.target } })
  return prepareChosenActorsReach(
    { ...input, command: { ...command, target: command.target } },
    await prepareCasterSource(input, 'ACTORS')
  )
}

/** One creature's action mechanics against the point's Scene, as its sealed save was prepared. */
export async function prepareAreaTarget(
  input: ReachPlanInput & {
    base: AreaReach
    actor: EncounterRunActorState
    /** Null when the creature has no token on the Scene, or the action reaches no Scene. */
    token: ReachToken | null
  }
) {
  const { base, actor, token } = input
  const sceneContext =
    base.scene && token
      ? {
          sceneId: base.scene.sceneId,
          sceneVersion: base.scene.sceneVersion,
          sourceToken: base.scene.sourceToken,
          targetToken: token,
          grid: base.scene.grid
        }
      : null
  return {
    token,
    sceneContext,
    prepared: await prepareCasterActionOnTarget(input, {
      saveWindow: true,
      caster: base.caster,
      target: actor,
      movementTargets: base.movementTargets,
      sceneContext,
      origin:
        base.scene && base.area
          ? {
              point: base.area.origin,
              sceneId: base.scene.sceneId,
              sceneVersion: base.scene.sceneVersion
            }
          : undefined
    })
  }
}

type ActionMechanicsInput = Parameters<typeof prepareEncounterActionMechanics>[0]

/**
 * Reads the caster's action as the Run holds it now, a repeat or granted action a held Effect offers
 * included (D160, D166), so an offered action aims its area the way the caster's own does.
 */
function loadCasterActionSource(
  input: Pick<AreaPlanBase, 'state' | 'system' | 'activeEffectsByActorId' | 'capture'>,
  casterFacts: MovementTargets | undefined
): ActionMechanicsInput['loadSource'] {
  return async (source) =>
    resolveEncounterActionSource({
      ...source,
      ...(await readNativeActionSourceOffers({
        capture: input.capture,
        actorId: source.actor.id,
        actionId: source.actionId,
        state: input.state,
        activeEffectsByActorId: input.activeEffectsByActorId,
        characterRules: casterFacts?.characterFacts?.ruleEvaluation
      })),
      system: input.system,
      spells: await readNativeLiveSpellPins(input.capture)
    })
}

/**
 * The caster's action mechanics against one creature, whatever shape the action's target takes: an
 * attack at one creature prepares them once, a point area seals them per caught creature and a list of
 * chosen creatures prepares them for each one named. What the command fixes of the action is read
 * here, once; each shape gives the Scene it reads the creature on.
 */
export function prepareCasterActionOnTarget(
  input: Pick<
    AreaPlanBase,
    'state' | 'system' | 'actors' | 'activeEffectsByActorId' | 'capture'
  > & {
    command: Pick<
      ResolveEncounterActionInputDto,
      | 'actionId'
      | 'castModifierId'
      | 'castModifierActorIds'
      | 'spentUnits'
      | 'acceptedWieldConflict'
      | 'target'
    >
  },
  action: {
    caster: EncounterRunActorState
    target: EncounterRunActorState
    movementTargets: ReadonlyMap<string, MovementTargets>
    sceneContext: Parameters<typeof prepareEncounterActionMechanics>[0]['sceneContext']
    /** Where an area starts: its saves are made against what each creature sees of this point. */
    origin?: { point: ScenePoint; sceneId: string; sceneVersion: number }
    /** Runs this synthetic action of the caster in place of the command action (a forced-movement collision). */
    capability?: EncounterBasicActionCapabilityDescriptor
    /** Shows the creature's save a d20 window when it holds dice for after it (D168); a sealed area save does. */
    saveWindow?: boolean
    /**
     * What an attack at one creature reads on its own Scene, in place of an area's reading from its
     * origin: the decoy it is rolled against, the dice others roll against it, and its Scene, state
     * and source loaders.
     */
    attack?: Partial<
      Omit<
        ActionMechanicsInput,
        | 'state'
        | 'actor'
        | 'target'
        | 'actors'
        | 'actionId'
        | keyof ReturnType<typeof castChoice>
        | 'spentUnits'
        | 'dividedAmount'
        | 'ammunition'
        | 'wieldConflictAcceptance'
        | 'overridable'
        | 'saveWindow'
        | 'movementTargets'
        | 'sceneContext'
      >
    >
  }
) {
  const { origin, sceneContext, capability } = action
  return prepareEncounterActionMechanics({
    state: input.state,
    actor: action.caster,
    target: action.target,
    actors: input.actors,
    actionId: capability?.actionId ?? input.command.actionId,
    ...(capability ? {} : castChoice(input.command)),
    spentUnits: capability ? undefined : input.command.spentUnits,
    dividedAmount: capability ? undefined : healShareOf(input.command.target, action.target.id),
    ammunition: ammunitionCommandChoice(input.command.target),
    wieldConflictAcceptance: {
      kind: 'PROMPTED',
      accepted: capability ? null : input.command.acceptedWieldConflict,
      handHolds: encounterSourceHandHolds(input.activeEffectsByActorId, action.caster.id)
    },
    overridable: true,
    saveWindow: action.saveWindow,
    movementTargets: action.movementTargets,
    sceneContext,
    loadAttackPerception:
      origin && sceneContext
        ? ({ targetFacts }) =>
            readNativeLivePointPerception({
              state: input.state,
              system: input.system,
              observer: targetFacts,
              point: origin.point,
              sceneContext: {
                sceneId: origin.sceneId,
                sceneVersion: origin.sceneVersion,
                grid: sceneContext.grid
              },
              capture: input.capture
            })
        : undefined,
    loadCover:
      origin && sceneContext
        ? ({ sourceFacts, targetFacts }) =>
            readNativeLiveCover({
              state: input.state,
              system: input.system,
              sourceActorId: sourceFacts.actor.id,
              targetActorId: targetFacts.actor.id,
              originPoint: origin.point,
              refuseBlocked: true,
              sceneContext: {
                sceneId: origin.sceneId,
                sceneVersion: origin.sceneVersion,
                grid: sceneContext.grid
              },
              capture: input.capture
            })
        : undefined,
    loadSource: capability
      ? async () => ({ kind: 'BASIC_ACTION', actor: action.caster, capability })
      : loadCasterActionSource(input, action.movementTargets.get(action.caster.id)),
    loadRelationshipFacts: nativeLiveRelationshipFacts({
      activeEffectsByActorId: input.activeEffectsByActorId
    }),
    ...action.attack
  }).catch(refuseStaleCharacterAction)
}

type ReactionSources = Pick<ActionMechanicsInput, 'loadSource' | 'loadRelationshipFacts'>

/** Where a reaction to a multi-creature cast reads its holder's action from. */
const reachReactionSources = (
  input: Pick<AreaPlanBase, 'system' | 'capture' | 'activeEffectsByActorId'>
): ReactionSources => ({
  loadSource: async (source) =>
    resolveEncounterActionSource({
      ...source,
      system: input.system,
      spells: await readNativeLiveSpellPins(input.capture)
    }),
  loadRelationshipFacts: nativeLiveRelationshipFacts({
    activeEffectsByActorId: input.activeEffectsByActorId
  })
})

/** Prepares a reaction a creature a ray hit holds, as that creature's own action on itself (D219). */
export const prepareReachReaction =
  (
    input: ReachPlanInput,
    holder: EncounterRunActorState,
    movementTargets: () => Promise<ReadonlyMap<string, MovementTargets>>
  ) =>
  async (actionId: string) =>
    prepareEncounterActionMechanics({
      state: input.state,
      actor: holder,
      target: holder,
      actors: input.actors,
      actionId,
      wieldConflictAcceptance: { kind: 'UNPROMPTED' },
      overridable: false,
      movementTargets: await movementTargets(),
      sceneContext: null,
      ...reachReactionSources(input)
    })

/** The sight of the Scene a multi-creature cast is aimed on, which the reactions to its attack rolls read. */
const reachAttackPerception =
  (
    input: Pick<AreaPlanBase, 'state' | 'system' | 'capture'>,
    scene: NonNullable<AreaReach['scene']>
  ): NonNullable<ActionMechanicsInput['loadAttackPerception']> =>
  ({ sourceFacts, targetFacts, roller }) =>
    readNativeLiveAttackPerception({
      state: input.state,
      system: input.system,
      attacker: sourceFacts,
      target: targetFacts,
      roller,
      sceneContext: scene,
      capture: input.capture
    })

/**
 * The creatures that may roll a die against an attack roll the caster makes at one creature of a
 * multi-creature cast, each in turn (D219), as for an attack at one creature. Range is read from the
 * Scene, so a cast aimed off any Scene offers no such reaction.
 */
export async function reachRollReactions(
  input: ReachPlanInput,
  reach: Pick<AreaReach, 'caster' | 'scene' | 'movementTargets'>
) {
  const { scene } = reach
  if (!scene) return nativeRollReactionTurns([], [])
  return nativeRollReactionTurns(
    await discoverNativeRollReactions({
      state: input.state,
      actors: input.actors,
      system: input.system,
      roller: reach.caster,
      movementTargets: reach.movementTargets,
      loadTarget: input.loadTarget,
      loadScene: async () => ({ ...scene, rollerToken: scene.sourceToken }),
      loadAttackPerception: reachAttackPerception(input, scene),
      actionSources: reachReactionSources(input),
      capture: input.capture
    }),
    input.reactionChildren.ancestors
  )
}

/**
 * The reaction window of a multi-creature cast, held over the caster's lead preparation of the
 * action, or the window of one ray of its list, held over that ray's own preparation.
 */
export function reachCastPause(
  input: AreaPlanBase & Pick<Parameters<typeof createNativeCastPause>[0], 'command'>,
  cast: {
    reach: Pick<AreaReach, 'scene'> & {
      movementTargets: ReadonlyMap<string, MovementTargets>
    }
    lead: AreaPrepared
    chosenActorIds: readonly string[] | null
    occurrenceId: string
    occurredAt: string
    answer: NativeCastReactionAnswer | null
    /**
     * The ray's own reaction children when the window is one ray's, whose aim at its creature is
     * heard before its d20 (D217); the whole cast's window names no ray and hears no aim.
     */
    ray?: Pick<ReachPlanInput['reactionChildren'], 'recorded' | 'resumedOffer'>
  }
) {
  const { scene } = cast.reach
  return createNativeCastPause({
    runtime: input.runtime,
    state: input.state,
    actors: input.actors,
    activeEffectsByActorId: input.activeEffectsByActorId,
    loadTarget: input.loadTarget,
    capture: input.capture,
    command: input.command,
    prepared: cast.lead,
    movementTargets: cast.reach.movementTargets,
    reactionSources: reachReactionSources(input),

    // Range is read from the Scene, so a cast aimed at none offers no reaction.
    readScene: scene ? async () => scene : null,
    chosenActorIds: cast.chosenActorIds,
    attackPerception: scene ? reachAttackPerception(input, scene) : null,
    // A list's attack is aimed ray by ray, so only a ray's own window hears its aim.
    hearsAim: cast.ray !== undefined,
    reactionChildren: { ...input.reactionChildren, ...cast.ray },
    occurrenceId: cast.occurrenceId,
    occurredAt: cast.occurredAt,
    userId: input.initial.expectedUserId,
    answer: cast.answer,
    resumed: input.castResume !== undefined
  })
}

/** What a multi-creature cast carries out of its reaction window into its saves or its commit. */
export type ReachCastWindow = {
  occurrenceId: string
  occurrenceVersion: number
  occurredAt: string
  /**
   * The answer that moved the held cast on; null when it opened just now or the room resumed it from
   * a chosen reaction's child action.
   */
  response: ResolveRuleOccurrenceInputDto | null
  initiatorUserId: string
  pause: ReturnType<typeof reachCastPause>
}

/**
 * Opens a multi-creature cast to the reactions of other Characters before any creature is touched
 * (D127). The cast is either ended or held for a reaction, which is the plan to return, or goes on
 * under the occurrence it runs under. A reaction that
 * runs as its holder's own action (D219) holds the cast until the room resumes it from that child.
 */
export async function openReachCastWindow(
  input: ReachPlanInput,
  cast: {
    reach: AreaReach
    lead: AreaPrepared
    /** The creatures a chosen-list cast names, who may answer being chosen; null for any other shape. */
    chosenActorIds: readonly string[] | null
    evaluation: Awaited<ReturnType<typeof evaluateNativeLiveActionEconomy>>
    ruleOverrides: ReturnType<typeof reachRuleOverrides>
  }
) {
  const { castResume } = input
  const { lead, ruleOverrides } = cast
  const continuation = castResume?.continuation
  const response = continuation?.type === 'RESOLVE_RULE_OCCURRENCE' ? continuation : null
  const occurrenceId = continuation ? continuation.occurrenceId : crypto.randomUUID()
  const occurrenceVersion = continuation ? continuation.expectedOccurrenceVersion + 1 : 0
  const occurredAt = new Date().toISOString()
  const initiatorUserId = castResume?.initiatorUserId ?? input.initial.expectedUserId
  const actionEconomy = cast.evaluation.economy?.consumption ?? null
  const currentnessChecksum = encounterActionCurrentnessChecksum({
    prepared: lead,
    actionEconomy,
    attackAction: cast.evaluation.attackAction,
    maintenance: null,
    sceneContext: null
  })
  if (
    castResume &&
    castResume.currentnessChecksum !== currentnessChecksum &&
    !reactedUnderAwaitedChild(input.reactionChildren.recorded, input.reactionChildren.committed, [
      lead.actor.id,
      lead.target.id
    ])
  )
    throw new Error('The pending action source or target changed.')
  const pause = reachCastPause(input, {
    reach: cast.reach,
    lead,
    chosenActorIds: cast.chosenActorIds,
    occurrenceId,
    occurredAt,
    answer: castResume?.answer ?? null
  })
  const advanced = await pause.advance({ actionEconomy, ruleOverrides, occurrenceVersion })
  if (advanced.kind !== 'NONE')
    return {
      kind: 'PLAN' as const,
      plan: {
        ...advanced,
        command: input.command,
        response,
        initiatorUserId,
        fingerprint: input.fingerprint,
        occurrenceId,
        occurrenceVersion,
        occurredAt,
        prepared: lead,
        ruleOverrides,
        currentnessChecksum,
        // Area effects are not gated by an incoming-attack ward, so no failed ward turned them.
        passedIncomingGate: undefined,
        retargeted: []
      }
    }
  return {
    kind: 'OPEN' as const,
    window: {
      occurrenceId,
      occurrenceVersion,
      occurredAt,
      response,
      initiatorUserId,
      pause
    } satisfies ReachCastWindow
  }
}

/** The creatures a rolled hit-point pool covers, lowest current hit points first (Sleep). */
export function hitPointPoolCovered<Caught extends { actor: EncounterRunActorState }>(
  caught: readonly Caught[],
  pool: number,
  targeting: CompiledActionTargetPolicy['targeting'],
  movementTargets: ReadonlyMap<
    string,
    { state: { current: number; conditions: readonly string[] } }
  >
) {
  const covered = new Set(
    selectHitPointPoolTargets(
      pool,
      caught.map(({ actor }) => ({
        actorId: actor.id,
        currentHitPoints: movementTargets.get(actor.id)!.state.current,
        creatureTypeId: snapshotCreatureTypeId(actor),
        conditionIds: movementTargets.get(actor.id)!.state.conditions
      })),
      targeting
    )
  )
  return caught.filter(({ actor }) => covered.has(actor.id))
}

/** One creature a multi-creature action reaches, prepared as the action opened. */
export type ReachTarget = Awaited<ReturnType<typeof prepareAreaTarget>> & {
  actor: EncounterRunActorState
  /** Whether the caster perceived the creature as the action opened (D100). */
  perceivedByCaster: boolean
}

export type AreaPrepared = Awaited<ReturnType<typeof prepareAreaTarget>>['prepared']

/** The plans the lead target's action could hold: a roll table's rows are all candidates until it rolls. */
export function leadActiveEffectPlans(prepared: AreaPrepared) {
  return encounterActiveEffectPlans(
    prepared,
    prepared.plan.kind === 'SINGLE_GRAPH' ? prepared.plan.published : prepared.plan.test.published
  )
}

/**
 * The warnings a multi-creature action raises, refused unless the caster acknowledged them. A point
 * area catches everyone in it, so no per-target rule applies; a list of chosen creatures checks each
 * creature it names.
 */
export function reachRuleOverrides(input: {
  command: Pick<ReachCommand, 'target' | 'acknowledgedWarnings'>
  lead: AreaPrepared
  evaluation: Awaited<ReturnType<typeof evaluateNativeLiveActionEconomy>>
  areaWarnings: readonly EncounterRuleWarningDto[]
  targets: readonly Pick<ReachTarget, 'prepared' | 'sceneContext'>[]
  movementTargets: ReadonlyMap<string, MovementTargets>
  facing: FacingRule | null
}): EncounterRuleWarningDto[] {
  const { activationCode, economy, suppressed } = input.evaluation
  const caster = input.movementTargets.get(input.lead.actor.id)
  if (!caster) throw new Error('Encounter rules input binding mismatch.')
  const shared = {
    preparedWarnings: [
      ...input.lead.ruleWarnings,
      ...encounterFleeActionWarnings({
        sourceActorIds: encounterConditionFleeSources(caster),
        activationCode,
        dash: false
      }),
      ...(suppressed ? [encounterActionSuppressedWarning(activationCode)] : [])
    ],
    areaWarnings: input.areaWarnings,
    actionEconomy: economy,
    activationCode,
    acknowledged: input.command.acknowledgedWarnings
  }
  const deadCharacterIds = deadCharacterIdsOfTargets(input.movementTargets.values())
  const linkFloor =
    leadActiveEffectPlans(input.lead).find(({ actorLinkContribution }) => actorLinkContribution)
      ?.actorLinkContribution?.excludesAbilityAtOrBelow ?? null
  const ruleWarnings =
    input.command.target.kind === 'ACTORS'
      ? evaluateEncounterActorsRuleWarnings({
          ...shared,
          targets: input.targets.map(({ prepared, sceneContext }) => ({
            target: {
              actor: prepared.actor,
              target: prepared.target,
              targetPolicy: prepared.targetPolicy,
              makesAttackRoll: prepared.makesAttackRoll,
              sceneContext,
              facing: input.facing
            },
            targetDefeated: isEncounterActorDefeated(prepared.target, deadCharacterIds),
            targetCreatureTypeId: snapshotCreatureTypeId(prepared.target),
            targetLinkAbilityScore:
              linkFloor && snapshotAbilityScore(prepared.target, linkFloor.ability)
          })),
          linkAbilityFloor: linkFloor?.score ?? null
        })
      : evaluateEncounterAreaRuleWarnings(shared)
  if (ruleWarnings.kind === 'UNSUPPORTED_TARGET')
    throw new LiveSessionDomainRejectionError(422, {
      code: 'DOMAIN_REJECTED',
      reason: 'TARGET_UNAVAILABLE',
      message: 'The selected action does not permit this target.'
    })
  if (ruleWarnings.kind === 'UNACKNOWLEDGED')
    throw new LiveSessionDomainRejectionError(422, {
      code: 'DOMAIN_REJECTED',
      reason: 'RULE_WARNINGS',
      message: RULE_WARNINGS_MESSAGE,
      warnings: ruleWarnings.warnings
    })
  return ruleWarnings.overrides
}

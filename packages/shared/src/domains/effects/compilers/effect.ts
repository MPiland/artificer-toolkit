import type {
  ApplyGrantAuthored,
  EffectAuthored,
  EffectInvocationAuthored,
  EffectPathAuthored,
  ForcedMovementAuthored,
  FollowUpCheckAuthored,
  FollowUpCheckBranchAuthored,
  FollowUpSaveAuthored,
  FailedByRowAuthored,
  FollowUpSaveBandAuthored,
  FollowUpSaveBranchAuthored,
  HealAuthored,
  ManifestAuthored,
  ManifestBehaviorAuthored,
  ManifestComponentAuthored,
  ManifestProximityRuleAuthored,
  OutcomeAuthored,
  PathChoiceOptionAuthored,
  PathFailedByTierRowAuthored,
  PathHitPointTierRowAuthored,
  PathRollTableRowAuthored,
  OptionalOnHitAuthored,
  RestoreResourceAuthored,
  SpellSlotExchangeAuthored,
  HitPointMaximumReductionAuthored,
  ScalarReductionAuthored,
  TelepathicLinkAuthored,
  PlantPortalAuthored,
  ActorRelationshipAuthored,
  FacetAuthored,
  PathChosenItemAuthored,
  PathLifecycleAuthored,
  ResultBlockGateAuthored,
  RangeAuthored,
  ResultBlockAuthored,
  TargetingAuthored
} from '#authored'
import {
  EFFECT_KIND,
  PATH_GROUP_TYPE,
  PATH_RESOLUTION_KIND,
  PATH_ROLL_TABLE_KIND,
  type PathRollTableKind,
  type Trigger,
  type PathCode,
  type PathGroupType,
  type PathUsage
} from '#core'
import { assertNever, compileSuccess, unwrapCompileResult, type CompileResult } from '#utils'
import {
  compileConditionEffect,
  compileDamageEffect,
  compileDuration,
  type CompiledConditionEffect,
  type CompiledDamageEffect,
  type CompiledDuration
} from '#compilers'

type AuthoredEffectOffer = NonNullable<PathLifecycleAuthored['effectOffers']>[number]

/**
 * An offer once its Effect has resolved the paths it names (D166): a repeat offer carries the
 * Effect subset it re-runs, with the offer's activation as the invocation's, in place of `pathIds`.
 */
export type CompiledEffectOffer =
  | {
      kind: 'MOVE_HELD_EFFECT'
      offeredTo: AuthoredEffectOffer['offeredTo']
      when: 'HOLDER_AT_ZERO_HP'
      activation: AuthoredEffectOffer['activation']
      range: NonNullable<AuthoredEffectOffer['range']>
    }
  | {
      kind: 'REPEAT_SOURCE_PATH'
      offeredTo: 'SOURCE'
      activation: AuthoredEffectOffer['activation']
      effect: EffectAuthored
      target?: NonNullable<AuthoredEffectOffer['target']>
      origin?: NonNullable<AuthoredEffectOffer['origin']>
      castTurnUse?: NonNullable<AuthoredEffectOffer['castTurnUse']>
      usesPerTurn?: number
    }

export type CompiledPathLifecycle = Omit<PathLifecycleAuthored, 'effectOffers'> & {
  effectOffers?: CompiledEffectOffer[]
}

export type CompiledEffect = {
  id: string
  entryId: string
  /** Exact authored result-block identity, distinct from option/row entry identity. */
  resultBlockId: string
  pathGroupId: string
  pathCode: PathCode
  pathOrder: number
  entryOrder: number
  label?: string
  description?: string
  maintenanceDefinitionId?: string
  duration?: CompiledDuration
  lifecycle?: CompiledPathLifecycle
  /** The target condition that must hold when the action resolves, else the entry does nothing to that target. */
  gate?: ResultBlockGateAuthored
  /** The damage types that switch the entry off for a target that took any since its last turn began. */
  suppressedByDamageTypeIds?: string[]
  /** Set on a hit-point tier's entries: the tier resolves only while the target's hit points are at most this. */
  hitPointTier?: { atMost: number }
  /** Set on a failed-by row's entries: the row resolves only when the save failed by this much or more. */
  failedByTier?: { failedBy: number }
  restrictions?: FacetAuthored
  usage?: PathUsage
  /**
   * What a once-per-turn entry spends. Set when a passive Feature's rider is merged into an attack
   * (the Feature's id, so every Effect of that Feature shares one use); absent, the entry's own
   * Effect is the key.
   */
  usageKey?: string
  rangeOverride?: RangeAuthored
  targetingOverride?: TargetingAuthored
  chosenItem?: PathChosenItemAuthored
  /**
   * Set on an optional on-hit rider's entry merged into a weapon attack (D123): the entry resolves
   * only when its rider is among the ones the player chose, paying this cost. `grantedByEffectId`
   * names the granted action's authored Effect whose attacks alone offer it (a `GRANTED_ACTION_OPTION`).
   */
  optionalRider?: {
    riderId: string
    label: string
    cost: OptionalOnHitAuthored
    grantedByEffectId?: string
  }
  /** Set on a CHOICE option's entries: the option is offered only while this optional rule is on. */
  requiresOptionalRule?: { definitionId: string }
  outcome: CompiledEffectOutcome
} & (
  | {
      resolutionKind: typeof PATH_RESOLUTION_KIND.DIRECT
      groupKind: keyof typeof PATH_GROUP_TYPE
      /** A CHOICE option's own result kind, which the entry keeps once the option is picked (D148). */
      optionGroupKind?: typeof PATH_GROUP_TYPE.SINGLE | typeof PATH_GROUP_TYPE.SEQUENTIAL
      /** A CHOICE option's System roll influence on the initiator's contest check when it is picked. */
      initiatorCheckInfluence?: string
    }
  | ({
      resolutionKind: typeof PATH_RESOLUTION_KIND.ROLL_TABLE
      groupKind: PathGroupType
    } & (
      | {
          rollTableKind: typeof PATH_ROLL_TABLE_KIND.RANGE
          die: string
          rollRange: [number, number]
        }
      | {
          rollTableKind: typeof PATH_ROLL_TABLE_KIND.EXACT
          die: string
          rollValue: number
        }
    ))
)

export type CompiledEffectGroup = {
  id: string
  order: number
  invocation: EffectInvocationAuthored
  entries: CompiledEffectEntry[]
  /** The Effect belongs to a spell that needs Concentration; set by the spell compiler. */
  requiresConcentration?: true
}

export type CompiledRollTableRepeat = {
  id: string
  entryId: string
  pathGroupId: string
  pathCode: PathCode
  pathOrder: number
  entryOrder: number
  resolutionKind: typeof PATH_RESOLUTION_KIND.ROLL_TABLE_REPEAT
  groupKind: PathGroupType
  die: string
  repeatCount: number
  rerollValues: number[]
} & (
  | {
      rollTableKind: typeof PATH_ROLL_TABLE_KIND.RANGE
      rollRange: [number, number]
    }
  | {
      rollTableKind: typeof PATH_ROLL_TABLE_KIND.EXACT
      rollValue: number
    }
)

export type CompiledEffectEntry = CompiledEffect | CompiledRollTableRepeat

type CreatureManifestAuthored = Extract<ManifestAuthored, { manifestKind: 'CREATURE' }>
type SummonManifestAuthored = Extract<ManifestAuthored, { manifestKind: 'SUMMON' }>
type NonCreatureManifestAuthored = Exclude<
  ManifestAuthored,
  CreatureManifestAuthored | SummonManifestAuthored
>

export type CompiledManifestComponent = Omit<ManifestComponentAuthored, 'behaviors'> & {
  behaviors?: CompiledEffectGroup[]
}

export type CompiledManifestProximityRule = Omit<ManifestProximityRuleAuthored, 'behavior'> & {
  behavior: CompiledEffectGroup
}

export type CompiledManifest =
  | CreatureManifestAuthored
  | (Omit<SummonManifestAuthored, 'behaviors'> & {
      behaviors?: CompiledEffectGroup[]
    })
  | (Omit<NonCreatureManifestAuthored, 'behaviors' | 'components' | 'proximityRule'> & {
      behaviors?: CompiledEffectGroup[]
      components?: CompiledManifestComponent[]
      proximityRule?: CompiledManifestProximityRule
    })

export type CompiledNoOutcome = {
  id: string
  effectKind: 'NO_OUTCOME'
}

type CompiledFollowUpBand = Omit<FollowUpSaveBandAuthored, 'outcomes'> & {
  outcomes: CompiledEffectOutcome[]
}

export type CompiledFollowUpBranch =
  | Exclude<FollowUpSaveBranchAuthored, { kind: 'OUTCOMES' }>
  | ({ kind: 'OUTCOMES' } & CompiledFollowUpBand)

export type CompiledFollowUpFailure =
  | CompiledFollowUpBranch
  | { kind: 'FAILED_BY_TIERS'; results: (FailedByRowAuthored & CompiledFollowUpBand)[] }

export type CompiledFollowUpSave = Omit<
  FollowUpSaveAuthored,
  'onSuccess' | 'onFailure' | 'onDurationComplete'
> & {
  /** Preserved immutable policies for a recurring d20; evaluation stays System-owned. */
  repeatRollInfluence?: FollowUpSaveAuthored['repeatRollInfluence']
  repeatAttemptGate?: FollowUpSaveAuthored['repeatAttemptGate']
  onSuccess: CompiledFollowUpBranch
  onFailure: CompiledFollowUpFailure
  onDurationComplete?: CompiledFollowUpBranch
}

export type CompiledFollowUpCheck = Omit<FollowUpCheckAuthored, 'onSuccess' | 'onFailure'> & {
  onSuccess: CompiledFollowUpBranch
  onFailure: CompiledFollowUpBranch
}

export type CompiledEffectOutcome =
  | CompiledNoOutcome
  | CompiledDamageEffect
  | HitPointMaximumReductionAuthored
  | ScalarReductionAuthored
  | CompiledConditionEffect
  | HealAuthored
  | ApplyGrantAuthored
  | ForcedMovementAuthored
  | CompiledManifest
  | CompiledFollowUpSave
  | CompiledFollowUpCheck
  | import('#authored').MovementRuleAuthored
  | import('#authored').ActionEconomyRuleAuthored
  | import('#authored').ReviveAuthored
  | import('#authored').StabilizeAuthored
  | import('#authored').KillAuthored
  | import('#authored').HitPointsToZeroAuthored
  | RestoreResourceAuthored
  | SpellSlotExchangeAuthored
  | TelepathicLinkAuthored
  | PlantPortalAuthored
  | ActorRelationshipAuthored
  | import('#authored').ConcealFromObserversAuthored
  | import('#authored').RemoveFromPlayAuthored
  | import('#authored').DetectConcealedAuthored
  | import('#authored').CancelTriggeringEventAuthored
  | import('#authored').SubtractFromTriggeringRollAuthored
  | import('#authored').ImposeRollModeOnTriggeringRollAuthored
  | import('#authored').SourceImmunityAuthored
  | import('#authored').ReleaseChosenItemAuthored
  | import('#authored').EndEffectsAuthored
  | import('#authored').DegradeEquipmentAuthored
  | import('#authored').TeleportAuthored
  | import('#authored').ManualAdjudicationAuthored

function compileBehaviors(
  behaviors: ManifestBehaviorAuthored[] | undefined
): CompiledEffectGroup[] | undefined {
  return behaviors?.length ? behaviors.map((effect) => compileEffect(effect)) : undefined
}

function compileManifestOutcome(outcome: ManifestAuthored): CompiledManifest {
  if (outcome.manifestKind === 'CREATURE') return outcome

  if (outcome.manifestKind === 'SUMMON') {
    const { behaviors: authoredBehaviors, ...base } = outcome
    const behaviors = compileBehaviors(authoredBehaviors)
    return {
      ...base,
      ...(behaviors ? { behaviors } : {})
    }
  }

  const {
    behaviors: authoredBehaviors,
    components: authoredComponents,
    proximityRule: authoredProximityRule,
    ...base
  } = outcome
  const behaviors = compileBehaviors(authoredBehaviors)
  const components = authoredComponents?.map((component) => {
    const { behaviors: authoredComponentBehaviors, ...componentBase } = component
    const componentBehaviors = compileBehaviors(authoredComponentBehaviors)
    return {
      ...componentBase,
      ...(componentBehaviors ? { behaviors: componentBehaviors } : {})
    }
  })

  return {
    ...base,
    ...(behaviors ? { behaviors } : {}),
    ...(components ? { components } : {}),
    ...(authoredProximityRule
      ? {
          proximityRule: {
            ...authoredProximityRule,
            behavior: compileEffect(authoredProximityRule.behavior)
          }
        }
      : {})
  }
}

const compileFollowUpBand = <TBand extends { outcomes: OutcomeAuthored[] }>(band: TBand) => ({
  ...band,
  outcomes: band.outcomes.flatMap(compileOutcomePayload)
})

function compileFollowUpBranch(
  branch: FollowUpSaveBranchAuthored | FollowUpCheckBranchAuthored
): CompiledFollowUpBranch {
  return branch.kind === 'OUTCOMES' ? compileFollowUpBand(branch) : branch
}

function compileFollowUpSave(outcome: FollowUpSaveAuthored): CompiledFollowUpSave {
  const { onSuccess, onFailure, onDurationComplete, ...base } = outcome
  return {
    ...base,
    onSuccess: compileFollowUpBranch(onSuccess),
    onFailure:
      onFailure.kind === 'FAILED_BY_TIERS'
        ? { ...onFailure, results: onFailure.results.map(compileFollowUpBand) }
        : compileFollowUpBranch(onFailure),
    ...(onDurationComplete ? { onDurationComplete: compileFollowUpBranch(onDurationComplete) } : {})
  }
}

function compileFollowUpCheck(outcome: FollowUpCheckAuthored): CompiledFollowUpCheck {
  const { onSuccess, onFailure, ...base } = outcome
  return {
    ...base,
    onSuccess: compileFollowUpBranch(onSuccess),
    onFailure: compileFollowUpBranch(onFailure)
  }
}

function compileOutcomePayload(outcome: OutcomeAuthored): CompiledEffectOutcome[] {
  switch (outcome.effectKind) {
    case EFFECT_KIND.CONDITION:
      return compileConditionEffect(outcome)
    case EFFECT_KIND.DAMAGE:
      return compileDamageEffect(outcome)
    case EFFECT_KIND.HIT_POINT_MAXIMUM_REDUCTION:
    case EFFECT_KIND.SCALAR_REDUCTION:
      return [outcome]
    case EFFECT_KIND.HEAL:
    case EFFECT_KIND.APPLY_GRANT:
    case EFFECT_KIND.FORCED_MOVEMENT:
    case EFFECT_KIND.TELEPORT:
      return [outcome]
    case EFFECT_KIND.FOLLOW_UP_SAVE:
      return [compileFollowUpSave(outcome)]
    case EFFECT_KIND.FOLLOW_UP_CHECK:
      return [compileFollowUpCheck(outcome)]
    case EFFECT_KIND.MOVEMENT_RULE:
    case EFFECT_KIND.ACTION_ECONOMY_RULE:
    case EFFECT_KIND.STABILIZE:
    case EFFECT_KIND.KILL:
    case EFFECT_KIND.HIT_POINTS_TO_ZERO:
    case EFFECT_KIND.REVIVE:
    case EFFECT_KIND.RESTORE_RESOURCE:
    case EFFECT_KIND.SPELL_SLOT_EXCHANGE:
    case EFFECT_KIND.TELEPATHIC_LINK:
    case EFFECT_KIND.PLANT_PORTAL:
    case EFFECT_KIND.ACTOR_RELATIONSHIP:
    case EFFECT_KIND.CONCEAL_FROM_OBSERVERS:
    case EFFECT_KIND.REMOVE_FROM_PLAY:
    case EFFECT_KIND.DETECT_CONCEALED:
    case EFFECT_KIND.CANCEL_TRIGGERING_EVENT:
    case EFFECT_KIND.SUBTRACT_FROM_TRIGGERING_ROLL:
    case EFFECT_KIND.IMPOSE_ROLL_MODE_ON_TRIGGERING_ROLL:
    case EFFECT_KIND.SOURCE_IMMUNITY:
    case EFFECT_KIND.RELEASE_CHOSEN_ITEM:
    case EFFECT_KIND.END_EFFECTS:
    case EFFECT_KIND.DEGRADE_EQUIPMENT:
    case EFFECT_KIND.MANUAL_ADJUDICATION:
      return [outcome]
    case EFFECT_KIND.MANIFEST:
      return [compileManifestOutcome(outcome)]
    default:
      return assertNever(outcome)
  }
}

function groupKindFromResultKind(
  resultKind: 'SINGLE' | 'SEQUENCE'
): typeof PATH_GROUP_TYPE.SINGLE | typeof PATH_GROUP_TYPE.SEQUENTIAL {
  return resultKind === 'SEQUENCE' ? PATH_GROUP_TYPE.SEQUENTIAL : PATH_GROUP_TYPE.SINGLE
}

/**
 * The Effect a repeat offer re-runs: the carrier's own Effect narrowed to the named paths, or a
 * sibling Effect of the same subject whole (its invocation is what the repeat does).
 */
function repeatedEffect(
  effect: EffectAuthored<Trigger, OutcomeAuthored>,
  offer: AuthoredEffectOffer,
  siblings: readonly EffectAuthored<Trigger, OutcomeAuthored>[]
): EffectAuthored<Trigger, OutcomeAuthored> {
  if (offer.effectId !== undefined) {
    const sibling = siblings.find(({ id }) => id === offer.effectId)
    if (!sibling || sibling.id === effect.id)
      throw new Error(`Repeat offer names an Effect that is not a sibling of Effect ${effect.id}.`)
    return sibling
  }
  const pathIds = new Set(offer.pathIds)
  const paths = effect.paths.filter((path) => pathIds.has(path.id))
  if (paths.length !== pathIds.size)
    throw new Error(`Repeat offer names a path that Effect ${effect.id} does not have.`)
  return { ...effect, paths }
}

function compileLifecycle(
  effect: EffectAuthored<Trigger, OutcomeAuthored>,
  lifecycle: PathLifecycleAuthored,
  siblings: readonly EffectAuthored<Trigger, OutcomeAuthored>[]
): CompiledPathLifecycle {
  const { effectOffers, ...rest } = lifecycle
  if (!effectOffers) return rest
  return {
    ...rest,
    effectOffers: effectOffers.map((offer): CompiledEffectOffer => {
      if (offer.kind === 'MOVE_HELD_EFFECT') {
        const { when, range } = offer
        if (!when || !range)
          throw new Error(`Move offer of Effect ${effect.id} needs a trigger and a range.`)
        return {
          kind: 'MOVE_HELD_EFFECT',
          offeredTo: offer.offeredTo,
          when,
          activation: offer.activation,
          range
        }
      }
      const repeated = repeatedEffect(effect, offer, siblings)
      const { invocation, paths } = repeated
      if (
        invocation.kind === 'PASSIVE' ||
        invocation.reactionTrigger ||
        (offer.activation === 'FREE') !== (offer.usesPerTurn !== undefined) ||
        offer.activation === 'REACTION'
      )
        throw new Error(
          `Effect ${repeated.id} is not an action a repeat offer can charge to ${offer.activation}.`
        )
      return {
        kind: 'REPEAT_SOURCE_PATH',
        offeredTo: 'SOURCE',
        activation: offer.activation,
        effect: {
          ...repeated,
          invocation: { ...invocation, activation: { code: offer.activation, amount: 1 } },
          paths
        },
        ...(offer.target ? { target: offer.target } : {}),
        ...(offer.origin ? { origin: offer.origin } : {}),
        ...(offer.castTurnUse ? { castTurnUse: offer.castTurnUse } : {}),
        ...(offer.usesPerTurn === undefined ? {} : { usesPerTurn: offer.usesPerTurn })
      }
    })
  }
}

type ResultEntryMeta = {
  entryId?: string
  entryOrderBase?: number
  label?: string
  description?: string
  hitPointTier?: { atMost: number }
  failedByTier?: { failedBy: number }
  initiatorCheckInfluence?: string
  requiresOptionalRule?: { definitionId: string }
  rollTable?: {
    rollTableKind: PathRollTableKind
    die: string
    rollRange?: [number, number]
    rollValue?: number
  }
}

function compileResultBlock(
  effect: EffectAuthored<Trigger, OutcomeAuthored>,
  path: EffectPathAuthored<Trigger, OutcomeAuthored>,
  resultBlock: ResultBlockAuthored,
  siblings: readonly EffectAuthored<Trigger, OutcomeAuthored>[],
  meta: ResultEntryMeta,
  /** The compiled outcome groups of the blocks before this one in the same resolved result. */
  entryOffset: number
): CompiledEffect[] {
  const rollTableMeta = meta.rollTable
  const duration = resultBlock.duration ? compileDuration(resultBlock.duration) : undefined

  const compiled: CompiledEffect[] = []
  const outcomeGroups: Array<{
    sourceId: string
    outcomes: CompiledEffectOutcome[]
  }> =
    resultBlock.outcomes.length > 0
      ? resultBlock.outcomes.map((outcome) => ({
          sourceId: outcome.id,
          outcomes: compileOutcomePayload(outcome)
        }))
      : [
          {
            sourceId: resultBlock.id,
            outcomes: [{ id: resultBlock.id, effectKind: 'NO_OUTCOME' }]
          }
        ]

  for (const [index, outcomeGroup] of outcomeGroups.entries()) {
    for (const compiledOutcome of outcomeGroup.outcomes) {
      const base = {
        id: compiledOutcome.id,
        entryId: meta.entryId ?? outcomeGroup.sourceId,
        resultBlockId: resultBlock.id,
        pathGroupId: path.id,
        pathCode: path.pathCode,
        pathOrder: path.order,
        entryOrder: (meta.entryOrderBase ?? 1) + entryOffset + index,
        ...(meta.label !== undefined ? { label: meta.label } : {}),
        ...(meta.description !== undefined ? { description: meta.description } : {}),
        ...(resultBlock.maintenanceDefinitionId
          ? { maintenanceDefinitionId: resultBlock.maintenanceDefinitionId }
          : {}),
        outcome: compiledOutcome,
        ...(duration ? { duration } : {}),
        ...(resultBlock.lifecycle
          ? { lifecycle: compileLifecycle(effect, resultBlock.lifecycle, siblings) }
          : {}),
        ...(resultBlock.gate ? { gate: resultBlock.gate } : {}),
        ...(resultBlock.suppressedByDamageTypeIds
          ? { suppressedByDamageTypeIds: resultBlock.suppressedByDamageTypeIds }
          : {}),
        ...(meta.hitPointTier ? { hitPointTier: meta.hitPointTier } : {}),
        ...(meta.failedByTier ? { failedByTier: meta.failedByTier } : {}),
        ...(meta.requiresOptionalRule ? { requiresOptionalRule: meta.requiresOptionalRule } : {}),
        ...(path.restrictions ? { restrictions: path.restrictions } : {}),
        ...(path.usage ? { usage: path.usage } : {}),
        ...(path.rangeOverride ? { rangeOverride: path.rangeOverride } : {}),
        ...(path.targetingOverride ? { targetingOverride: path.targetingOverride } : {}),
        ...(path.chosenItem ? { chosenItem: path.chosenItem } : {})
      }

      if (rollTableMeta) {
        if (rollTableMeta.rollRange) {
          compiled.push({
            ...base,
            resolutionKind: PATH_RESOLUTION_KIND.ROLL_TABLE,
            groupKind: groupKindFromResultKind(resultBlock.resultKind),
            rollTableKind: PATH_ROLL_TABLE_KIND.RANGE,
            die: rollTableMeta.die,
            rollRange: rollTableMeta.rollRange
          })
        } else {
          compiled.push({
            ...base,
            resolutionKind: PATH_RESOLUTION_KIND.ROLL_TABLE,
            groupKind: groupKindFromResultKind(resultBlock.resultKind),
            rollTableKind: PATH_ROLL_TABLE_KIND.EXACT,
            die: rollTableMeta.die,
            rollValue: rollTableMeta.rollValue as number
          })
        }

        continue
      }

      compiled.push({
        ...base,
        resolutionKind: PATH_RESOLUTION_KIND.DIRECT,
        ...(path.selectionKind === 'CHOICE'
          ? {
              groupKind: PATH_GROUP_TYPE.CHOICE,
              optionGroupKind: groupKindFromResultKind(resultBlock.resultKind),
              ...(meta.initiatorCheckInfluence !== undefined
                ? { initiatorCheckInfluence: meta.initiatorCheckInfluence }
                : {})
            }
          : { groupKind: groupKindFromResultKind(resultBlock.resultKind) })
      })
    }
  }

  return compiled
}

/** What picks one resolved result of a path; a FIXED path has a single result that always applies. */
export type PathResultSelection<TOutcome extends OutcomeAuthored = OutcomeAuthored> =
  | { kind: 'FIXED' }
  | { kind: 'CHOICE'; option: PathChoiceOptionAuthored<TOutcome> }
  | { kind: 'HIT_POINT_TIERS'; tier: PathHitPointTierRowAuthored<TOutcome> }
  | { kind: 'FAILED_BY_TIERS'; tier: PathFailedByTierRowAuthored<TOutcome> }
  | {
      kind: 'ROLL_TABLE'
      row: PathRollTableRowAuthored<TOutcome>
      rollTableKind: PathRollTableKind
      dieConfig: string
    }

/**
 * A path as its resolved results (ADR 0043): each holds the result blocks that apply together, in
 * `order`, and what selects them. This is the only place that reads `results` by `selectionKind`;
 * a roll-table row that repeats the table resolves to no blocks.
 */
export function resolvePathResults<
  TTrigger extends Trigger = Trigger,
  TOutcome extends OutcomeAuthored = OutcomeAuthored
>(
  path: EffectPathAuthored<TTrigger, TOutcome>
): { selection: PathResultSelection<TOutcome>; resultBlocks: ResultBlockAuthored<TOutcome>[] }[] {
  const ordered = (blocks: ResultBlockAuthored<TOutcome>[]) =>
    [...blocks].sort((left, right) => left.order - right.order)
  switch (path.selectionKind) {
    case 'FIXED':
      return [{ selection: { kind: 'FIXED' }, resultBlocks: ordered(path.results) }]
    case 'CHOICE':
      return path.results.map((option) => ({
        selection: { kind: 'CHOICE', option },
        resultBlocks: ordered(option.resultBlocks)
      }))
    case 'HIT_POINT_TIERS':
      return path.results.map((tier) => ({
        selection: { kind: 'HIT_POINT_TIERS', tier },
        resultBlocks: ordered(tier.resultBlocks)
      }))
    case 'FAILED_BY_TIERS':
      return path.results.map((tier) => ({
        selection: { kind: 'FAILED_BY_TIERS', tier },
        resultBlocks: ordered(tier.resultBlocks)
      }))
    case 'ROLL_TABLE':
      return path.results.map((row) => ({
        selection: {
          kind: 'ROLL_TABLE',
          row,
          rollTableKind: path.rollTableKind,
          dieConfig: path.dieConfig
        },
        resultBlocks: row.resolutionKind === 'RESULT' ? ordered(row.resultBlocks) : []
      }))
    default:
      return assertNever(path)
  }
}

function compileRollTableRepeat(
  path: EffectPathAuthored<Trigger, OutcomeAuthored>,
  selection: Extract<PathResultSelection, { kind: 'ROLL_TABLE' }>,
  repeat: Extract<PathRollTableRowAuthored, { resolutionKind: 'REPEAT_TABLE' }>['repeat']
): CompiledRollTableRepeat {
  const { row } = selection
  const base = {
    id: row.id,
    entryId: row.id,
    pathGroupId: path.id,
    pathCode: path.pathCode,
    pathOrder: path.order,
    entryOrder: row.order * 1000,
    resolutionKind: PATH_RESOLUTION_KIND.ROLL_TABLE_REPEAT,
    groupKind: path.groupType,
    die: selection.dieConfig,
    repeatCount: repeat.count,
    rerollValues: [...repeat.rerollValues]
      .sort((left, right) => left.order - right.order)
      .map(({ value }) => value)
  }
  return selection.rollTableKind === PATH_ROLL_TABLE_KIND.RANGE
    ? {
        ...base,
        rollTableKind: PATH_ROLL_TABLE_KIND.RANGE,
        rollRange: row.rollRange as [number, number]
      }
    : {
        ...base,
        rollTableKind: PATH_ROLL_TABLE_KIND.EXACT,
        rollValue: row.rollValue as number
      }
}

/** What a selection adds to the compiled entries of its blocks. */
function selectionEntryMeta(selection: PathResultSelection): ResultEntryMeta {
  switch (selection.kind) {
    case 'FIXED':
      return {}
    case 'CHOICE': {
      const { option } = selection
      return {
        entryId: option.id,
        entryOrderBase: option.order * 1000,
        ...(option.label !== undefined ? { label: option.label } : {}),
        ...(option.description !== undefined ? { description: option.description } : {}),
        ...(option.initiatorCheckInfluence !== undefined
          ? { initiatorCheckInfluence: option.initiatorCheckInfluence }
          : {}),
        ...(option.requiresOptionalRule
          ? { requiresOptionalRule: option.requiresOptionalRule }
          : {})
      }
    }
    case 'HIT_POINT_TIERS':
      return {
        entryOrderBase: selection.tier.order * 1000,
        hitPointTier: { atMost: selection.tier.atMost }
      }
    case 'FAILED_BY_TIERS':
      return {
        entryOrderBase: selection.tier.order * 1000,
        failedByTier: { failedBy: selection.tier.failedBy }
      }
    case 'ROLL_TABLE': {
      const { row } = selection
      return {
        entryId: row.id,
        entryOrderBase: row.order * 1000,
        rollTable: {
          rollTableKind: selection.rollTableKind,
          die: selection.dieConfig,
          ...(row.rollRange ? { rollRange: row.rollRange } : { rollValue: row.rollValue as number })
        }
      }
    }
    default:
      return assertNever(selection)
  }
}

export function compileEffectResult<
  TTrigger extends Trigger = Trigger,
  TOutcome extends OutcomeAuthored = OutcomeAuthored
>(
  effect: EffectAuthored<TTrigger, TOutcome>,
  siblings: readonly EffectAuthored[] = []
): CompileResult<CompiledEffectGroup> {
  const rules: CompiledEffectEntry[] = []

  for (const path of effect.paths as EffectPathAuthored<Trigger, OutcomeAuthored>[]) {
    for (const { selection, resultBlocks } of resolvePathResults(path)) {
      if (selection.kind === 'ROLL_TABLE' && selection.row.resolutionKind === 'REPEAT_TABLE') {
        rules.push(compileRollTableRepeat(path, selection, selection.row.repeat))
        continue
      }
      const meta = selectionEntryMeta(selection)
      let entryOffset = 0
      for (const resultBlock of resultBlocks) {
        rules.push(...compileResultBlock(effect, path, resultBlock, siblings, meta, entryOffset))
        entryOffset += Math.max(resultBlock.outcomes.length, 1)
      }
    }
  }

  return compileSuccess({
    id: effect.id,
    order: effect.order,
    invocation: effect.invocation,
    entries: rules
  })
}
export function compileEffect<
  TTrigger extends Trigger = Trigger,
  TOutcome extends OutcomeAuthored = OutcomeAuthored
>(
  effect: EffectAuthored<TTrigger, TOutcome>,
  /** The other Effects of the subject, which a repeat offer's `effectId` names. */
  siblings: readonly EffectAuthored[] = []
): CompiledEffectGroup {
  return unwrapCompileResult(compileEffectResult(effect, siblings))
}

import type { MeasurementAuthored } from '@artificer-toolkit/shared/core'
import type { CharacterActionCandidate } from '@artificer-toolkit/schema/api/characterActionRules'
import type { EncounterActorDispositionDto } from '@artificer-toolkit/schema/api/encounterData'
import type { ActiveRuleEffectRecord } from '@artificer-toolkit/schema/projections/activeRuleEffectPersistence'
import type { ActiveEffectRepeatTrigger } from '@artificer-toolkit/schema/shared/activeRuleEffects'
import { withLinkedDependents } from '../activeEffectLinks.js'
import {
  countingModifierGrants,
  listActiveEffectGrants
} from '../character/activeEffectGrantTotals.js'
import {
  encounterActorRelationship,
  measuredDistance,
  type EncounterActionSceneContext
} from '../encounterActionTargetPolicy.js'
import { abilityScoreCapabilityRegistry } from '../platformPolicyModules.js'
import { sizeInRange } from '../systemSizes.js'
import { effectHooks } from './effectHooks.js'
import type {
  DamageInterceptionSubscription,
  EncounterDamageHit,
  EncounterEffectHook,
  EncounterEvent,
  EncounterEventSubscription,
  EncounterRaiseActionHook,
  EncounterReactionHook,
  IncomingGateSubscription,
  MaintenanceLinkHook,
  RelationshipHoldSubscription,
  ZoneEventSubscription
} from './encounterEventTable.js'
import { REACTION_TRIGGERS } from './reactionTriggers.js'

type HookedEffect = Pick<ActiveRuleEffectRecord, 'id' | 'definition' | 'lifecycle'>

/** Rounding slack on a measured distance, so a creature exactly at a reach is still within it. */
export const REACH_EPSILON_FEET = 1e-6

/** The actor an event comes from and the actor whose turn it is; null when there is none. */
export type EffectEventScope = { actorId: string | null; turnActorId: string | null }

/**
 * Whose events an effect meets, and on whose turn, for its grants about attackers and its attack
 * consume: only its Encounter source's when `fromSourceOnly`, and only during its tick anchor's turn
 * while one tick remains when `activeOnlyOnFinalAnchorTurn`; a null field admits anyone. Null while
 * the effect meets no event: dormant before that final turn, or source-only with no source here.
 */
export function effectEventScope(
  effect: HookedEffect,
  holderActorId: string
): EffectEventScope | null {
  const { recurrence, origin } = effect.definition
  const sourceActorId = origin.kind === 'ENCOUNTER' ? origin.sourceActorId : null
  if (recurrence.fromSourceOnly && sourceActorId === null) return null
  const actorId = recurrence.fromSourceOnly ? sourceActorId : null
  if (!recurrence.activeOnlyOnFinalAnchorTurn) return { actorId, turnActorId: null }
  if (recurrence.expiration.kind !== 'TICKS' || effect.lifecycle.remainingTicks !== 1) return null
  return {
    actorId,
    turnActorId:
      recurrence.anchor === 'SOURCE' && sourceActorId !== null ? sourceActorId : holderActorId
  }
}

/** Whether an event falls within an effect's scope (see `effectEventScope`). */
export function isInEffectEventScope(scope: EffectEventScope, event: EffectEventScope): boolean {
  return (
    (scope.actorId === null || scope.actorId === event.actorId) &&
    (scope.turnActorId === null || scope.turnActorId === event.turnActorId)
  )
}

/**
 * Whether damage of these types meets a damage subscription, for an end and a repeat save alike: a
 * typed one is met when any type the source dealt is among its types (D220).
 */
function damageTriggerMet(
  trigger: { by: 'ANYONE' | 'SOURCE_SIDE'; damageTypeIds: readonly string[] | null },
  input: { onSourceSide: boolean; damageTypeIds: readonly string[] }
) {
  return (
    (trigger.by === 'ANYONE' || input.onSourceSide) &&
    (trigger.damageTypeIds === null ||
      input.damageTypeIds.some((damageTypeId) => trigger.damageTypeIds!.includes(damageTypeId)))
  )
}

/**
 * Whether the damage came from the effect source's side: the source itself or an ally of it. Nobody
 * (a null damager or source) is on no side, so only `ANYONE` subscriptions meet such damage.
 */
function damagerOnSourceSide(input: {
  damagerActorId: string | null
  sourceActorId: string | null
  dispositions: ReadonlyMap<string, EncounterActorDispositionDto>
}) {
  const { damagerActorId, sourceActorId } = input
  return (
    sourceActorId !== null &&
    damagerActorId !== null &&
    (damagerActorId === sourceActorId ||
      encounterActorRelationship(
        input.dispositions.get(damagerActorId) ?? 'NEUTRAL',
        input.dispositions.get(sourceActorId) ?? 'NEUTRAL'
      ) === 'ALLIED')
  )
}

export function sourceActorIdOf({ definition }: HookedEffect) {
  return definition.origin.kind === 'ENCOUNTER' ? definition.origin.sourceActorId : null
}

/**
 * Whether a test spends the effect (D156). A test that adds no dice (`ability: null`, a contest's)
 * never spends a die held for one that does. A test with an ability spends the effect when it has no
 * grants to the subscription's value domain (the test alone ends it) or one of them applies to that
 * ability; a die held for after the roll is spent through the roll's window instead, so the test
 * alone never spends an effect that holds only those. Of the copies of one effect `held` carries, the
 * test spends the one whose grant counted (`countingModifierGrants`): the die that was rolled.
 */
function testSpends(
  effect: HookedEffect,
  held: readonly HookedEffect[],
  valueDomainCode: string,
  ability: Extract<EncounterEvent, { kind: 'TEST' }>['ability']
) {
  const grants = listActiveEffectGrants([effect])
    .flatMap(({ modifiers }) => modifiers)
    .filter((modifier) => modifier.valueDomainCode === valueDomainCode)
  if (ability === null) return !grants.some(({ modifierKind }) => modifierKind === 'ADD_BONUS_DIE')
  const withRoll = grants.filter(
    ({ payload }) => !(payload && 'timing' in payload && payload.timing === 'AFTER_ROLL')
  )
  if (grants.length > 0 && withRoll.length === 0) return false
  const abilityCode =
    'definitionId' in ability
      ? abilityScoreCapabilityRegistry
          .require(effect.definition.frozenGraph.source.gameSystemId)
          .abilityCode(ability.definitionId)
      : ability.code
  const applies = (modifier: (typeof grants)[number]) =>
    withRoll.includes(modifier) &&
    (modifier.domain.ability === undefined || modifier.domain.ability === abilityCode)
  return (
    withRoll.length === 0 ||
    countingModifierGrants(held, (modifier) => modifier.valueDomainCode === valueDomainCode).some(
      (grant) => grant.effect === effect && grant.modifiers.some(applies)
    )
  )
}

/** The item a grant is bound to (Shillelagh's club); null for an unbound grant. */
function boundItemInstanceId({ definition }: HookedEffect) {
  for (const contribution of definition.stateContributions)
    if (contribution.kind === 'MODIFIER_GRANT' && contribution.boundItem)
      return contribution.boundItem.itemInstanceId
  return null
}

type DamagedAfterEvent = Extract<EncounterEvent, { kind: 'DAMAGED'; phase: 'AFTER' }>

/** The indexes of a `DAMAGED` event's hits that a damage subscription meets. */
function damagedHitsMet(
  effect: HookedEffect | null,
  subscription: Extract<EncounterEventSubscription, { event: 'DAMAGED' }>,
  event: Pick<DamagedAfterEvent, 'hits' | 'dispositions'>
): number[] {
  const sourceActorId = effect ? sourceActorIdOf(effect) : null
  return event.hits.flatMap((hit, index) =>
    damageTriggerMet(subscription, {
      onSourceSide: damagerOnSourceSide({
        damagerActorId: hit.damagerActorId,
        sourceActorId,
        dispositions: event.dispositions
      }),
      damageTypeIds: hit.damageTypeIds
    })
      ? [index]
      : []
  )
}

/**
 * The first repeat trigger of an effect that one damage hit meets. It reads a hit of an event already
 * raised (`discoverEncounterEventHooks` reports it per hit), so a settling save re-derives the trigger
 * it was owed under without raising the event again.
 */
export function damagedHitRepeatTrigger(
  effect: HookedEffect,
  hit: EncounterDamageHit,
  dispositions: ReadonlyMap<string, EncounterActorDispositionDto>
): ActiveEffectRepeatTrigger | undefined {
  for (const hook of effectHooks(effect))
    if (
      hook.hook === 'REPEAT_SAVE' &&
      damagedHitsMet(effect, hook.subscription, { hits: [hit], dispositions }).length > 0
    )
      return hook.trigger
  return undefined
}

/**
 * Whether damage, whoever deals it, can end the effect (D220) or owe its holder a repeat save (D167):
 * a held effect that answers damage makes a damaging contact settle before the move goes on.
 */
export function answersDamage(effect: HookedEffect): boolean {
  return effectHooks(effect).some(
    (hook) =>
      (hook.hook === 'END' || hook.hook === 'COUNT_DOWN' || hook.hook === 'REPEAT_SAVE') &&
      hook.subscription.event === 'DAMAGED'
  )
}

/**
 * `effect` is null for a maintenance link, which has no effect record: effect-bound filters are unmet.
 * `held` are the effects its holder carries, `effect` among them.
 */
function subscriptionMet(
  effect: HookedEffect | null,
  subscription: EncounterEventSubscription,
  event: EncounterEvent,
  held: readonly HookedEffect[] = []
): boolean {
  switch (subscription.event) {
    case 'ACTION':
      return (
        event.kind === 'ACTION' &&
        (subscription.fact === null || event[subscription.fact]) &&
        (!subscription.againstEnemyOnly || event.againstEnemy)
      )
    case 'ATTACKED': {
      if (event.kind !== 'ATTACKED' || !effect) return false
      const scope = effectEventScope(effect, event.holderActorId)
      return (
        scope !== null &&
        isInEffectEventScope(scope, {
          actorId: event.attackerActorId,
          turnActorId: event.turnActorId
        })
      )
    }
    case 'TEST':
      return (
        effect !== null &&
        event.kind === 'TEST' &&
        event.test === subscription.test &&
        testSpends(effect, held, subscription.valueDomainCode, event.ability)
      )
    case 'DAMAGED':
      return (
        event.kind === 'DAMAGED' &&
        event.phase === 'AFTER' &&
        damagedHitsMet(effect, subscription, event).length > 0
      )
    case 'INCAPACITATED': {
      if (event.kind !== 'INCAPACITATED' || event.of !== subscription.of) return false
      if (event.of === 'HOLDER') return true
      const sourceActorId = effect ? sourceActorIdOf(effect) : null
      return sourceActorId !== null && event.sourceActorIds.has(sourceActorId)
    }
    case 'CONDITION_HELD':
      return (
        event.kind === 'CONDITION_HELD' &&
        subscription.conditionIds.some((conditionId) => event.conditionIds.includes(conditionId))
      )
    case 'ITEM_RELEASED': {
      if (event.kind !== 'ITEM_RELEASED' || !effect) return false
      const boundItemId = boundItemInstanceId(effect)
      return boundItemId !== null && !event.itemInstanceIdsOnActor.includes(boundItemId)
    }
    case 'ACTION_USED_ON_HOLDER':
      return (
        event.kind === 'ACTION_USED_ON_HOLDER' &&
        subscription.actionDefinitionIds.includes(event.basicActionDefinitionId)
      )
    case 'REST':
      return event.kind === 'REST' && event.restKind === subscription.restKind
    case 'SEPARATED':
      return (
        event.kind === 'SEPARATED' &&
        effect !== null &&
        sourceActorIdOf(effect) === event.sourceActorId &&
        event.feet > subscription.beyondFeet + REACH_EPSILON_FEET
      )
    case 'SOURCE_DEPARTED':
      return (
        event.kind === 'SOURCE_DEPARTED' &&
        effect !== null &&
        effect.definition.origin.kind === 'ENCOUNTER' &&
        effect.definition.origin.sourceAggregateId === event.encounterId &&
        effect.definition.origin.sourceActorId === event.sourceActorId
      )
    case 'CAMPAIGN_CLOCK': {
      const expiry = effect?.lifecycle.expiresAtCampaignMinute
      return event.kind === 'CAMPAIGN_CLOCK' && typeof expiry === 'number' && expiry <= event.minute
    }
    case 'CONCENTRATION_STARTED':
      return (
        event.kind === 'CONCENTRATION_STARTED' &&
        effect?.lifecycle.concentrationCasterCharacterId === event.casterCharacterId
      )
    case 'AREA_LEFT':
      return (
        event.kind === 'AREA_LEFT' &&
        effect !== null &&
        effect.definition.stateContributions.some(
          (contribution) =>
            contribution.kind === 'CONDITION_OWNERSHIP' &&
            contribution.heldBySpatialEffectId === event.zoneEffectId
        )
      )
    case 'TURN_BOUNDARY':
      return event.kind === 'TURN_BOUNDARY' && event.stage === subscription.stage
    case 'SAVE_FAILED':
      return (
        event.kind === 'SAVE_FAILED' &&
        event.definition.id === subscription.definition.id &&
        event.definition.version === subscription.definition.version &&
        event.definition.checksum === subscription.definition.checksum
      )
    default:
      return event.kind === subscription.event
  }
}

/** An action its holder may react with; its authored reaction trigger is its subscription. */
type ReactionCandidate = Pick<CharacterActionCandidate, 'mechanicFacts'>

/**
 * The damage types a reaction to a hit answers: of those the hit deals, the ones its trigger names.
 * None for a trigger that names no damage type (a reaction to the attack itself).
 */
export function reactionTriggerDamageTypeIds(
  trigger: ReactionCandidate['mechanicFacts']['invocation']['reactionTrigger'],
  dealt: ReadonlySet<string>
): string[] {
  return trigger?.kind === 'DAMAGE_TAKEN'
    ? trigger.damageTypeIds.filter((damageTypeId) => dealt.has(damageTypeId))
    : []
}

/**
 * The hook an event meets in a held reaction: an authored reaction whose trigger the event meets with
 * the qualifiers it adds (a melee or ranged attack, a weapon attack, an attacker the holder sees, a damage type the hit deals, a
 * cast of a listed spell). The trigger registry names the event that announces each trigger's moment
 * and the outcome a reaction must carry to resume it (a cast reaction answers a cast only by
 * cancelling it; a reaction to an attack aimed at another creature only by setting its roll's mode).
 * Only a movement trigger meets no event here: the movement path discovers a movement reaction from
 * the reach it is moved through.
 */
function reactionHookMet(
  { mechanicFacts: { invocation, outcomes } }: ReactionCandidate,
  event: EncounterEvent
): EncounterReactionHook | null {
  const trigger = invocation.reactionTrigger
  if (invocation.activation?.code !== 'REACTION' || !trigger) return null
  const { moment, resume } = REACTION_TRIGGERS[trigger.kind]
  if (
    event.kind !== moment ||
    ('outcome' in resume &&
      !outcomes.some(
        (outcome) => outcome.kind === 'EFFECT' && outcome.effectKind === resume.outcome
      ))
  )
    return null
  switch (trigger.kind) {
    case 'ATTACKED_SELF':
      return event.kind === 'HIT_BY_ATTACK' &&
        attackRangeMet(trigger.attackRange, event.melee) &&
        (!trigger.weaponOnly || event.weapon) &&
        (!trigger.requiresSight || event.attackerSeen)
        ? { event: event.kind, trigger: trigger.kind, triggerDamageTypeIds: [] }
        : null
    case 'DAMAGE_TAKEN': {
      if (event.kind !== 'HIT_BY_ATTACK') return null
      const triggerDamageTypeIds = reactionTriggerDamageTypeIds(trigger, event.damageTypeIds)
      return triggerDamageTypeIds.length > 0
        ? { event: event.kind, trigger: trigger.kind, triggerDamageTypeIds }
        : null
    }
    case 'SPELL_CAST':
      return event.kind === 'SPELL_CAST_BY_OTHER'
        ? { event: event.kind, trigger: trigger.kind }
        : null
    case 'ATTACK_ROLL_BY_OTHER':
      return event.kind === 'ATTACK_ROLLED_BY_OTHER'
        ? { event: event.kind, trigger: trigger.kind }
        : null
    case 'TARGETED_SELF':
      return event.kind === 'TARGETED_BY_CAST' &&
        (!trigger.sourceEffectIds?.length || trigger.sourceEffectIds.includes(event.castOwnerId))
        ? { event: event.kind, trigger: trigger.kind }
        : null
    case 'ATTACK_ON_OTHER':
      return event.kind === 'ATTACK_AIMED_AT_OTHER' &&
        attackerMet(trigger, event) &&
        (trigger.holderEquippedCategory === undefined ||
          event.holderEquippedCategories.includes(trigger.holderEquippedCategory)) &&
        standWithin(event.targetScene, trigger.targetWithin)
        ? { event: event.kind, trigger: trigger.kind }
        : null
    case 'ATTACK_RESOLVED_ON_SELF':
      return event.kind === 'ATTACK_RESOLVED_ON_HOLDER' &&
        (trigger.outcome === 'ANY' || (trigger.outcome === 'HIT') === event.hit) &&
        attackRangeMet(trigger.attackRange, event.melee) &&
        attackerMet(trigger, event) &&
        (trigger.attackerWithin === undefined ||
          standWithin(event.attackerScene, trigger.attackerWithin))
        ? { event: event.kind, trigger: trigger.kind }
        : null
    case 'DAMAGED_BY_CREATURE':
      return event.kind === 'HOLDER_DAMAGED_BY_CREATURE' &&
        (!trigger.requiresSight || event.damagerSeen) &&
        (trigger.damagerWithin === undefined ||
          standWithin(event.damagerScene, trigger.damagerWithin))
        ? { event: event.kind, trigger: trigger.kind }
        : null
    case 'MOVEMENT':
      // The registry names no event for a movement, so no event reaches here.
      return null
  }
}

/** Whether the attacker an attack event names meets a trigger's sight and size qualifiers. */
function attackerMet(
  trigger: {
    requiresSight?: boolean | undefined
    attackerSize?: { minimumSizeCode?: string; maximumSizeCode?: string } | undefined
  },
  event: { gameSystemId: string; attackerSeen: boolean; attackerSizeCode: string | null }
) {
  return (
    (!trigger.requiresSight || event.attackerSeen) &&
    (trigger.attackerSize === undefined ||
      sizeInRange(event.gameSystemId, event.attackerSizeCode, trigger.attackerSize))
  )
}

/** Whether an attack, melee or not, meets a trigger's optional melee-or-ranged qualifier. */
function attackRangeMet(attackRange: 'MELEE' | 'RANGED' | undefined, melee: boolean) {
  return attackRange === undefined || (attackRange === 'MELEE') === melee
}

/** Whether the two tokens of a Scene stand within `reach` of each other; never off a Scene. */
function standWithin(scene: EncounterActionSceneContext | null, reach: MeasurementAuthored) {
  if (!scene) return false
  const distance = measuredDistance(scene, reach)
  return distance.measured <= distance.maximum
}

/**
 * A grant's subscription to an event raised on its holder (see `targetEndedEffects`): damage of a
 * listed type, or an attack roll against it, only a melee one when `meleeOnly`.
 */
export type EncounterGrantSubscription =
  | { event: 'DAMAGED'; damageTypeIds: readonly string[] }
  | { event: 'ATTACKED'; meleeOnly: boolean }

/** Whether the event sets off a grant's subscription. */
function grantSubscriptionMet(subscription: EncounterGrantSubscription, event: EncounterEvent) {
  switch (subscription.event) {
    case 'DAMAGED':
      return (
        event.kind === 'DAMAGED' &&
        event.phase === 'AFTER' &&
        event.hits.some(({ damageTypeIds }) =>
          damageTypeIds.some((damageTypeId) => subscription.damageTypeIds.includes(damageTypeId))
        )
      )
    case 'ATTACKED':
      return event.kind === 'ATTACKED' && (!subscription.meleeOnly || event.melee)
  }
}

/**
 * Whether a damage interception intercepts the event: a kill it negates, or a blow about to drop its
 * holder to 0 that its exclusions and damage cap admit.
 */
function damageInterceptionMet(
  { negatesKill, excludes, maxDamageTaken }: DamageInterceptionSubscription,
  event: EncounterEvent
) {
  if (event.kind === 'KILLED') return negatesKill
  return (
    event.kind === 'DAMAGED' &&
    event.phase === 'BEFORE' &&
    event.hitPoints.before > 0 &&
    event.hitPoints.after === 0 &&
    (maxDamageTaken === undefined || event.damageTaken <= maxDamageTaken) &&
    !(excludes?.critical && event.critical) &&
    !(event.damageTypeId !== null && excludes?.damageTypeIds.includes(event.damageTypeId))
  )
}

/** Whether an incoming gate intercepts the event: a harmful action by an attacker of a type it lists. */
function incomingGateMet({ payload }: IncomingGateSubscription, event: EncounterEvent) {
  const listed = payload.attackerCreatureTypeIds
  return (
    event.kind === 'HARMFUL_ACTION_AIMED' &&
    (listed === undefined ||
      (event.attackerCreatureTypeId !== null && listed.includes(event.attackerCreatureTypeId)))
  )
}

/** Whether a relationship hold breaks on the event: its source can't act, or stands beyond its sealed reach. */
function relationshipHoldBroken(hold: RelationshipHoldSubscription, event: EncounterEvent) {
  switch (event.kind) {
    case 'SEPARATED':
      return (
        event.sourceActorId === hold.sourceActorId &&
        event.feet > hold.sealedReachFeet + REACH_EPSILON_FEET
      )
    case 'INCAPACITATED':
      return event.of === 'SOURCE' && event.sourceActorIds.has(hold.sourceActorId)
    default:
      return false
  }
}

/** Whether a zone acts on the event: a movement, a turn boundary or a melee hit on its source it subscribes to. */
function zoneHookMet(zone: ZoneEventSubscription, event: EncounterEvent) {
  switch (event.kind) {
    case 'ZONE_MOVEMENT':
      return zone.triggerModes.includes(event.movement)
    case 'ZONE_TURN':
      return zone.turnTriggers?.includes(event.boundary) ?? false
    case 'ZONE_SOURCE_MELEE_HIT':
      return zone.retaliatesMeleeHits === true
    default:
      return false
  }
}

/**
 * The one discovery entry point for event hooks (ADR 0039 decision 4): what these events, raised on
 * the holder of `effects` and `reactions`, set off. `ended` are the effects one of whose `END`
 * subscriptions an event meets, in held order, each once however many events it meets (a spell attack
 * is an attack roll and a cast), and those whose last tick a turn boundary counts off. `countedDown`
 * are the other effects a turn boundary counts a tick off, with the ticks they keep.
 * `relationshipHolds` are the holds an event breaks. `repeatSaves` are the effects a `DAMAGED` event makes repeat their
 * save, with the hits of the event that owe it one (each with the first repeat trigger it met).
 * `maintenanceSaveHits` are the hits the System's maintenance hook owes a save for. `grants` are the grants whose subscription an event meets.
 * `reactions` are the held reactions an event offers, in held order, each once
 * with the first hook met; whether one is affordable is decided when it is prepared.
 * `damageInterceptions` and `incomingGates` are the held intercepts an event meets before it resolves,
 * in the order given (their spend order); the caller spends the first. `zones` are the zones a
 * creature's contact event (a `ZONE_*` event) sets off, in the order given. `raisedActions` are the
 * holder's actions an event raises as its own, in the order given.
 */
export function discoverEncounterEventHooks<
  Event extends EncounterEvent,
  Effect extends HookedEffect = HookedEffect,
  Grant extends { subscription: EncounterGrantSubscription } = never,
  Reaction extends ReactionCandidate = never,
  Interception extends DamageInterceptionSubscription = never,
  Gate extends IncomingGateSubscription = never,
  Zone extends ZoneEventSubscription = never,
  Raised extends { hook: EncounterRaiseActionHook } = never,
  Hold extends RelationshipHoldSubscription = never
>(input: {
  raisedActions?: readonly Raised[]
  effects?: readonly Effect[]
  relationshipHolds?: readonly Hold[]
  zones?: readonly Zone[]
  reactions?: readonly Reaction[]
  damageInterceptions?: readonly Interception[]
  incomingGates?: readonly Gate[]
  maintenanceHooks?: readonly MaintenanceLinkHook[]
  events: readonly Event[]
  grantSubscriptions?: readonly Grant[]
}) {
  const endedByEvent: Effect[] = []
  const counted: { effect: Effect; remainingTicks: number }[] = []
  const repeatSaves: {
    effect: Effect
    /** The hits of the `DAMAGED` event that owe this effect a save, each with the first trigger it met. */
    hits: { index: number; trigger: ActiveEffectRepeatTrigger }[]
  }[] = []
  for (const effect of input.effects ?? []) {
    const hooks = effectHooks(effect)
    const met = (hook: EncounterEffectHook) =>
      input.events.some((event) => subscriptionMet(effect, hook.subscription, event, input.effects))
    // The ticks a met count takes one off; an effect that stores no count counts no tick.
    const remaining = hooks.some((hook) => hook.hook === 'COUNT_DOWN' && met(hook))
      ? effect.lifecycle.remainingTicks
      : null
    if (
      (remaining !== null && remaining <= 1) ||
      hooks.some((hook) => hook.hook === 'END' && met(hook))
    )
      endedByEvent.push(effect)
    else if (remaining !== null) counted.push({ effect, remainingTicks: remaining - 1 })
    const repeatHits = input.events.flatMap((event) =>
      event.kind === 'DAMAGED' && event.phase === 'AFTER'
        ? event.hits.flatMap((hit, index) => {
            const trigger = damagedHitRepeatTrigger(effect, hit, event.dispositions)
            return trigger ? [{ index, trigger }] : []
          })
        : []
    )
    if (repeatHits.length > 0) repeatSaves.push({ effect, hits: repeatHits })
  }
  // An effect linked to an ended one ends with it (D172).
  const ended = withLinkedDependents(endedByEvent, input.effects ?? [])
  const countedDown = counted.filter(({ effect }) => !ended.includes(effect))
  const relationshipHolds = (input.relationshipHolds ?? []).filter((hold) =>
    input.events.some((event) => relationshipHoldBroken(hold, event))
  )
  const grants = (input.grantSubscriptions ?? []).filter((grant) =>
    input.events.some((event) => grantSubscriptionMet(grant.subscription, event))
  )
  const reactions = (input.reactions ?? []).flatMap((reaction) => {
    for (const event of input.events) {
      const hook = reactionHookMet(reaction, event)
      // The hook's event is one of `events`, so it is the variant of one of their kinds.
      if (hook)
        return [{ ...(hook as Extract<EncounterReactionHook, { event: Event['kind'] }>), reaction }]
    }
    return []
  })
  const damageInterceptions = (input.damageInterceptions ?? []).filter((interception) =>
    input.events.some((event) => damageInterceptionMet(interception, event))
  )
  const incomingGates = (input.incomingGates ?? []).filter((gate) =>
    input.events.some((event) => incomingGateMet(gate, event))
  )
  const zones = (input.zones ?? []).filter((zone) =>
    input.events.some((event) => zoneHookMet(zone, event))
  )
  // A maintenance link has no effect record, so its hooks meet an event with no effect scope.
  const maintenance = input.maintenanceHooks ?? []
  const maintenanceMet = (hook: MaintenanceLinkHook) =>
    input.events.some((event) => subscriptionMet(null, hook.subscription, event))
  const maintenanceBreak = maintenance.find((hook) => hook.hook === 'BREAK' && maintenanceMet(hook))
  // The hits of a `DAMAGED` event the System owes a maintenance save for, in hit order.
  const maintenanceSaveHits = [
    ...new Set(
      input.events.flatMap((event) =>
        event.kind === 'DAMAGED' && event.phase === 'AFTER'
          ? maintenance.flatMap((hook) =>
              hook.hook === 'SAVE' ? damagedHitsMet(null, hook.subscription, event) : []
            )
          : []
      )
    )
  ].sort((left, right) => left - right)
  // A raised action is its holder's own, so its hook meets an event with no effect scope.
  const raisedActions = (input.raisedActions ?? []).filter((raised) =>
    input.events.some((event) => subscriptionMet(null, raised.hook.subscription, event))
  )
  return {
    raisedActions,
    ended,
    countedDown,
    relationshipHolds,
    repeatSaves,
    grants,
    reactions,
    damageInterceptions,
    incomingGates,
    zones,
    maintenanceBreakReason: maintenanceBreak?.hook === 'BREAK' ? maintenanceBreak.reason : null,
    maintenanceSaveHits
  }
}

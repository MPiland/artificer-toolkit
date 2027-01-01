import { v5 as uuidv5 } from 'uuid'

import {
  prepareEncounterActionEffectPlans,
  prepareRecurringActiveEffect
} from './encounterActionEffectPlans.js'
import type { CharacterRuleActionActiveEffectPlan } from './characterRuleActionSystemAdapter.js'
import { prepareEncounterActionMechanics } from './encounterActionMechanicsPreparation.js'
import { advanceNativeActionGraphs } from './encounterActionAdvance.js'
import { encounterAttackActionAttacks } from './encounterAttackAction.js'
import type { EncounterAttackActionTransitionDto } from '@artificer-toolkit/schema/projections/encounterAttackAction'
import { MAX_ACTION_LASTING_EFFECTS } from '@artificer-toolkit/schema/shared/activeRuleEffectLifecycle'
import { encounterActionSourceLabel } from './encounterActionSources.js'
import { readEncounterActorConditionState } from './encounterCharacterMechanicsBatch.js'
import type { EncounterGrantTrigger } from './encounterEndedEffectRelease.js'
import {
  discoverEncounterFeatureActions,
  type EncounterPassiveWeaponHit
} from './encounterFeatureActionCapabilityDiscoveryRegistry.js'
import { encounterActionReachFeet } from './encounterActionTargetPolicy.js'
import {
  preparedSpellcasting,
  preparedSpellCastLevel,
  preparedSpellDamageExpressions
} from './encounterPreparedSpellCast.js'
import { readEncounterChosenItem } from './encounterChosenItem.js'
import {
  planEncounterEquipmentDegradation,
  type EncounterEquipmentDegradation
} from './encounterEquipmentDegradation.js'
import { createdHitPointMaximumRaise } from './character/activeEffectGrantTotals.js'
import { planSpatialHeldCondition } from './encounterSpatialHeldCondition.js'
import {
  characterClassLevels,
  creatureSnapshotSize,
  encounterActorEffectiveSize,
  type CharacterMovementFacts,
  type MovementTarget
} from './encounterMovementTargets.js'
import type { EncounterRunActorState } from '@artificer-toolkit/schema/projections/encounterRunState'
import type { CharacterSheetState } from '@artificer-toolkit/schema/projections/characterSheetState'
import type { ActiveRuleEffectRecord } from '@artificer-toolkit/schema/projections/activeRuleEffectPersistence'
import type { CompiledActionZonePlacement } from '@artificer-toolkit/schema/projections/characterMechanics'
import { checksumCanonicalJson } from '@artificer-toolkit/shared/canonicalJson'
import {
  resultTierList,
  resultTiersOf,
  saveFailureMargin,
  selectResultTierPlans
} from './resultTiers.js'

type CharacterActionMovementFacts = CharacterMovementFacts & {
  sheetState: Pick<CharacterSheetState, 'resourceUsage' | 'itemUsage'>
}
type PreparedMechanics<TCharacterFacts extends CharacterActionMovementFacts> = Awaited<
  ReturnType<typeof prepareEncounterActionMechanics<TCharacterFacts>>
>
type CompleteExecution = Extract<
  Awaited<ReturnType<typeof advanceNativeActionGraphs>>,
  { kind: 'COMPLETE' }
>

/** The facts an effect plan reads from the creature that will hold the effect. */
export function effectTarget(target: MovementTarget<CharacterMovementFacts>) {
  return {
    actorId: target.actor.id,
    conditionIds: target.characterFacts
      ? (target.characterFacts.character.state.conditions ?? []).map(
          (condition) => condition.conditionTypeId
        )
      : target.state.conditions,
    effectiveSize: encounterActorEffectiveSize(target),
    lifetimeScope: target.actor.kind === 'CHARACTER' ? ('OWNER' as const) : ('ENCOUNTER' as const),
    activeEffects: target.activeEffects
  }
}

/**
 * The effect a cast leaves on the acting creature from a plan of its own rather than from an
 * outcome, so no execution binds it: the timed grant a placed zone gives its placer (D153) and the
 * carrier effect that holds a summon for its duration.
 */
export function prepareNativeSourceEffect<
  TCharacterFacts extends CharacterActionMovementFacts
>(input: {
  prepared: PreparedMechanics<TCharacterFacts>
  plan: CharacterRuleActionActiveEffectPlan
  published: CompleteExecution['published']
  occurrenceId: string
  commandId: string
  activeEffectsByActorId: ReadonlyMap<string, readonly ActiveRuleEffectRecord[]>
}) {
  const { prepared } = input
  const source = prepared.movementTargets.get(prepared.actor.id)
  if (!source || checksumCanonicalJson(source.actor) !== checksumCanonicalJson(prepared.actor))
    throw new Error('Encounter zone placer is stale.')
  const effect = prepareRecurringActiveEffect({
    encounterId: prepared.state.id,
    occurrenceId: input.occurrenceId,
    commandId: input.commandId,
    sourceActorId: prepared.actor.id,
    sourceLabel: encounterActionSourceLabel(prepared.source),
    sourceHidden: !prepared.actor.public,
    currentActorId: prepared.state.currentActorId,
    target: effectTarget(source),
    activeEffectsByActorId: input.activeEffectsByActorId,
    activeEffectPlan: input.plan,
    castModifierParameters: prepared.castModifier?.parameters,
    spellCastLevel: preparedSpellCastLevel(prepared) ?? undefined,
    ...preparedSpellcasting(prepared),
    damageExpressions: preparedSpellDamageExpressions(prepared),
    turnSequence: prepared.state.turnSequence,
    published: input.published,
    d20: null
  })
  if (!effect) throw new Error('The cast’s source effect yields no effect.')
  return effect
}

const INCOMING_DAMAGE_GRANT_NAMESPACE = '8c1d4e0a-6b7f-4d2e-9a35-f0e2b7c41d68'

/** The passive damage-trigger features of a holder's Creature; a Character holder has none. */
export function passiveDamageGrantsOf(holder: EncounterRunActorState) {
  return holder.kind === 'CREATURE'
    ? discoverEncounterFeatureActions({
        actor: holder,
        conditionDefinitionIds: [],
        abilityDefinitions: [],
        spells: new Map()
      }).passiveDamageGrants
    : []
}

/**
 * The grants a creature gives itself when it takes damage, from its Creature's passive
 * damage-trigger features: each made now as the effect it would hold, for `targetEndedEffects` to
 * select by the damage dealt. A Character holder has no such features. It reads only the holder's
 * stored actor and held effects, so planning and persisting prepare the same triggers.
 */
export function prepareNativeIncomingDamageGrantTriggers(input: {
  encounter: { id: string; currentActorId: string | null }
  holder: EncounterRunActorState
  /** The effects the holder carries before the damage. */
  held: readonly ActiveRuleEffectRecord[]
  occurrenceId: string
  commandId: string
  /** Tells apart the settlements of one occurrence that damage the same creature (Legendary Actions). */
  ordinal?: number | string
  activeEffectsByActorId: ReadonlyMap<string, readonly ActiveRuleEffectRecord[]>
}): EncounterGrantTrigger[] {
  const { holder } = input
  if (holder.kind !== 'CREATURE') return []
  return passiveDamageGrantsOf(holder).map(({ capability, damageTypeIds, plan }) => {
    const effect = prepareRecurringActiveEffect({
      encounterId: input.encounter.id,
      occurrenceId: input.occurrenceId,
      commandId: input.commandId,
      sourceActorId: holder.id,
      sourceLabel: capability.label,
      sourceHidden: !holder.public,
      currentActorId: input.encounter.currentActorId,
      target: {
        actorId: holder.id,
        conditionIds: readEncounterActorConditionState(holder.conditions ?? []).ids,
        effectiveSize: creatureSnapshotSize(holder),
        lifetimeScope: 'ENCOUNTER',
        activeEffects: input.held
      },
      activeEffectsByActorId: input.activeEffectsByActorId,
      activeEffectPlan: plan,
      published: plan.frozenGraph,
      d20: null
    })
    if (!effect) throw new Error('A passive damage trigger yields no effect.')
    return {
      id: uuidv5(
        `${input.occurrenceId}:${input.ordinal ?? ''}:${holder.id}:${capability.effectId}`,
        INCOMING_DAMAGE_GRANT_NAMESPACE
      ),
      authoredEffectId: capability.effectId,
      subscription: { event: 'DAMAGED', damageTypeIds },
      effect
    }
  })
}

/**
 * The active-effect plans an action's capability carries, selected by the definition that ran: every
 * plan the outcome selects makes its own effect (RULES-6.1). An
 * action tiered on hit points carries one plan per tier; the target's current hit points pick it. One
 * tiered on how much its save failed by is picked by the settled save.
 * An action whose result is a roll table carries one plan per row that holds an effect; the
 * table's roll, an output of the settled execution, picks it. Read before the execution settles
 * (`settled` omitted), neither roll is known and every row plan is a candidate. A table that rolls
 * itself again lands in more than one row, so a target can hold the plans of every row it landed in
 * (`rollTableLanded`). An execution that rolled no table (a miss) lands in no row.
 */
export function encounterActiveEffectPlans<TCharacterFacts extends CharacterActionMovementFacts>(
  prepared: PreparedMechanics<TCharacterFacts>,
  published: CompleteExecution['published'],
  settled?: Pick<CompleteExecution, 'settledD20'> &
    Partial<Pick<CompleteExecution, 'nestedD20'>> & {
      execution: Pick<CompleteExecution['execution'], 'outputs'>
    }
): readonly CharacterRuleActionActiveEffectPlan[] {
  const plans: readonly CharacterRuleActionActiveEffectPlan[] =
    prepared.source.kind === 'CHARACTER_ACTION'
      ? prepared.source.entry.compilation.activeEffectPlans
      : (prepared.adapter.activeEffectPlans?.({
          action: prepared.source.capability,
          published
        }) ?? [])
  const outputs = settled?.execution.outputs
  const faces = !outputs
    ? null
    : typeof outputs.rollTableLanded === 'string'
      ? outputs.rollTableLanded.split(',').map(Number)
      : // A hit's table is one result among the hit's, its roll under that result's number.
        Object.entries(outputs).flatMap(([name, value]) =>
          /^(outcome\d+_)?rollTableRoll$/.test(name) ? [value] : []
        )
  const tiers =
    prepared.source.kind === 'CHARACTER_ACTION'
      ? prepared.source.entry.compilation
      : resultTiersOf(prepared.source.capability.compiledEffect.entries)
  const target = prepared.movementTargets.get(prepared.target.id)
  const tiered = resultTierList(tiers).length > 0
  if (tiered && !target) throw new Error('Encounter action effect target is stale.')
  // One filter: a plan tied to a tier or a row is kept when that tier or row is the outcome's, and
  // a plan tied to neither always.
  // A hit's own d20 is its attack roll; the save it calls for is the one a row is read from.
  const d20 = settled?.nestedD20 ?? settled?.settledD20
  const marginKnown = !tiers.failedByTiers || settled !== undefined
  return (
    target && tiered && marginKnown
      ? selectResultTierPlans(tiers, plans, {
          currentHitPoints: target.state.current,
          ...(d20 && {
            saveFailedBy: saveFailureMargin({
              dc: d20.defenseOrDc,
              total: d20.total,
              automatic: Boolean(d20.autoFailConditionIds?.length)
            })
          })
        })
      : plans
  ).filter(
    ({ rollTableRow: row }) =>
      !row ||
      !faces ||
      faces.some((face) => typeof face === 'number' && face >= row.min && face <= row.max)
  )
}
type NativeActionEffectsInput<TCharacterFacts extends CharacterActionMovementFacts> = {
  prepared: PreparedMechanics<TCharacterFacts>
  /** The settled graph run; a contest win supplies its own d20 and no applications. */
  execution: Pick<CompleteExecution, 'published' | 'execution' | 'settledD20' | 'applications'> &
    Partial<Pick<CompleteExecution, 'nestedD20'>>
  occurrenceId: string
  commandId: string
  activeEffectsByActorId: ReadonlyMap<string, readonly ActiveRuleEffectRecord[]>
  /** The attack's transition on its actor's Attack action, which a gated hold reads. */
  attackAction?: EncounterAttackActionTransitionDto | null
  concealment?: Parameters<typeof prepareEncounterActionEffectPlans>[0]['concealment']
  link?: Parameters<typeof prepareEncounterActionEffectPlans>[0]['link']
  form?: Parameters<typeof prepareEncounterActionEffectPlans>[0]['form']
  /** What triggered a reaction, which its effect may bind. */
  trigger?: { damageTypeIds: readonly string[] }
  /** The Campaign clock's minute at the cast (D222); required when a plan counts Campaign minutes. */
  campaignClockMinute?: number | null
  /** The target's item the caster chose, for an action used on an item (Shillelagh, Heat Metal). */
  chosenItemInstanceId?: string
  /** The target Creature's passives that wear down the weapon that hits it. */
  weaponHits?: readonly EncounterPassiveWeaponHit[]
  /**
   * The action runs after the current actor's turn-end counts (a Legendary turn window), so no
   * effect it makes is made on a turn still to be counted.
   */
  afterTurnEnd?: true
  /**
   * The zone the action places when it holds the condition the action's failed save applies
   * (D146): the hold is the creature's effect, under the Concentration the zone depends on.
   */
  holdingZone?: {
    record: Parameters<typeof planSpatialHeldCondition>[0]['zone']
    maintenance: CompiledActionZonePlacement['maintenance']
  }
}

/**
 * The Campaign clock's minute for an outcome whose effects count Campaign minutes (D222), which every
 * funnel that plans effects passes on as `campaignClockMinute`. The clock is read only then; undefined
 * when no effect counts Campaign minutes, null when the Campaign has no clock.
 */
export async function readCampaignClockForEffects<
  TCharacterFacts extends CharacterActionMovementFacts
>(input: {
  prepared: PreparedMechanics<TCharacterFacts>
  execution: Pick<CompleteExecution, 'published' | 'execution' | 'settledD20'> &
    Partial<Pick<CompleteExecution, 'nestedD20'>>
  readClockMinute: () => Promise<number | null>
}): Promise<number | null | undefined> {
  const countsCampaignMinutes = encounterActiveEffectPlans(
    input.prepared,
    input.execution.published,
    input.execution
  ).some((plan) => plan.campaignMinutes !== undefined)
  return countsCampaignMinutes ? input.readClockMinute() : undefined
}

/**
 * The effects one outcome leaves on its target: one per plan the outcome selects (RULES-6.1), each
 * made from the same settled cast and ending on its own terms. One of them leads, as the recurring
 * effect: the one that carries riders, else the one that owns the cast's temporary hit points
 * (D156), else the first. The others ride beside it after its riders, unlinked, and each says
 * whether it depends on the Concentration the action holds.
 */
export function prepareNativeActionEffectsPlan<
  TCharacterFacts extends CharacterActionMovementFacts
>(
  input: NativeActionEffectsInput<TCharacterFacts>
): ReturnType<typeof prepareNativeActionEffectsForPlan<TCharacterFacts>> {
  const plans = encounterActiveEffectPlans(
    input.prepared,
    input.execution.published,
    input.execution
  )
  const [first = null, ...rest] = plans
  const lead = prepareNativeActionEffectsForPlan(input, first)
  if (rest.length === 0) return lead
  const target = input.prepared.movementTargets.get(input.prepared.target.id)
  if (!target) throw new Error('Encounter action effect target is stale.')
  const all = [lead, ...rest.map((plan) => prepareNativeActionEffectsForPlan(input, plan))]
  const ownsTemporaryHitPoints = ({ recurringEffect }: (typeof all)[number]) =>
    recurringEffect?.definition.stateContributions.some(
      ({ kind }) => kind === 'TEMPORARY_HIT_POINTS_OWNERSHIP'
    ) ?? false
  const carriers = all.filter(({ riderEffects }) => riderEffects.some(Boolean))
  const primary =
    carriers[0] ??
    all.find(ownsTemporaryHitPoints) ??
    all.find(({ recurringEffect }) => recurringEffect) ??
    lead
  const beside = all.filter((effects) => effects !== primary && effects.recurringEffect)
  if (carriers.length > 1 || beside.some(ownsTemporaryHitPoints))
    throw new Error(
      'One outcome holds at most one lasting effect with riders or temporary hit points.'
    )
  const riderEffects = [
    ...primary.riderEffects,
    ...beside.map(({ recurringEffect }) => recurringEffect)
  ]
  // A Character's action is refused this at compile time; a Creature's plans are read here.
  if (riderEffects.filter(Boolean).length >= MAX_ACTION_LASTING_EFFECTS)
    throw new Error(`One outcome leaves at most ${MAX_ACTION_LASTING_EFFECTS} lasting effects.`)
  // The state effect and a worn-down item are read from the settled cast, not from a plan, so every
  // plan's result holds the same ones and the lead's copy is all of them.
  return {
    ...primary,
    riderEffects,
    riderMaintained: [
      ...primary.riderMaintained,
      ...beside.map(({ maintenance }) => maintenance !== null)
    ],
    hitPointMaximumRaise: createdHitPointMaximumRaise(
      target.activeEffects,
      [primary.stateEffect, primary.recurringEffect, ...riderEffects].flatMap((effect) =>
        effect ? [effect] : []
      )
    ),
    relationshipConditionApplications: all.flatMap(
      ({ relationshipConditionApplications }) => relationshipConditionApplications
    ),
    releasedItemInstanceId: all.find((effects) => effects.releasedItemInstanceId)
      ?.releasedItemInstanceId,
    maintenance: all.find(({ maintenance }) => maintenance)?.maintenance ?? null
  }
}

function prepareNativeActionEffectsForPlan<TCharacterFacts extends CharacterActionMovementFacts>(
  input: NativeActionEffectsInput<TCharacterFacts>,
  plan: CharacterRuleActionActiveEffectPlan | null
) {
  const { prepared, execution } = input
  const target = prepared.movementTargets.get(prepared.target.id)
  if (!target || checksumCanonicalJson(target.actor) !== checksumCanonicalJson(prepared.target))
    throw new Error('Encounter action effect target is stale.')
  const chosen = readEncounterChosenItem({
    plan: plan?.chosenItem,
    target,
    itemInstanceId: input.chosenItemInstanceId
  })
  // The outcome drops the item only when a hand holds it; a worn one stays (the ruling on Heat Metal).
  const released = Boolean(
    chosen?.releasable &&
    plan?.chosenItem?.releasedOn != null &&
    plan.chosenItem.releasedOn === execution.settledD20?.resultPath
  )
  // A Creature's attack wears down the target's gear; a Character's own action authors none.
  const degradation =
    'capability' in prepared.source
      ? planEncounterEquipmentDegradation({
          capability: prepared.source.capability,
          resultPath: execution.settledD20?.resultPath,
          items: target.characterFacts?.ruleEvaluation.snapshot.equipmentItems ?? null,
          chosenItemInstanceId: input.chosenItemInstanceId
        })
      : null
  // A Character's weapon that hits wears down by what the target's passive says; its attacker is the source.
  const attackWeapon =
    prepared.source.kind === 'CHARACTER_ACTION' ? prepared.source.candidate.equipment : undefined
  const hit =
    execution.settledD20?.resultPath === 'ON_HIT' || execution.settledD20?.resultPath === 'ON_CRIT'
  const sourceDegradation =
    attackWeapon && hit && prepared.actor.id !== prepared.target.id
      ? (input.weaponHits ?? [])
          .map(({ capability }) =>
            planEncounterEquipmentDegradation({
              capability,
              resultPath: 'PASSIVE',
              subject: 'ATTACKER_WEAPON',
              items:
                prepared.sourceFacts.characterFacts?.ruleEvaluation.snapshot.equipmentItems ?? null,
              chosenItemInstanceId: attackWeapon.itemInstanceId
            })
          )
          .find((plan) => plan.kind === 'DEGRADE')
      : undefined
  const effects = prepareEncounterActionEffectPlans({
    encounterId: prepared.state.id,
    occurrenceId: input.occurrenceId,
    commandId: input.commandId,
    sourceActorId: prepared.actor.id,
    sourceLabel: encounterActionSourceLabel(prepared.source),
    sourceCharacterId: prepared.actor.kind === 'CHARACTER' ? prepared.actor.sourceId : null,
    sourceHidden: !prepared.actor.public,
    currentActorId: input.afterTurnEnd ? null : prepared.state.currentActorId,
    target: effectTarget(target),
    activeEffectsByActorId: input.activeEffectsByActorId,
    activeEffectPlan: plan,
    sealedReachFeet: plan?.actorRelationshipContribution
      ? encounterActionReachFeet(prepared.targetPolicy)
      : undefined,
    attacks: input.attackAction ? encounterAttackActionAttacks(input.attackAction) : null,
    concealment: input.concealment,
    link: input.link,
    form: input.form,
    sourceClassLevels: characterClassLevels(prepared.sourceFacts.characterFacts),
    castModifierParameters: prepared.castModifier?.parameters,
    ...(chosen ? { chosenItem: { item: chosen.item, released } } : {}),
    spellCastLevel: preparedSpellCastLevel(prepared) ?? undefined,
    ...preparedSpellcasting(prepared),
    damageExpressions: preparedSpellDamageExpressions(prepared),
    turnSequence: prepared.state.turnSequence,
    published: execution.published,
    execution: execution.execution,
    d20: execution.settledD20,
    nestedD20: execution.nestedD20,
    applications: execution.applications,
    trigger: input.trigger,
    campaignClockMinute: input.campaignClockMinute
  })
  const relationship =
    effects.recurringEffect?.definition.stateContributions.some(
      (contribution) => contribution.kind === 'ACTOR_RELATIONSHIP'
    ) ?? false
  const appliedCondition = execution.applications.some(
    (application) =>
      application.kind === 'CONDITION_APPLY' &&
      application.targetActorId === prepared.target.id &&
      (!plan?.conditionContributions?.length ||
        plan.conditionContributions.some(
          ({ conditionId }) => application.conditionId === conditionId
        ))
  )
  const appliedRecurringOutcome =
    !plan?.conditionContributions?.length &&
    execution.applications.some(
      (application) =>
        application.targetActorId === prepared.target.id &&
        application.sourceNodeId === plan?.frozenGraphNodeId &&
        (application.kind === 'HEAL' ||
          application.kind === 'DAMAGE' ||
          application.kind === 'HIT_POINT_LOSS' ||
          application.kind === 'TEMPORARY_HIT_POINTS')
    )
  // A grant, concealment, link, form, ruling or deferred recurrence applies no stored state at cast, so its
  // effect exists exactly when its plan does (a concealment plan yields none when its check beats no observer).
  const grant = Boolean(
    plan?.recurrenceDeferred ||
    plan?.modifierGrantContribution ||
    plan?.concealmentContribution ||
    plan?.actorLinkContribution ||
    plan?.creatureFormContribution ||
    plan?.rulingContribution ||
    plan?.objectManifestationContribution ||
    plan?.playAbsenceContribution ||
    plan?.turnEndGate
  )
  const recurringEffect =
    relationship || grant || appliedCondition || appliedRecurringOutcome
      ? effects.recurringEffect
      : null
  // A rider's effect exists exactly when the save failed by its margin and applied its conditions;
  // a source immunity on every target the action meets, or a save's on its success.
  const immunity = plan?.sourceImmunity
  const immune = Boolean(
    immunity &&
    (immunity.appliesTo === 'EVERY_TARGET' ||
      execution.settledD20?.resultPath === 'ON_SAVE_SUCCESS')
  )
  // A repeat carrier rides the recurring effect on either save result (it is none once the item is released).
  const riderEffects =
    immune || plan?.repeatCarrier
      ? effects.riderEffects
      : effects.riderEffects.map((effect, index) =>
          execution.applications.some(
            (application) =>
              application.kind === 'CONDITION_APPLY' &&
              application.targetActorId === prepared.target.id &&
              plan?.marginRiders[index]?.conditionContributions.some(
                ({ conditionId }) => application.conditionId === conditionId
              )
          )
            ? effect
            : null
        )
  const { holdingZone } = input
  if (holdingZone && plan) throw new Error('A zone holds its condition alone.')
  const hold =
    holdingZone &&
    planSpatialHeldCondition({
      zone: holdingZone.record,
      holder: effectTarget(target),
      applications: execution.applications,
      encounterId: prepared.state.id,
      occurrenceId: input.occurrenceId,
      sourceCommandId: input.commandId,
      targetActorId: prepared.target.id,
      currentActorId: input.afterTurnEnd ? null : prepared.state.currentActorId
    })
  const finalRecurringEffect =
    recurringEffect ?? (hold ? { definition: hold.definition, lifecycle: hold.lifecycle } : null)
  const maintenance = recurringEffect
    ? (plan?.maintenance ?? null)
    : holdingZone && hold?.endsWithZone
      ? holdingZone.maintenance
      : null
  return {
    ...effects,
    recurringEffect: finalRecurringEffect,
    riderEffects,
    /**
     * How far the effects this outcome leaves on its target raise its maximum, so its later
     * applications clamp against it (D156); reaction and damage-trigger effects are not its own.
     */
    hitPointMaximumRaise: createdHitPointMaximumRaise(
      target.activeEffects,
      [effects.stateEffect, finalRecurringEffect, ...riderEffects].flatMap((plan) =>
        plan ? [plan] : []
      )
    ),
    /** The target's item the outcome drops; absent when it drops none. */
    releasedItemInstanceId: released ? chosen?.item.itemInstanceId : undefined,
    /** The worn item the outcome corrodes; absent when it corrodes none. */
    degradedItem: degradation?.kind === 'DEGRADE' ? degradationChange(degradation) : undefined,
    /** The weapon the source hit with that the target's passive corrodes; absent when it corrodes none. */
    sourceDegradedItem:
      sourceDegradation?.kind === 'DEGRADE' ? degradationChange(sourceDegradation) : undefined,
    /** Whether the recurring effect depends on the Concentration the action holds. */
    recurringMaintained: maintenance !== null,
    // A source immunity outlasts the Concentration its action's effect depends on.
    riderMaintained: riderEffects.map(() => !immune && maintenance !== null),
    maintenance
  }
}

/** The item change a degradation makes, in the mechanics batch's shape. */
function degradationChange({
  itemInstanceId,
  afterPenalty,
  destroyed
}: Extract<EncounterEquipmentDegradation, { kind: 'DEGRADE' }>) {
  return { itemInstanceId, afterPenalty, destroyed }
}

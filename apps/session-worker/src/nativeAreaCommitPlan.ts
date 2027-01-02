import { type ResolveEncounterActionInputDto } from '@artificer-toolkit/schema/api/encounterRuleCommands'
import type { EncounterSettledIncomingGateDto } from '@artificer-toolkit/schema/shared/ruleExecutionReactionChoice'
import { type EncounterRunActorState } from '@artificer-toolkit/schema/projections/encounterRunState'
import type { ActiveRuleEffectRecord } from '@artificer-toolkit/schema/projections/activeRuleEffectPersistence'
import {
  encounterAreaFailedSaveChoiceAudits,
  encounterTargetFailedSaveChoice
} from '@artificer-toolkit/rules-runtime/encounterAreaFailedSaveChoice'
import { settleEncounterAreaAction } from '@artificer-toolkit/rules-runtime/encounterAreaActionExecution'
import { encounterAreaTargetCommandId } from '@artificer-toolkit/rules-runtime/encounterAreaPending'
import type { EncounterActorFormCreature } from '@artificer-toolkit/rules-runtime/encounterActorForm'
import {
  prepareNativeActionEffectsPlan,
  readCampaignClockForEffects,
  prepareNativeIncomingDamageGrantTriggers
} from '@artificer-toolkit/rules-runtime/encounterActionEffects'
import { interceptionsAfterSettling } from '@artificer-toolkit/rules-runtime/encounterDamageInterception'
import { effectsAfterEnding } from '@artificer-toolkit/rules-runtime/encounterEffectOnEnd'
import {
  buildEncounterJoinedMaintenanceTransition,
  buildEncounterMaintenanceTransition
} from '@artificer-toolkit/rules-runtime/encounterActionMaintenance'
import { planNativeActionTargetOutcome } from './nativeActionTargetOutcome.js'
import type { planNativeEncounterActionMechanics } from '@artificer-toolkit/rules-runtime/encounterActionMechanicsPlan'
import { buildEncounterActionStoredExecution } from '@artificer-toolkit/rules-runtime/encounterActionReceipt'
import type { actionEndedEffects } from '@artificer-toolkit/rules-runtime/encounterEndedEffectRelease'
import { projectEncounterActionTarget } from '@artificer-toolkit/rules-runtime/encounterActionProjection'
import type {
  EncounterFailedSaveChoiceCandidate,
  SpentFailedSaveUse
} from '@artificer-toolkit/rules-runtime/encounterFailedSaveDiscovery'
import type { HeldIncomingGate } from '@artificer-toolkit/rules-runtime/encounterIncomingAttackGate'
import { plannedGateImmunityGrant } from './nativeGateImmunity.js'
import { prepareNativeLiveMaintainedState } from './nativeEncounterMaintenance.js'
import { windowSpentEffects } from '@artificer-toolkit/rules-runtime/encounterD20Window'
import type { AreaPlanBase, AreaPrepared } from './nativeAreaPreparation.js'
import type { replayAreaTargetSave } from './nativeAreaRevalidation.js'
import type { prepareAreaCommitMaintenance } from './nativeAreaCommitMaintenance.js'

/**
 * The prepared action against a creature as its next entry in the same list finds it: the hit points
 * and Character record its earlier entry's plan left, and what may still keep it up. Its rules are read
 * again, so a feature's charge counts every use the plan spent; an effect's uses and a save's die are
 * not in them and come from the earlier entry.
 */
function advanceAreaPrepared(
  prepared: AreaPrepared,
  plan: ReturnType<typeof planNativeEncounterActionMechanics>['targetPlan'],
  occurredAt: string
): AreaPrepared {
  const projected = projectEncounterActionTarget({
    target: prepared.targetFacts,
    actor: plan.updatedActor,
    plan,
    campaignId: prepared.state.campaignId,
    gameSystemId: prepared.state.gameSystemId,
    occurredAt
  })
  const unspent = interceptionsAfterSettling(
    prepared.targetFacts.damageInterceptions,
    plan.receiptApplications
  )
  const targetFacts = {
    ...projected,
    damageInterceptions: projected.damageInterceptions.flatMap((interception) => {
      const left = unspent.find(({ effectId }) => effectId === interception.effectId)
      return left ? [{ ...left, ...(interception.charge && { charge: interception.charge }) }] : []
    })
  }
  return {
    ...prepared,
    target: plan.updatedActor,
    targetFacts,
    movementTargets: new Map(prepared.movementTargets).set(plan.updatedActor.id, targetFacts),
    binding: {
      ...prepared.binding,
      currentHitPoints: targetFacts.state.current,
      temporaryHitPoints: targetFacts.state.temporary
    }
  }
}

/**
 * Plans each creature's outcome in an area commit, in entry order: its effects, the one maintained
 * state the first maintaining outcome creates and later ones join, the damage-ended effects, the
 * mechanics, any failed-save audit and the stored execution.
 */
export async function planAreaOutcomes(args: {
  input: AreaPlanBase
  command: ResolveEncounterActionInputDto
  caster: EncounterRunActorState
  /** The cast's lead, holding every spend the cast settled (D208). */
  lead: AreaPrepared
  occurredAt: string
  areaOccurrenceId: string
  kept: readonly { actor: EncounterRunActorState; target: { prepared: AreaPrepared } }[]
  settled: Awaited<ReturnType<typeof settleEncounterAreaAction>>
  /** The occurrence id each entry of `kept` settled under. */
  entries: readonly { actorId: string; occurrenceId: string }[]
  /** How many leading entries are the cast's own caught creatures; the rest are movers, then the struck. */
  caughtCount: number
  /** The incoming gate each kept caught entry passed, in order; the sealed ray's own record. */
  passedGates: readonly (EncounterSettledIncomingGateDto | undefined)[]
  /** The ward each kept caught entry's passed gate names, re-derived at the commit; null when it names none. */
  wards: readonly (HeldIncomingGate | null)[]
  tests: readonly Pick<
    Awaited<ReturnType<typeof replayAreaTargetSave>>,
    'occurrenceId' | 'boundary'
  >[]
  audits: ReturnType<typeof encounterAreaFailedSaveChoiceAudits>
  formCreature?: EncounterActorFormCreature | null
  maintenance: Awaited<ReturnType<typeof prepareAreaCommitMaintenance>>['maintenance']
  holdingZone: Parameters<typeof prepareNativeActionEffectsPlan>[0]['holdingZone']
  dispositions: ReadonlyMap<string, EncounterRunActorState['disposition']>
  consumedGrants: ReturnType<typeof actionEndedEffects>['consumedGrants']
  sourceReleases: ReturnType<typeof actionEndedEffects>['sourceReleases']
  /** What a creature may use now, past the uses its earlier entries `spent`. */
  currentFailedSave: (
    prepared: AreaPrepared,
    spent: readonly SpentFailedSaveUse[]
  ) => Promise<EncounterFailedSaveChoiceCandidate>
}) {
  const {
    input,
    command,
    caster,
    lead,
    occurredAt,
    areaOccurrenceId,
    kept,
    settled,
    entries,
    caughtCount,
    passedGates,
    wards,
    tests,
    audits,
    formCreature,
    maintenance,
    holdingZone,
    dispositions,
    consumedGrants,
    sourceReleases,
    currentFailedSave
  } = args
  const { state } = input
  const userId = input.initial.expectedUserId
  const children = []
  const createdEffects = new Map<string, ActiveRuleEffectRecord[]>()
  // Damage an outcome deals ends the effects its target holds that end on damage; a creature named
  // again keeps what an earlier entry ended ended.
  const damageEndedEffects = new Map<string, ActiveRuleEffectRecord>()
  // Each damaged creature's discovery, from its first entry's one `DAMAGED(AFTER)` raise (D220).
  const discovered = new Map<string, readonly ActiveRuleEffectRecord[]>()
  let maintainedState: ReturnType<typeof prepareNativeLiveMaintainedState> | null = null
  let maintenanceCarried = false
  // What each creature's entries so far spent to turn a failed save into a success.
  const failedSaveUses = new Map<string, SpentFailedSaveUse[]>()
  // A creature named again meets the hit points and Character record its earlier entries left it.
  const advanced = new Map<string, AreaPrepared>()
  const outcomes = kept.map((_, index) => {
    const { occurrenceId } = entries[index]!
    const complete = settled.find((entry) => entry.occurrenceId === occurrenceId)?.complete
    if (!complete) throw new Error('The area outcome is unavailable.')
    return complete
  })
  // A creature named again (darts, rays, beams) is damaged once by the command: its first outcome
  // raises one DAMAGED(AFTER) with a hit per entry, and its later outcomes raise none.
  const damagedHolders = new Set<string>()
  // Several rays that passed one creature's ward leave it one immunity.
  const immunisedWards = new Set<string>()
  for (const [index, { actor, target }] of kept.entries()) {
    const earlier = advanced.get(actor.id)
    // Each entry runs its own action on the hit points and Character record its earlier entries left.
    const prepared = earlier
      ? {
          ...target.prepared,
          target: earlier.target,
          targetFacts: earlier.targetFacts,
          movementTargets: earlier.movementTargets,
          binding: earlier.binding
        }
      : target.prepared
    const { occurrenceId } = entries[index]!
    const complete = outcomes[index]!
    const commandId = encounterAreaTargetCommandId(occurrenceId)
    const effects = prepareNativeActionEffectsPlan({
      prepared,
      execution: complete,
      campaignClockMinute: await readCampaignClockForEffects({
        prepared,
        execution: complete,
        readClockMinute: input.readCampaignClockMinute
      }),
      occurrenceId,
      commandId,
      activeEffectsByActorId: input.activeEffectsByActorId,
      link: { memberActorIds: [...new Set(kept.map((entry) => entry.actor.id))] },
      ...(formCreature ? { form: { creatureId: formCreature.sourceId } } : {}),
      holdingZone
    })
    if (effects.maintenance)
      maintainedState ??= prepareNativeLiveMaintainedState({
        completedPolicy: effects.maintenance,
        maintenance,
        encounterId: state.id,
        ownerActorId: caster.id,
        actionId: command.actionId,
        sourceOccurrenceId: areaOccurrenceId,
        occurredAt
      })
    const joined = effects.maintenance ? maintainedState : null
    // A creature named again meets the effects its earlier entries left it.
    const earlierEffects = createdEffects.get(actor.id) ?? []
    const heldEffects = input.activeEffectsByActorId.get(actor.id) ?? []
    const targetEffects = [
      ...(joined
        ? effectsAfterEnding(heldEffects, maintenance?.removed ?? [], occurredAt)
        : heldEffects),
      ...earlierEffects
    ]
    const applications = [...complete.applications, ...effects.relationshipConditionApplications]
    // A die the creature's d20 window spent on its save is used up with the action.
    for (const spent of windowSpentEffects(complete, input.activeEffectsByActorId, [actor]))
      damageEndedEffects.set(spent.id, spent)
    const audit = audits.get(occurrenceId)
    let failedSave: ReturnType<typeof encounterTargetFailedSaveChoice> | null = null
    if (audit) {
      const test = tests.find((entry) => entry.occurrenceId === occurrenceId)
      if (!test) throw new Error('The area outcome is unavailable.')
      failedSave = encounterTargetFailedSaveChoice({
        audit,
        candidate: await currentFailedSave(target.prepared, failedSaveUses.get(actor.id) ?? []),
        boundary: test.boundary
      })
      if (failedSave.use)
        failedSaveUses.set(actor.id, [...(failedSaveUses.get(actor.id) ?? []), failedSave.use])
    }
    const ward = index < caughtCount ? (wards[index] ?? null) : null
    const gateImmunityGrant =
      ward && !immunisedWards.has(`${actor.id}:${ward.wardId}`)
        ? plannedGateImmunityGrant({
            ward,
            state,
            occurrenceId,
            commandId,
            actorId: caster.id,
            sourceCharacterId: caster.kind === 'CHARACTER' ? caster.sourceId : null,
            targetLabel: prepared.target.label,
            targetLifetimeScope: prepared.target.kind === 'CHARACTER' ? 'OWNER' : 'ENCOUNTER'
          })
        : null
    if (ward && gateImmunityGrant) immunisedWards.add(`${actor.id}:${ward.wardId}`)
    // A Character caster caught by their own area spends in the same Sheet write as their first outcome.
    const carriesSpend =
      caster.kind === 'CHARACTER' && actor.id === caster.id && !advanced.has(actor.id)
    const outcome = planNativeActionTargetOutcome({
      // The caster's own outcome pays what the cast settled, a damage reroll included (D208).
      prepared: carriesSpend
        ? { ...prepared, characterActionState: lead.characterActionState }
        : prepared,
      testEvidence: [complete.d20, complete.nestedD20],
      occurrenceId,
      commandId,
      sourceCommandId: command.commandId,
      occurredAt,
      userId,
      effects,
      applications,
      held: (input.activeEffectsByActorId.get(actor.id) ?? []).filter(
        ({ id }) => !damageEndedEffects.has(id) && !consumedGrants.some((ended) => ended.id === id)
      ),
      grantTriggers: prepareNativeIncomingDamageGrantTriggers({
        encounter: state,
        holder: prepared.target,
        held: prepared.targetFacts.activeEffects,
        occurrenceId,
        commandId,
        ordinal: index,
        activeEffectsByActorId: input.activeEffectsByActorId
      }),
      damagerActorId: caster.id,
      damageBySource: damagedHolders.has(actor.id)
        ? []
        : kept.flatMap((entry, entryIndex) =>
            entry.actor.id === actor.id
              ? [{ damagerActorId: caster.id, applications: outcomes[entryIndex]!.applications }]
              : []
          ),
      dispositions,
      currentEffects: targetEffects,
      maintainedState: joined,
      grants: gateImmunityGrant ? [gateImmunityGrant] : [],
      formCreature: formCreature ?? null,
      failedSaveUse: failedSave?.use ?? null,
      mechanics: carriesSpend
        ? { sourceSpend: 'WITH_OUTCOME', sourceReleases }
        : { sourceSpend: 'NONE' }
    })
    if (!damagedHolders.has(actor.id))
      discovered.set(actor.id, outcome.damageEnded.repeatSaveEffects)
    damagedHolders.add(actor.id)
    const { mechanics, createdEffects: created, effectTransitions } = outcome
    for (const ended of outcome.damageEnded.endedEffects) damageEndedEffects.set(ended.id, ended)
    const createdDependentEffectIds = effectTransitions.activeEffectTransitions.map(
      (effect) => effect.activeEffectId
    )
    const maintenanceTransition =
      joined && maintenance
        ? maintenanceCarried
          ? buildEncounterJoinedMaintenanceTransition({
              createdState: joined,
              createdDependentEffectIds
            })
          : buildEncounterMaintenanceTransition({
              maintenance,
              createdState: joined,
              createdDependentEffectIds
            })
        : null
    if (joined) maintenanceCarried = true
    createdEffects.set(actor.id, [...earlierEffects, ...created])
    if (kept.some((later, laterIndex) => laterIndex > index && later.actor.id === actor.id))
      advanced.set(actor.id, advanceAreaPrepared(prepared, mechanics.targetPlan, occurredAt))
    children.push({
      actorId: actor.id,
      occurrenceId,
      carriesSpend,
      complete,
      mechanics,
      createdEffects: created,
      execution: buildEncounterActionStoredExecution({
        prepared,
        execution: complete,
        occurrenceId,
        occurrenceVersion: 0,
        settled: mechanics,
        effects: effectTransitions,
        maintainedState: joined,
        maintenanceTransition,
        actionEconomy: null,
        attackAction: null,
        area: { parentOccurrenceId: areaOccurrenceId },
        passedGate: index < caughtCount ? (passedGates[index] ?? null) : null,
        failedSave: failedSave?.record ?? null,
        targetFeatureCharge: outcome.targetFeatureCharge,
        grantEffectTransitions: outcome.grantEffectTransitions
      })
    })
  }
  return {
    children,
    createdEffects,
    damageEndedEffects,
    // What a later entry ended leaves the discovery with its holder's other ends.
    damagedHolderRepeatSaves: new Map(
      [...discovered].map(([actorId, effects]) => [
        actorId,
        effects.filter(({ id }) => !damageEndedEffects.has(id))
      ])
    ),
    maintainedState
  }
}

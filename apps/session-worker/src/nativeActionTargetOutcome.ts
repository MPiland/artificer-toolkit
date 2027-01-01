import type { ActiveRuleEffectRecord } from '@artificer-toolkit/schema/projections/activeRuleEffectPersistence'
import {
  encounterRunActorStateSchema,
  type EncounterRunActorState
} from '@artificer-toolkit/schema/projections/encounterRunState'
import type { prepareEncounterActionMechanics } from '@artificer-toolkit/rules-runtime/encounterActionMechanicsPreparation'
import { createLinkedRiders } from '@artificer-toolkit/rules-runtime/encounterActionEffectPlans'
import { projectNativeActionEffectTransitions } from '@artificer-toolkit/rules-runtime/encounterActionEffectReceipts'
import type { prepareNativeActionEffectsPlan } from '@artificer-toolkit/rules-runtime/encounterActionEffects'
import {
  planNativeEncounterActionMechanics,
  type NativeEncounterActionMechanicsInput
} from '@artificer-toolkit/rules-runtime/encounterActionMechanicsPlan'
import { isMeleeAttackSource } from '@artificer-toolkit/rules-runtime/encounterActionSources'
import { actorFormEntry } from '@artificer-toolkit/encounter-persistence/actorFormPersistence'
import type { EncounterActorFormCreature } from '@artificer-toolkit/rules-runtime/encounterActorForm'
import {
  failedSaveFeatureCharge,
  type FailedSaveSuccessUse
} from '@artificer-toolkit/rules-runtime/encounterFailedSaveSuccesses'
import { withFeatureChargeUsed } from '@artificer-toolkit/rules-runtime/encounterActorState'
import { targetEndedEffects } from '@artificer-toolkit/rules-runtime/encounterEndedEffectRelease'
import type { PreparedLiveCharacterSheet } from './nativeCharacterRules.js'
import { createNativeActiveEffect, nativeEffectOwner } from './nativeEncounterSettlement.js'

type EffectsPlan = ReturnType<typeof prepareNativeActionEffectsPlan<PreparedLiveCharacterSheet>>
type PlannedEffect = {
  id: string
  plan: NonNullable<EffectsPlan['stateEffect']>
}
type EndedEffectsInput = Parameters<typeof targetEndedEffects>[0]

/**
 * Plans one target's outcome of an action: the effects the outcome ends on the target, the effects
 * it creates there, the target's mechanics and what the target itself spends with them. A
 * single-target action plans its one outcome here, and a chosen list or an area plans each entry's,
 * so anything a target pays or gains with its outcome is added here once.
 */
export function planNativeActionTargetOutcome(input: {
  /** The action against this target as the outcome finds it; its source's spend is settled when the outcome carries one. */
  prepared: Awaited<ReturnType<typeof prepareEncounterActionMechanics<PreparedLiveCharacterSheet>>>
  /** The d20 evidence the action settled for the target. */
  testEvidence: EndedEffectsInput['testEvidence']
  occurrenceId: string
  /** The command the target's own mechanics settle under. */
  commandId: string
  sourceCommandId: string
  occurredAt: string
  userId: string
  effects: EffectsPlan
  applications: NativeEncounterActionMechanicsInput['applications']
  /** The target's effects the outcome may end: those no earlier outcome or spend ended. */
  held: EndedEffectsInput['held']
  grantTriggers: EndedEffectsInput['grantTriggers']
  /** Who acts on the target: the attacker an attack-consumed effect checks. */
  damagerActorId: string
  /**
   * The command's damage to the target, one entry per source, that the target's one `DAMAGED(AFTER)`
   * raise carries. A target named again in a list or an area takes all of it at its first outcome and
   * none at the later ones, so it is damaged once per command (QUALITY-14.T2e).
   */
  damageBySource: NonNullable<EndedEffectsInput['damageBySource']>
  dispositions: EndedEffectsInput['dispositions']
  /** The effects the target holds as the outcome lands; the effects it creates join them. */
  currentEffects: ActiveRuleEffectRecord[]
  /** The id the lasting effect takes when its applications already name it (D156). */
  recurringEffectId?: string
  /** The maintained state the outcome's lasting effect and maintained riders depend on. */
  maintainedState: { id: string } | null
  /** Timed grants the action gives the target beside those its damage triggers make. */
  grants: readonly PlannedEffect[]
  /** The creature the lasting effect turns the target into. */
  formCreature: EncounterActorFormCreature | null
  /** The use that turned the target's failed save into this outcome; null when it spends none. */
  failedSaveUse: FailedSaveSuccessUse | null
  /** The source's and the target's other writes that ride the same mechanics. */
  mechanics: Pick<
    NativeEncounterActionMechanicsInput,
    | 'sourceSpend'
    | 'sourceReleases'
    | 'targetReleases'
    | 'damageReleases'
    | 'releaseTargetItemInstanceId'
    | 'degradeTargetItem'
    | 'degradeSourceItem'
  >
}) {
  const { prepared, effects, occurredAt, failedSaveUse } = input
  const { state, target } = prepared
  const damageEnded = targetEndedEffects({
    holderActorId: target.id,
    held: input.held,
    attack: prepared.makesAttackRoll
      ? { melee: isMeleeAttackSource(state.gameSystemId, prepared.source) }
      : null,
    testEvidence: input.testEvidence,
    turnActorId: state.currentActorId,
    applications: input.applications,
    damagerActorId: input.damagerActorId,
    damageBySource: input.damageBySource,
    dispositions: input.dispositions,
    grantTriggers: input.grantTriggers
  })
  const effectInput = {
    owner: nativeEffectOwner(target, state.id),
    currentEffects: input.currentEffects,
    occurredAt
  }
  const stateEffect =
    effects.stateEffect && createNativeActiveEffect(effects.stateEffect, effectInput)
  const recurringEffect =
    effects.recurringEffect &&
    createNativeActiveEffect(effects.recurringEffect, {
      ...effectInput,
      maintainedEffectStateId: effects.recurringMaintained ? input.maintainedState?.id : undefined,
      id: input.recurringEffectId
    })
  const riderEffects = createLinkedRiders(
    effects.riderEffects,
    recurringEffect,
    (plan, index) =>
      plan &&
      createNativeActiveEffect(plan, {
        ...effectInput,
        maintainedEffectStateId: effects.riderMaintained[index]
          ? input.maintainedState?.id
          : undefined
      })
  )
  const create = ({ id, plan }: PlannedEffect) =>
    createNativeActiveEffect(plan, { ...effectInput, id })
  // The target's own passive damage triggers make timed grants on it after its other effects.
  const grantEffects = [
    ...damageEnded.grants.map(({ id, effect }) => ({ id, plan: effect })),
    ...input.grants
  ].map(create)
  const createdEffects = [stateEffect, recurringEffect, ...riderEffects, ...grantEffects].flatMap(
    (effect) => (effect ? [effect] : [])
  )
  const enterForm =
    recurringEffect && input.formCreature
      ? actorFormEntry(recurringEffect, input.formCreature)
      : undefined
  const planned = planNativeEncounterActionMechanics(
    {
      prepared,
      encounterId: state.id,
      expectedEncounterVersion: state.version,
      occurrenceId: input.occurrenceId,
      sourceCommandId: input.sourceCommandId,
      commandId: input.commandId,
      occurredAt,
      applications: input.applications,
      grantedMaximumHitPoints: effects.hitPointMaximumRaise,
      forceTargetVersionAdvance: target.kind === 'CHARACTER' && createdEffects.length > 0,
      ...input.mechanics,
      damageReleases: [...damageEnded.releases, ...(input.mechanics.damageReleases ?? [])],
      ...(enterForm ? { enterForm } : {}),
      ...(failedSaveUse?.source.kind === 'CHARACTER_POOL' && failedSaveUse.owner
        ? {
            targetFailedSaveSpend: {
              owner: failedSaveUse.owner,
              chargeId: failedSaveUse.source.chargeId,
              cost: failedSaveUse.cost,
              maximum: failedSaveUse.maximum
            }
          }
        : {})
    },
    input.userId
  )
  // A Creature's use is a charge of its own Feature, which its outcome carries.
  const charge = failedSaveUse && failedSaveFeatureCharge(target.id, failedSaveUse)
  const spent = (actor: EncounterRunActorState) =>
    charge
      ? encounterRunActorStateSchema.parse({
          ...actor,
          resources: withFeatureChargeUsed(actor, charge.ownerFeatureId, charge.afterUsed)
        })
      : actor
  const transition = (effect: ActiveRuleEffectRecord | null) =>
    projectNativeActionEffectTransitions({
      state: null,
      recurring: effect,
      targetActorId: target.id
    }).activeEffectTransitions
  return {
    damageEnded,
    createdEffects,
    mechanics: {
      ...planned,
      mechanics: { ...planned.mechanics, updatedActor: spent(planned.mechanics.updatedActor) },
      settledSource:
        planned.settledSource.id === target.id
          ? spent(planned.settledSource)
          : planned.settledSource
    },
    effectTransitions: projectNativeActionEffectTransitions({
      state: stateEffect,
      recurring: recurringEffect,
      riders: riderEffects,
      targetActorId: target.id
    }),
    grantEffectTransitions: grantEffects.flatMap(transition),
    targetFeatureCharge: charge
  }
}

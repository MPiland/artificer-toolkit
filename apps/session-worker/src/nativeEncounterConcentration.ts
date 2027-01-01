import type { EncounterSettledAppRollDto } from '@artificer-toolkit/schema/api/encounterData'
import type {
  LiveSessionEncounterRulesRequest,
  LiveSessionEncounterRulesResponse
} from '@artificer-toolkit/schema/api/liveSessionEncounterRules'
import type {
  ActiveRuleEffectRecord,
  EncounterMaintainedEffectStateRecord
} from '@artificer-toolkit/schema/projections/activeRuleEffectPersistence'
import type { EncounterRunState } from '@artificer-toolkit/schema/projections/encounterRunState'
import { encounterRunStateSchema } from '@artificer-toolkit/schema/projections/encounterRunState'
import type { ResolveRuleOccurrenceInputDto } from '@artificer-toolkit/schema/api/encounterRuleCommands'
import {
  serverKernelRuleExecutionPendingSnapshotDtoSchema,
  type ServerKernelRuleExecutionPendingSnapshotDto
} from '@artificer-toolkit/schema/shared/ruleExecutionPendingSnapshots'
import { serverRuleExecutionReceiptCommandMetadataDtoSchema } from '@artificer-toolkit/schema/shared/ruleExecutionReceiptCommandMetadata'
import {
  completeNativeConcentrationResult,
  createNativeConcentrationContext,
  damageSaveContinuation,
  damageSaveRolledD20,
  damageSaveWindowRoll,
  evaluateNativeConcentrationEvidence,
  prepareEncounterConcentrationState,
  rollDamageSaveD20,
  type NativeConcentrationContext,
  type NativeDamageSaveContext
} from '@artificer-toolkit/rules-runtime/encounterConcentration'
import {
  completeEffectRepeatSaveResult,
  createEffectRepeatSaveContext,
  effectRepeatSaveExecutionInput,
  effectRepeatSaveMade,
  evaluateEffectRepeatSaveEvidence
} from '@artificer-toolkit/rules-runtime/encounterEffectRepeatSave'
import {
  decideOfferedSave,
  effectFailedSaveDiscovery
} from '@artificer-toolkit/rules-runtime/encounterEffectFailedSave'
import {
  heldDamageSaveDieEffectId,
  spendFailedDamageSaveUse
} from '@artificer-toolkit/rules-runtime/encounterFailedDamageSave'
import { encounterFailedSaveChoicePin } from '@artificer-toolkit/rules-runtime/encounterFailedSaveChoice'
import type { MovementTarget } from '@artificer-toolkit/rules-runtime/encounterMovementTargets'
import type { DamageSaveFailedSaveChoiceDto } from '@artificer-toolkit/schema/shared/ruleExecutionFailedSaveChoice'
import { planDamageSaveChain } from '@artificer-toolkit/rules-runtime/encounterDamageSaveChain'
import { damagedHitRepeatTrigger } from '@artificer-toolkit/rules-runtime/events/encounterEventHooks'
import {
  executeTargetBoundActiveRuleEffectWithPause,
  verifyTargetBoundActiveRuleEffectContinuation
} from '@artificer-toolkit/rules-runtime/targetBoundActiveRuleEffectExecutor'
import {
  encounterActorsAfterEscape,
  encounterEscapeEndedConditionIds
} from '@artificer-toolkit/rules-runtime/encounterEscapeCheck'
import {
  damageSaveApplicationsAfterConcentrationEnd,
  damageSaveApplicationsAfterRelease,
  isMaintainedDamageApplication,
  unboundDamageSaveApplication,
  type DamageSaveApplicationDto
} from '@artificer-toolkit/schema/shared/ruleExecutionConcentration'
import {
  concentrationCommandId,
  concentrationOccurrenceId,
  damageSaveContextBoundApplication
} from '@artificer-toolkit/rules-runtime/encounterConcentrationIdentity'
import {
  completeMassiveDamageSaveResult,
  createMassiveDamageSaveContext,
  encounterMassiveDamageRule,
  evaluateMassiveDamageSaveEvidence
} from '@artificer-toolkit/rules-runtime/encounterMassiveDamage'
import { requireInstalledConcentrationMaintenanceDefinitionId } from '@artificer-toolkit/rules-runtime/platformRulesRuntime'
import {
  deadCharacterIdsOfTargets,
  isEncounterActorDefeated
} from '@artificer-toolkit/rules-runtime/encounterActorDefeat'
import { activeAfterRollSavingThrowDice } from '@artificer-toolkit/rules-runtime/character/activeEffectGrantTotals'
import { encounterConcentrationEndReason } from '@artificer-toolkit/rules-runtime/encounterConcentrationEnd'
import {
  encounterSavingThrowAddedDice,
  encounterSavingThrowAfterRollDice
} from '@artificer-toolkit/rules-runtime/encounterActiveGrants'
import {
  encounterD20WindowSelection,
  damageSaveWindowCommand,
  openEncounterD20Window,
  settleEncounterD20Window
} from '@artificer-toolkit/rules-runtime/encounterD20Window'
import type { EncounterD20WindowPendingContextDto } from '@artificer-toolkit/schema/shared/ruleExecutionD20Window'
import type { ServerRuleExecutionContinuationDto } from '@artificer-toolkit/schema/shared/rulesExecution'
import type { EncounterD20Roll } from '@artificer-toolkit/rules-runtime/encounterD20Settlement'
import { savingThrowSpentEffects } from '@artificer-toolkit/rules-runtime/encounterEndedEffectRelease'
import { abilityScoreCapabilityRegistry } from '@artificer-toolkit/rules-runtime/platformPolicyModules'
import {
  grantsEndedByHolderState,
  grantsEndedBySourceState,
  sourceBoundGrants,
  stateBoundGrants
} from '@artificer-toolkit/rules-runtime/encounterGrantLifetimes'
import { encounterItemInstanceIdsOnActor } from '@artificer-toolkit/rules-runtime/encounterChosenItem'
import { nextRollInt } from '@artificer-toolkit/rules-runtime/random'
import type { RulesRuntimeService } from '@artificer-toolkit/rules-runtime/rulesRuntimeService'
import { checksumRuleDocument } from '@artificer-toolkit/shared/rules'
import { checksumCanonicalJson } from '@artificer-toolkit/shared/canonicalJson'
import {
  readNativeLiveMaintenanceOwners,
  readNativeLiveMaintenanceSlot
} from './nativeEncounterMaintenance.js'
import { targetPoolLabels } from './nativeCharacterPools.js'
import type { PreparedLiveCharacterSheet } from './nativeCharacterRules.js'
import { bindEncounterD20Evidence } from './nativeD20Evidence.js'
import {
  projectNativeLiveMaintenanceOwners,
  type NativeLiveMaintenanceOwner,
  type planNativeLiveEncounterSettlement
} from './nativeEncounterSettlement.js'

/** Plans receipt-only children against the state after the parent action's mechanics and maintenance. */
export async function planNativeLiveConcentration(
  input: {
    state: EncounterRunState
    parentOccurrenceId: string
    parentCommandFingerprint: string
    applications: readonly NativeConcentrationContext['application'][]
    sourceLabels: NativeConcentrationContext['sourceLabels']
    occurredAt: string
    settlement: Pick<
      ReturnType<typeof planNativeLiveEncounterSettlement>,
      | 'actors'
      | 'projectedTargets'
      | 'activeEffectsByActorId'
      | 'maintenanceOwners'
      | 'maintainedState'
      | 'createdEffects'
    > &
      Partial<
        Pick<ReturnType<typeof planNativeLiveEncounterSettlement>, 'maintenanceTransition'>
      > & {
        /** The held state an area commit's new Concentration replaced; it no longer counts as held. */
        replacedMaintainedStateId?: string | null
      }
    capture: (
      request: LiveSessionEncounterRulesRequest
    ) => Promise<LiveSessionEncounterRulesResponse>
    runtime: RulesRuntimeService
    random?: (maximum: number) => number
    /** Each concentrating actor's roller preference (ADR 0034 decision 3). */
    autoRollByActorId: Readonly<Record<string, boolean>>
  } & (
    | {
        /**
         * The effect repeat saves the damage owes (D167), which every first plan reads; `damagerActorId` is
         * who dealt it. A resumed chain takes this from its sealed context instead.
         * `discovered` is the damaged discovery the command's ends stage made per holder it raised
         * `DAMAGED(AFTER)` for (`targetEndedEffects`), which the chain consumes as it stands less what the
         * rest of the command released (D220): an action's or an area's targets, the attacker a melee hit's
         * zones retaliated against, a Cleaving step's target, and each holder a turn's effects, zones or
         * Legendary Actions damaged. Every damaged holder has one.
         */
        repeatSaves: {
          damagerActorId: string | null
          discovered: ReadonlyMap<string, readonly ActiveRuleEffectRecord[]>
        }
        resume?: never
      }
    | {
        repeatSaves?: never
        /** A resumed chain never re-plans: it reads the chain sealed on its damage-save context (D220). */
        resume: {
          snapshot: ServerKernelRuleExecutionPendingSnapshotDto
          context: NativeDamageSaveContext
          response: ResolveRuleOccurrenceInputDto
          /** The app roll Convex recorded for a `SYSTEM_ROLL` answer; null for any other answer. */
          appRoll: EncounterSettledAppRollDto | null
          /** Set when the response answers the d20 window that follows the save's roll (D168). */
          window?: {
            context: EncounterD20WindowPendingContextDto
            continuation: ServerRuleExecutionContinuationDto
          }
          /** Set when the response answers what the failed save was offered: its creature as it is now. */
          heldTarget?: MovementTarget<PreparedLiveCharacterSheet>
          /** The user whose answer it is, who spends the use it takes. */
          userId: string
        }
      }
  )
) {
  const state = input.state
  let projection = {
    actors: input.settlement.actors,
    projectedTargets: input.settlement.projectedTargets,
    activeEffectsByActorId: input.settlement.activeEffectsByActorId,
    maintenanceOwners: input.settlement.maintenanceOwners
  }
  const settled: Array<{
    result: ReturnType<typeof completeNativeConcentrationResult>
    commandId: string
    fingerprint: string
    correlationId: string
    definitionId: string
    factsChecksum: string
  }> = []
  // A lost Concentration, or an effect a made repeat save released (D23): the commit advances the Run.
  let mutated = false
  const concentrationEnds: Array<{
    ownerActorId: string
    maintainedStateId: string
    reason: NonNullable<Awaited<ReturnType<typeof encounterConcentrationEndReason>>>
    cleanup: Awaited<ReturnType<typeof loseConcentration>>
  }> = []
  // Grants their holder's incapacitation ends (D95), found by the same detection as Concentration.
  const endedGrants: ActiveRuleEffectRecord[] = []
  let pending: ServerKernelRuleExecutionPendingSnapshotDto | null = null
  // What the answered save waits on next: the d20 window its roll opened (D168), or its creature's
  // choice once it failed. The same occurrence pends on it.
  const answeredPause: { snapshot: ServerKernelRuleExecutionPendingSnapshotDto | null } = {
    snapshot: null
  }
  let resumed: {
    result: ReturnType<typeof completeNativeConcentrationResult>
    selectedNatural: number
  } | null = null
  if (input.resume && (!input.applications.length || input.state.automationMode === 'MANUAL'))
    throw new Error('The concentration response is unavailable.')
  // A MANUAL Run keeps its Concentration slots: nothing is rolled or ended automatically.
  if (input.state.automationMode === 'MANUAL')
    return {
      ...projection,
      completed: [],
      concentrationEnds,
      endedGrants,
      pending,
      answeredPause: answeredPause.snapshot,
      resumed,
      nextState: state
    }

  const { capture } = input
  const slots = new Map<string, EncounterMaintainedEffectStateRecord[]>()
  const definitions = new Map<
    string,
    Extract<LiveSessionEncounterRulesResponse, { kind: 'DEFINITION' }>['definition']
  >()
  let vocabulary:
    | Extract<LiveSessionEncounterRulesResponse, { kind: 'SYSTEM_VOCABULARY' }>['snapshot']
    | undefined
  const maintenanceDefinitionId = requireInstalledConcentrationMaintenanceDefinitionId(
    state.gameSystemId
  )
  /** Every Concentration the actor holds after the parent action, in casting order. */
  const replacedId =
    input.settlement.replacedMaintainedStateId ??
    input.settlement.maintenanceTransition?.priorState?.id
  async function heldFor(targetActorId: string) {
    if (!slots.has(targetActorId)) {
      const response = await capture({
        kind: 'MAINTENANCE_STATES',
        actorId: targetActorId,
        definitionId: maintenanceDefinitionId
      })
      if (response.kind !== 'MAINTENANCE_STATES')
        throw new Error('Concentration slot is unavailable.')
      const created = input.settlement.maintainedState
      const stored = response.states.filter(({ id }) => id !== replacedId && id !== created?.id)
      slots.set(
        targetActorId,
        created?.ownerActorId === targetActorId &&
          created.maintenanceDefinitionId === maintenanceDefinitionId
          ? [...stored, created]
          : stored
      )
    }
    return slots.get(targetActorId)!
  }
  async function readDefinition(definitionId: string) {
    if (!definitions.has(definitionId)) {
      const response = await capture({ kind: 'DEFINITION', definitionId })
      if (response.kind !== 'DEFINITION')
        throw new Error('Concentration definition is unavailable.')
      definitions.set(definitionId, response.definition)
    }
    return definitions.get(definitionId)!
  }
  /** The actor's Concentrations as a check sees them, in casting order. */
  async function currentStates(targetActorId: string) {
    const loaded = await Promise.all(
      (await heldFor(targetActorId)).map((maintained) =>
        prepareEncounterConcentrationState({
          state,
          targetActorId,
          maintained,
          loadTarget: () => projection.projectedTargets.get(targetActorId),
          readDefinition,
          readVocabulary
        })
      )
    )
    return loaded.filter((entry) => entry !== null)
  }
  async function readVocabulary() {
    if (!vocabulary) {
      const response = await capture({ kind: 'SYSTEM_VOCABULARY' })
      if (response.kind !== 'SYSTEM_VOCABULARY')
        throw new Error('Concentration vocabulary is unavailable.')
      vocabulary = response.snapshot
    }
    return vocabulary
  }

  /** Drops one Concentration slot and its dependents from the projection; the receipt cleanup it returns is persisted as a lost check or a CONCENTRATION_END. */
  async function loseConcentration(maintained: EncounterMaintainedEffectStateRecord) {
    const created = input.settlement.maintainedState?.id === maintained.id
    const slot = created
      ? {
          state: maintained,
          dependents: input.settlement.createdEffects.filter(
            (effect) => effect.maintainedEffectStateId === maintained.id
          ),
          zoneIds: []
        }
      : await readNativeLiveMaintenanceSlot({
          encounterId: input.state.id,
          actorId: maintained.ownerActorId,
          definitionId: maintained.maintenanceDefinitionId,
          stateId: maintained.id,
          capture
        })
    if (!slot.state || checksumCanonicalJson(slot.state) !== checksumCanonicalJson(maintained))
      throw new Error('The concentration state changed before cleanup.')
    const captured = created
      ? []
      : (
          await readNativeLiveMaintenanceOwners({
            gameSystemId: input.state.gameSystemId,
            actors: projection.actors,
            activeEffectsByActorId: projection.activeEffectsByActorId,
            removed: slot.dependents,
            slot: {
              actorId: maintained.ownerActorId,
              definitionId: slot.state.maintenanceDefinitionId,
              stateId: slot.state.id
            },
            capture
          })
        ).owners
    const owners: NativeLiveMaintenanceOwner[] = []
    const uniqueOwners = new Map(
      slot.dependents.map((effect) => [checksumCanonicalJson(effect.owner), effect.owner])
    )
    for (const [key, owner] of uniqueOwners) {
      const prior =
        projection.maintenanceOwners.find((entry) => checksumCanonicalJson(entry.owner) === key) ??
        captured.find((entry) => checksumCanonicalJson(entry.owner) === key)
      const target = [...projection.projectedTargets.values()].find((value) =>
        owner.kind === 'CHARACTER'
          ? value.actor.kind === 'CHARACTER' && value.actor.sourceId === owner.characterId
          : value.actor.id === owner.targetActorId
      )
      const actor = projection.actors.find((value) =>
        owner.kind === 'CHARACTER'
          ? value.kind === 'CHARACTER' && value.sourceId === owner.characterId
          : value.id === owner.targetActorId
      )
      const effects = actor ? projection.activeEffectsByActorId.get(actor.id) : prior?.effects
      if (!effects) throw new Error('Concentration effect owner is unavailable.')
      const row = target?.characterFacts?.active ?? prior?.character ?? null
      if (owner.kind === 'CHARACTER' && (!row || row.id !== owner.characterId))
        throw new Error('Concentration Character owner is unavailable.')
      owners.push({ owner, effects: [...effects], character: row })
    }
    const characterVersions = owners
      .flatMap((owner) =>
        owner.character
          ? [
              {
                characterId: owner.character.id,
                beforeStreamVersion: owner.character.play.streamVersion
              }
            ]
          : []
      )
      .sort((left, right) => left.characterId.localeCompare(right.characterId))
    const reconciled = projectNativeLiveMaintenanceOwners({
      ...projection,
      maintenance: { owners, removed: slot.dependents, characterVersions },
      createdEffects: [],
      campaignId: input.state.campaignId,
      gameSystemId: input.state.gameSystemId,
      occurredAt: input.occurredAt
    })
    const retainedOwners = new Map(
      projection.maintenanceOwners.map((owner) => [checksumCanonicalJson(owner.owner), owner])
    )
    for (const owner of reconciled.maintenanceOwners)
      retainedOwners.set(checksumCanonicalJson(owner.owner), owner)
    projection = {
      ...reconciled,
      maintenanceOwners: [...retainedOwners.values()]
    }
    slots.set(
      maintained.ownerActorId,
      (slots.get(maintained.ownerActorId) ?? []).filter(({ id }) => id !== maintained.id)
    )
    return {
      maintainedStateId: slot.state.id,
      removedDependentEffectIds: slot.dependents.map((effect) => effect.id),
      removedZoneIds: slot.zoneIds,
      characterOwnerTransitions: characterVersions.map((entry) => ({
        ...entry,
        afterStreamVersion: entry.beforeStreamVersion + 1
      }))
    }
  }

  if (!input.resume) {
    const definitionSource = {
      requireCurrent: async (definitionId: string) => {
        const definition = await readDefinition(definitionId)
        if (!definition) throw new Error('Concentration capability definition is unavailable.')
        return definition
      }
    }
    const heldTargets = [...projection.projectedTargets.values()].sort((left, right) =>
      left.actor.id.localeCompare(right.actor.id)
    )
    // Why each changed actor can no longer act, for the grants it applied to others.
    const sourceReasons = new Map<
      string,
      Awaited<ReturnType<typeof encounterConcentrationEndReason>>
    >()
    for (const target of heldTargets) {
      const actor = projection.actors.find((value) => value.id === target.actor.id)
      if (!actor) throw new Error('Concentration actor is unavailable.')
      const held = await heldFor(actor.id)
      const stateBound = stateBoundGrants(target.activeEffects)
      const sourcesGrants = [...projection.activeEffectsByActorId.values()].some((effects) =>
        sourceBoundGrants(effects).some(
          ({ definition }) =>
            definition.origin.kind === 'ENCOUNTER' && definition.origin.sourceActorId === actor.id
        )
      )
      if (!held.length && !stateBound.length && !sourcesGrants) continue
      const reason = await encounterConcentrationEndReason({
        actor,
        deadCharacterIds: deadCharacterIdsOfTargets([target]),
        conditionIds: target.state.conditions,
        activeEffects: target.activeEffects,
        gameSystemId: state.gameSystemId,
        definitions: definitionSource
      })
      // Incapacitation or defeat ends every Concentration the holder keeps, with no check (D95).
      if (reason)
        for (const maintained of held)
          concentrationEnds.push({
            ownerActorId: actor.id,
            maintainedStateId: maintained.id,
            reason,
            cleanup: await loseConcentration(maintained)
          })
      sourceReasons.set(actor.id, reason)
      endedGrants.push(
        ...grantsEndedByHolderState(stateBound, {
          reason,
          conditionIds: target.state.conditions,
          itemInstanceIdsOnActor: encounterItemInstanceIdsOnActor(
            target.actor,
            target.characterFacts?.character.state.equipment.equipped
          )
        })
      )
    }
    // Grants on other actors end with their source, in the same commit as its incapacitation.
    const endedIds = new Set(endedGrants.map(({ id }) => id))
    for (const effects of projection.activeEffectsByActorId.values())
      for (const grant of grantsEndedBySourceState(effects, sourceReasons))
        if (!endedIds.has(grant.id)) endedGrants.push(grant)
  }
  if (!input.applications.length)
    return {
      ...projection,
      completed: [],
      concentrationEnds,
      endedGrants,
      pending,
      answeredPause: answeredPause.snapshot,
      resumed,
      nextState: state
    }

  // Who dealt the damage when its chain can hold effect repeat and massive-damage saves; a resumed
  // chain keeps its own.
  const repeatSaveDamager = input.resume
    ? input.resume.context.repeatSaveDamagerActorId
    : input.repeatSaves.damagerActorId
  const dispositions = new Map(projection.actors.map(({ id, disposition }) => [id, disposition]))
  const massiveRule = encounterMassiveDamageRule(state)
  const envelope = checksumRuleDocument(input.applications)
  let remaining: DamageSaveApplicationDto[]
  if (input.resume) {
    if (envelope !== input.resume.context.finalizedDamageEnvelopeChecksum)
      throw new Error('The concentration damage does not match its finalized parent receipt.')
    // A resumed chain reads the pre-command discovery sealed on its context (D220): the answered
    // check, then the tail sealed at its pause. This projection already holds what the chain's
    // earlier saves changed, so it is never re-planned from.
    remaining = [
      damageSaveContextBoundApplication(input.resume.context),
      ...input.resume.context.remaining
    ]
  } else {
    const bindings = new Map<string, { id: string; createdAt: string }[]>()
    const targetActorIds = new Set(input.applications.map((entry) => entry.targetActorId))
    for (const targetActorId of targetActorIds) {
      const loaded = await currentStates(targetActorId)
      if (loaded.length)
        bindings.set(
          targetActorId,
          loaded.map(({ maintained }) => ({ id: maintained.id, createdAt: maintained.createdAt }))
        )
    }
    const { repeatSaves } = input
    const holders = new Map(
      [...targetActorIds].map((actorId) => {
        const actor = projection.actors.find(({ id }) => id === actorId)
        const target = projection.projectedTargets.get(actorId)
        const settled = projection.activeEffectsByActorId.get(actorId) ?? []
        const discovered = repeatSaves.discovered.get(actorId)
        if (!discovered) throw new Error('A damaged holder has no damaged discovery.')
        return [
          actorId,
          {
            defeated:
              !actor ||
              isEncounterActorDefeated(actor, deadCharacterIdsOfTargets(target ? [target] : [])),
            repeatSaveEffects: discovered.filter(({ id }) =>
              settled.some((effect) => effect.id === id)
            ),
            maximumHitPoints: target?.effectiveMaximumHitPoints ?? 0
          }
        ] as const
      })
    )
    remaining = planDamageSaveChain({
      gameSystemId: state.gameSystemId,
      applications: input.applications,
      maintainedStates: bindings,
      damagerActorId: repeatSaveDamager ?? null,
      dispositions,
      effectSaves: { massiveRule, holders }
    })
  }
  // A chain that held effect or massive-damage saves at its first plan keeps their damager on every
  // later context, even once those saves are settled or dropped.
  const chainHasEffects = input.resume
    ? repeatSaveDamager !== undefined
    : remaining.some((entry) => !isMaintainedDamageApplication(entry))
  let correlationId = input.parentOccurrenceId
  const spentDiceIds = new Set<string>()

  /**
   * A target as this chain's saves see it: the dice an earlier check of the batch spent (D156) are
   * gone, and the dice it holds for after a d20 widen its save (D168).
   */
  function chainTarget<
    TTarget extends {
      activeEffects: readonly ActiveRuleEffectRecord[]
      targetDerivedFacts: Record<string, unknown>
    }
  >(target: TTarget): TTarget {
    const effects = target.activeEffects.filter(({ id }) => !spentDiceIds.has(id))
    const afterRoll = encounterSavingThrowAfterRollDice(state.gameSystemId, effects)
    return {
      ...target,
      targetDerivedFacts: {
        ...target.targetDerivedFacts,
        ...(spentDiceIds.size
          ? { savingThrowAddedDice: encounterSavingThrowAddedDice(state.gameSystemId, effects) }
          : {}),
        ...(Object.keys(afterRoll).length ? { savingThrowAfterRollDice: afterRoll } : {})
      }
    }
  }

  /**
   * Sees one roller-answered save through its d20 window (D168). A holder of an after-roll die rolls
   * its d20 first and pends on the window; the window's answer settles the roll the save resumes
   * with. A save with no held die is settled directly.
   */
  async function seeSaveD20(site: {
    occurrenceId: string
    context: NativeDamageSaveContext
    save: Parameters<typeof damageSaveRolledD20>[0]['save'] &
      Parameters<typeof rollDamageSaveD20>[0]['save']
    abilityDefinitionId: string
    effects: readonly ActiveRuleEffectRecord[]
    continuation: ServerRuleExecutionContinuationDto
    resume: NonNullable<typeof input.resume> | undefined
    refusal: string
  }): Promise<
    | { kind: 'DIRECT' }
    | { kind: 'OPENED' }
    | { kind: 'SETTLED'; window: { requestId: string; roll: EncounterD20Roll } }
  > {
    const { resume, continuation } = site
    const random = input.random ?? nextRollInt
    const held = resume?.snapshot.heldDamageSave
    if (held) {
      const dieEffectId = heldDamageSaveDieEffectId(held)
      if (dieEffectId !== null) spendHeldDie(site.effects, dieEffectId)
      return {
        kind: 'SETTLED',
        window: {
          requestId: continuation.request.requestId,
          roll: damageSaveWindowRoll(held.d20)
        }
      }
    }
    if (resume?.window) {
      const settled = await settleEncounterD20Window({
        runtime: input.runtime,
        window: resume.window.context.pause.payload,
        continuation: resume.window.continuation,
        selection: encounterD20WindowSelection(resume.response.resolution),
        random
      })
      if (settled.option) spendHeldDie(site.effects, settled.option.effectId)
      return {
        kind: 'SETTLED',
        window: {
          requestId: continuation.request.requestId,
          roll: damageSaveWindowRoll(settled.d20)
        }
      }
    }
    if (!holdsSaveDice(site.effects, site.abilityDefinitionId)) return { kind: 'DIRECT' }
    if (!resume) throw new Error('A save with a held die waits for its roller.')
    const roll = rollDamageSaveD20({
      gameSystemId: state.gameSystemId,
      random,
      save: site.save,
      continuation,
      resolution: bindEncounterD20Evidence({
        response: { resolution: resume.response.resolution, appRoll: resume.appRoll },
        autoRollRequestId: continuation.request.requestId,
        refusal: site.refusal
      }),
      expectedOccurrenceId: site.occurrenceId,
      refusal: site.refusal
    })
    const opened = await openEncounterD20Window({
      runtime: input.runtime,
      occurrenceId: site.occurrenceId,
      gameSystemId: state.gameSystemId,
      source: { kind: 'DAMAGE_SAVE_CHECK', context: site.context },
      command: damageSaveWindowCommand(site.occurrenceId, site.context),
      rolled: {
        continuation,
        initialFactsChecksum: checksumRuleDocument(continuation.facts),
        d20: damageSaveRolledD20({
          requestId: continuation.request.requestId,
          save: site.save,
          roll
        })
      },
      appRollId: resume.appRoll?.rollId ?? null,
      heldDice: heldSaveDice(site.effects, site.abilityDefinitionId),
      optionalCombatSnapshotChecksum: state.optionalCombatSnapshotChecksum
    })
    answeredPause.snapshot = opened.snapshot
    return { kind: 'OPENED' }
  }

  /** Ends the effect whose die a d20 window added to the answered save. */
  function spendHeldDie(effects: readonly ActiveRuleEffectRecord[], effectId: string) {
    const spent = effects.find(({ id }) => id === effectId)
    if (!spent) throw new Error('The d20 window die is no longer held.')
    spentDiceIds.add(spent.id)
    endedGrants.push(spent)
  }

  const discoverFailedSave = effectFailedSaveDiscovery({
    encounter: state,
    definitions: {
      requireCurrent: async (definitionId) => {
        const definition = await readDefinition(definitionId)
        if (!definition) throw new Error('The failed-save choice definition is unavailable.')
        return definition
      }
    },
    loadLive: async (actorId) =>
      (resumed === null ? input.resume?.heldTarget : undefined) ??
      projection.projectedTargets.get(actorId),
    poolLabels: targetPoolLabels
  })

  /**
   * A save that failed its roll: held while its creature may turn it into a success, or as it answered
   * that offer, with the use it took spent in the projection. Nothing when it has nothing to offer.
   */
  async function settleFailedSave(site: {
    occurrenceId: string
    context: NativeDamageSaveContext
    save: Parameters<typeof damageSaveRolledD20>[0]['save']
    target: NonNullable<ReturnType<typeof projection.projectedTargets.get>>
    definition: ActiveRuleEffectRecord['definition'] | null
    roll: EncounterD20Roll
    continuation: ServerRuleExecutionContinuationDto
    resume: NonNullable<typeof input.resume> | undefined
  }): Promise<'HELD' | DamageSaveFailedSaveChoiceDto | undefined> {
    const { continuation, occurrenceId, resume, target } = site
    const held = resume?.snapshot.heldDamageSave
    const candidate = await discoverFailedSave({
      target,
      definition: site.definition,
      spent: [],
      answering: held !== undefined
    })
    if (resume && held) {
      const { resolution } = resume.response
      if (
        !candidate ||
        !resume.heldTarget ||
        (resolution.kind !== 'DECLINE' && resolution.kind !== 'OPTION')
      )
        throw new Error('The failed-save choice evidence is stale.')
      const decision = await decideOfferedSave({
        runtime: input.runtime,
        occurrenceId,
        pin: held.pin,
        candidate,
        selection: resolution
      })
      const use = decision.spend
        ? spendFailedDamageSaveUse({
            encounter: state,
            userId: resume.userId,
            occurrenceId,
            target: resume.heldTarget,
            spend: decision.spend,
            occurredAt: input.occurredAt
          })
        : null
      // The saves behind this one meet the creature as it is now, less the use it just took.
      const settledTarget = use?.target ?? resume.heldTarget
      if (use) mutated = true
      projection = {
        ...projection,
        actors: projection.actors.map((actor) =>
          actor.id === settledTarget.actor.id ? settledTarget.actor : actor
        ),
        projectedTargets: new Map(projection.projectedTargets).set(
          settledTarget.actor.id,
          settledTarget
        )
      }
      return { pin: held.pin, decision, spent: use?.spent ?? null }
    }
    if (!candidate) return undefined
    const snapshot = serverKernelRuleExecutionPendingSnapshotDtoSchema.parse({
      ...continuation,
      snapshotKind: 'KERNEL_EVIDENCE',
      applicationContext: site.context,
      optionalCombatSnapshotChecksum: state.optionalCombatSnapshotChecksum,
      heldDamageSave: {
        d20: damageSaveRolledD20({
          requestId: continuation.request.requestId,
          save: site.save,
          roll: site.roll
        }),
        pin: encounterFailedSaveChoicePin(candidate)
      }
    })
    if (resume) answeredPause.snapshot = snapshot
    else pending = snapshot
    return 'HELD'
  }

  /** The dice a holder keeps for after the d20 of a save with this ability, none yet spent. */
  function heldSaveDice(effects: readonly ActiveRuleEffectRecord[], abilityDefinitionId: string) {
    return activeAfterRollSavingThrowDice(
      effects.filter(({ id }) => !spentDiceIds.has(id)),
      abilityScoreCapabilityRegistry.require(state.gameSystemId).abilityCode(abilityDefinitionId)
    )
  }

  const holdsSaveDice = (effects: readonly ActiveRuleEffectRecord[], abilityDefinitionId: string) =>
    heldSaveDice(effects, abilityDefinitionId).length > 0

  /** Pauses for or settles one effect's repeat save, whose success ends the effect (D167). */
  async function settleEffectRepeatSave(
    item: Extract<DamageSaveApplicationDto, { activeEffectId: string }>
  ) {
    const { activeEffectId, ...application } = item
    const holder = projection.actors.find(({ id }) => id === application.targetActorId)
    const target = projection.projectedTargets.get(application.targetActorId)
    const heldEffects = projection.activeEffectsByActorId.get(application.targetActorId) ?? []
    const effect = heldEffects.find(({ id }) => id === activeEffectId)
    const trigger =
      effect &&
      damagedHitRepeatTrigger(
        effect,
        {
          damagerActorId: application.damagerActorId ?? repeatSaveDamager ?? null,
          damageTypeIds: application.damageTypeIds
        },
        dispositions
      )
    if (!holder || !target || !effect || !trigger)
      throw new Error('The repeat save effect changed before its check.')
    const unspent = chainTarget(target)
    const occurrenceId = concentrationOccurrenceId(input.parentOccurrenceId, item)
    const resume = resumed === null ? input.resume : undefined
    const sealed = resume?.context
    if (sealed && sealed.source !== 'EFFECT_REPEAT_SAVE')
      throw new Error('The repeat save occurrence is stale.')
    const effectInput = effectRepeatSaveExecutionInput({
      effect,
      target: unspent,
      occurrenceId,
      rollInfluence: trigger.rollInfluence,
      runtime: input.runtime
    })
    const started = sealed ? null : await executeTargetBoundActiveRuleEffectWithPause(effectInput)
    const paused = started && 'continuation' in started ? started : null
    if (started && !paused) throw new Error('The repeat save did not request bounded d20 evidence.')
    const d20Policy = paused?.evidencePolicy ?? sealed?.d20Policy
    const abilityId = d20Policy?.savingThrowAbilityDefinitionId
    const vocabularySnapshot = await readVocabulary()
    if (
      !d20Policy ||
      !abilityId ||
      !vocabularySnapshot ||
      !('damageTypes' in vocabularySnapshot.document)
    )
      throw new Error('The repeat save evidence policy is unavailable.')
    const context = createEffectRepeatSaveContext({
      effect,
      target: unspent,
      systemVocabularySnapshot: {
        id: vocabularySnapshot.snapshotId,
        version: vocabularySnapshot.snapshotVersion,
        checksum: vocabularySnapshot.checksum
      },
      damageTypes: vocabularySnapshot.document.damageTypes,
      d20Policy,
      rollInfluence: trigger.rollInfluence,
      parentOccurrenceId: input.parentOccurrenceId,
      parentCommandFingerprint: input.parentCommandFingerprint,
      application,
      remaining,
      finalizedDamageEnvelopeChecksum: envelope,
      sourceLabels: input.sourceLabels,
      damagerActorId: repeatSaveDamager ?? null
    })
    if (
      paused &&
      (!input.autoRollByActorId[application.targetActorId] ||
        holdsSaveDice(unspent.activeEffects, abilityId))
    ) {
      pending = serverKernelRuleExecutionPendingSnapshotDtoSchema.parse({
        ...paused.continuation,
        snapshotKind: 'KERNEL_EVIDENCE',
        applicationContext: context,
        optionalCombatSnapshotChecksum: input.state.optionalCombatSnapshotChecksum
      })
      return 'PAUSED' as const
    }
    const continuation = (() => {
      if (resume) {
        const sealedContext = resume.snapshot.applicationContext
        const stored = damageSaveContinuation(resume.snapshot)
        if (
          checksumRuleDocument(sealedContext) !== checksumRuleDocument(resume.context) ||
          checksumRuleDocument(context) !== checksumRuleDocument(resume.context) ||
          stored.occurrenceId !== occurrenceId
        )
          throw new Error('The repeat save occurrence is stale.')
        verifyTargetBoundActiveRuleEffectContinuation({
          ...effectInput,
          continuation: stored,
          expectedEvidencePolicy: d20Policy
        })
        return stored
      }
      if (!paused) throw new Error('The repeat save did not request bounded d20 evidence.')
      return paused.continuation
    })()
    const refusal = 'The repeat save evidence request is unavailable.'
    const seen = await seeSaveD20({
      occurrenceId,
      context,
      save: d20Policy,
      abilityDefinitionId: abilityId,
      effects: unspent.activeEffects,
      continuation,
      resume,
      refusal
    })
    if (seen.kind === 'OPENED') return 'PAUSED' as const
    const evidence = await evaluateEffectRepeatSaveEvidence({
      effectInput,
      context,
      continuation,
      ...(seen.kind === 'SETTLED'
        ? { window: seen.window }
        : {
            resolution: bindEncounterD20Evidence({
              response: resume
                ? { resolution: resume.response.resolution, appRoll: resume.appRoll }
                : null,
              autoRollRequestId: continuation.request.requestId,
              refusal
            })
          }),
      expectedOccurrenceId: occurrenceId,
      random: input.random ?? nextRollInt
    })
    const failedSaveChoice = effectRepeatSaveMade(evidence)
      ? undefined
      : await settleFailedSave({
          occurrenceId,
          context,
          save: d20Policy,
          target: unspent,
          definition: effect.definition,
          roll: damageSaveWindowRoll(evidence.d20),
          continuation,
          resume
        })
    if (failedSaveChoice === 'HELD') return 'PAUSED' as const
    for (const die of savingThrowSpentEffects(
      unspent.activeEffects,
      abilityScoreCapabilityRegistry.require(state.gameSystemId).abilityCode(abilityId)
    )) {
      spentDiceIds.add(die.id)
      endedGrants.push(die)
    }
    const made = effectRepeatSaveMade(evidence, failedSaveChoice)
    const result = completeEffectRepeatSaveResult({
      context,
      continuation,
      evidence,
      failedSaveChoice,
      removedConditionIds: made ? encounterEscapeEndedConditionIds(heldEffects, effect.id) : null,
      occurrenceVersion: resume ? resume.response.expectedOccurrenceVersion + 1 : 1,
      initialFactsChecksum: checksumRuleDocument(continuation.facts)
    })
    if (made) {
      mutated = true
      const remainingEffects = heldEffects.filter(({ id }) => id !== effect.id)
      projection = {
        ...projection,
        actors: encounterActorsAfterEscape({
          encounterId: state.id,
          actors: projection.actors,
          holderId: holder.id,
          holderEffects: heldEffects,
          activeEffectId: effect.id
        }),
        activeEffectsByActorId: new Map(projection.activeEffectsByActorId).set(
          holder.id,
          remainingEffects
        ),
        projectedTargets: new Map(projection.projectedTargets).set(holder.id, {
          ...projection.projectedTargets.get(holder.id)!,
          activeEffects: remainingEffects
        })
      }
      remaining = damageSaveApplicationsAfterRelease(remaining, effect.id)
    }
    if (resume) resumed = { result, selectedNatural: evidence.d20.selectedNatural }
    else
      settled.push({
        result,
        commandId: concentrationCommandId(occurrenceId),
        correlationId,
        fingerprint: checksumRuleDocument({
          parentOccurrenceId: input.parentOccurrenceId,
          application,
          contextChecksum: context.contextChecksum
        }),
        definitionId: effect.definition.frozenGraph.source.definitionId,
        factsChecksum: checksumRuleDocument(continuation.facts)
      })
    correlationId = occurrenceId
    return 'SETTLED' as const
  }

  /**
   * Pauses for or settles one massive-damage save (ATTACK-16) against the rule's own save graph. It
   * records its outcome and changes nothing else.
   */
  async function settleMassiveDamageSave(
    item: Extract<DamageSaveApplicationDto, { optionalCombatDefinitionId: string }>
  ) {
    const { optionalCombatDefinitionId, ...application } = item
    const target = projection.projectedTargets.get(application.targetActorId)
    if (!massiveRule || massiveRule.pin.definitionId !== optionalCombatDefinitionId || !target)
      throw new Error('The massive-damage rule changed before its save.')
    const unspent = chainTarget(target)
    const vocabularySnapshot = await readVocabulary()
    if (!('damageTypes' in vocabularySnapshot.document))
      throw new Error('The massive-damage save vocabulary is unavailable.')
    const { context, facts } = createMassiveDamageSaveContext({
      gameSystemId: state.gameSystemId,
      rule: massiveRule,
      target: unspent,
      maximumHitPoints: target.effectiveMaximumHitPoints,
      systemVocabularySnapshot: {
        id: vocabularySnapshot.snapshotId,
        version: vocabularySnapshot.snapshotVersion,
        checksum: vocabularySnapshot.checksum
      },
      damageTypes: vocabularySnapshot.document.damageTypes,
      parentOccurrenceId: input.parentOccurrenceId,
      parentCommandFingerprint: input.parentCommandFingerprint,
      application,
      remaining,
      finalizedDamageEnvelopeChecksum: envelope,
      sourceLabels: input.sourceLabels,
      damagerActorId: repeatSaveDamager ?? null
    })
    const { published } = massiveRule
    const occurrenceId = concentrationOccurrenceId(input.parentOccurrenceId, item)
    const resume = resumed === null ? input.resume : undefined
    if (resume && resume.context.source !== 'MASSIVE_DAMAGE')
      throw new Error('The massive-damage save occurrence is stale.')
    const started = resume
      ? null
      : await input.runtime.executeResolved({
          command: { definitionId: published.id, occurrenceId, facts },
          published
        })
    if (started && started.status !== 'PAUSED')
      throw new Error('The massive-damage save did not request bounded d20 evidence.')
    if (
      started &&
      (!input.autoRollByActorId[application.targetActorId] ||
        holdsSaveDice(unspent.activeEffects, context.save.savingThrowAbilityDefinitionId))
    ) {
      pending = serverKernelRuleExecutionPendingSnapshotDtoSchema.parse({
        ...started.continuation,
        snapshotKind: 'KERNEL_EVIDENCE',
        applicationContext: context,
        optionalCombatSnapshotChecksum: input.state.optionalCombatSnapshotChecksum
      })
      return 'PAUSED' as const
    }
    const continuation = (() => {
      if (resume) {
        const sealed = resume.snapshot.applicationContext
        const stored = damageSaveContinuation(resume.snapshot)
        if (
          checksumRuleDocument(sealed) !== checksumRuleDocument(resume.context) ||
          checksumRuleDocument(context) !== checksumRuleDocument(resume.context) ||
          stored.graph.source.definitionId !== published.id ||
          stored.graph.source.checksum !== published.checksum ||
          checksumRuleDocument(stored.facts) !== checksumRuleDocument(facts) ||
          stored.occurrenceId !== occurrenceId
        )
          throw new Error('The massive-damage save occurrence is stale.')
        return stored
      }
      if (!started) throw new Error('The massive-damage save did not request bounded d20 evidence.')
      return started.continuation
    })()
    const refusal = 'The massive-damage save request is unavailable.'
    const seen = await seeSaveD20({
      occurrenceId,
      context,
      save: context.save,
      abilityDefinitionId: context.save.savingThrowAbilityDefinitionId,
      effects: unspent.activeEffects,
      continuation,
      resume,
      refusal
    })
    if (seen.kind === 'OPENED') return 'PAUSED' as const
    const evidence = await evaluateMassiveDamageSaveEvidence({
      gameSystemId: state.gameSystemId,
      runtime: input.runtime,
      random: input.random ?? nextRollInt,
      context,
      rule: massiveRule,
      continuation,
      ...(seen.kind === 'SETTLED'
        ? { window: seen.window }
        : {
            resolution: bindEncounterD20Evidence({
              response: resume
                ? { resolution: resume.response.resolution, appRoll: resume.appRoll }
                : null,
              autoRollRequestId: continuation.request.requestId,
              refusal
            })
          }),
      expectedOccurrenceId: occurrenceId
    })
    const failedSaveChoice = evidence.failed
      ? await settleFailedSave({
          occurrenceId,
          context,
          save: context.save,
          target: unspent,
          definition: null,
          roll: { ...evidence, natural: evidence.selectedNatural },
          continuation,
          resume
        })
      : undefined
    if (failedSaveChoice === 'HELD') return 'PAUSED' as const
    for (const die of savingThrowSpentEffects(
      unspent.activeEffects,
      abilityScoreCapabilityRegistry
        .require(state.gameSystemId)
        .abilityCode(context.save.savingThrowAbilityDefinitionId)
    )) {
      spentDiceIds.add(die.id)
      endedGrants.push(die)
    }
    const result = completeMassiveDamageSaveResult({
      context,
      continuation,
      evidence,
      failedSaveChoice,
      occurrenceVersion: resume ? resume.response.expectedOccurrenceVersion + 1 : 1,
      initialFactsChecksum: checksumRuleDocument(facts)
    })
    if (resume) resumed = { result, selectedNatural: evidence.selectedNatural }
    else
      settled.push({
        result,
        commandId: concentrationCommandId(occurrenceId),
        correlationId,
        fingerprint: checksumRuleDocument({
          parentOccurrenceId: input.parentOccurrenceId,
          application,
          contextChecksum: context.contextChecksum
        }),
        definitionId: published.id,
        factsChecksum: checksumRuleDocument(facts)
      })
    correlationId = occurrenceId
    return 'SETTLED' as const
  }

  while (remaining.length) {
    const item = remaining[0]!
    remaining = remaining.slice(1)
    if ('activeEffectId' in item) {
      if ((await settleEffectRepeatSave(item)) === 'PAUSED') break
      continue
    }
    if ('optionalCombatDefinitionId' in item) {
      if ((await settleMassiveDamageSave(item)) === 'PAUSED') break
      continue
    }
    const application = unboundDamageSaveApplication(item)
    const { maintainedStateId } = item
    const held = await currentStates(application.targetActorId)
    const loaded = held.find(({ maintained }) => maintained.id === maintainedStateId)
    if (!loaded) throw new Error('The concentration state changed before its check.')
    const unspent = { ...loaded, target: chainTarget(loaded.target) }
    const { context, facts } = createNativeConcentrationContext({
      gameSystemId: state.gameSystemId,
      current: unspent,
      heldCount: held.length,
      parentOccurrenceId: input.parentOccurrenceId,
      parentCommandFingerprint: input.parentCommandFingerprint,
      application,
      remaining,
      finalizedDamageEnvelopeChecksum: envelope,
      sourceLabels: input.sourceLabels,
      repeatSaveDamagerActorId: chainHasEffects ? repeatSaveDamager : undefined
    })
    const occurrenceId = concentrationOccurrenceId(input.parentOccurrenceId, item)
    const resume = resumed === null ? input.resume : undefined
    const isResumed = resume !== undefined
    const started = isResumed
      ? null
      : await input.runtime.executeResolved({
          command: { definitionId: loaded.published.id, occurrenceId, facts },
          published: loaded.published
        })
    if (started && started.status !== 'PAUSED')
      throw new Error('Concentration did not request bounded d20 evidence.')
    if (
      started &&
      (!input.autoRollByActorId[context.application.targetActorId] ||
        holdsSaveDice(unspent.target.activeEffects, context.save.savingThrowAbilityDefinitionId))
    ) {
      pending = serverKernelRuleExecutionPendingSnapshotDtoSchema.parse({
        ...started.continuation,
        snapshotKind: 'KERNEL_EVIDENCE',
        applicationContext: context,
        optionalCombatSnapshotChecksum: input.state.optionalCombatSnapshotChecksum
      })
      break
    }
    const continuation = (() => {
      if (resume) {
        const sealed = resume.snapshot.applicationContext
        const stored = damageSaveContinuation(resume.snapshot)
        if (
          checksumRuleDocument(sealed) !== checksumRuleDocument(resume.context) ||
          checksumRuleDocument(context) !== checksumRuleDocument(resume.context) ||
          stored.graph.source.definitionId !== loaded.published.id ||
          stored.graph.source.checksum !== loaded.published.checksum ||
          checksumRuleDocument(stored.facts) !== checksumRuleDocument(facts) ||
          stored.occurrenceId !== occurrenceId
        )
          throw new Error('The concentration occurrence is stale.')
        return stored
      }
      if (!started) throw new Error('Concentration did not request bounded d20 evidence.')
      return started.continuation
    })()
    const refusal = 'The concentration evidence request is unavailable.'
    const seen = await seeSaveD20({
      occurrenceId,
      context,
      save: context.save,
      abilityDefinitionId: context.save.savingThrowAbilityDefinitionId,
      effects: unspent.target.activeEffects,
      continuation,
      resume,
      refusal
    })
    if (seen.kind === 'OPENED') break
    const evidence = await evaluateNativeConcentrationEvidence({
      gameSystemId: loaded.published.gameSystemId,
      context,
      continuation,
      ...(seen.kind === 'SETTLED'
        ? { window: seen.window }
        : {
            resolution: bindEncounterD20Evidence({
              response: resume
                ? { resolution: resume.response.resolution, appRoll: resume.appRoll }
                : null,
              autoRollRequestId: continuation.request.requestId,
              refusal
            })
          }),
      expectedOccurrenceId: occurrenceId,
      runtime: input.runtime,
      random: input.random ?? nextRollInt
    })
    const failedSaveChoice = evidence.failed
      ? await settleFailedSave({
          occurrenceId,
          context,
          save: context.save,
          target: unspent.target,
          definition: null,
          roll: { ...evidence, natural: evidence.selectedNatural },
          continuation,
          resume
        })
      : undefined
    if (failedSaveChoice === 'HELD') break
    const failed = evidence.failed && failedSaveChoice?.decision.selection !== 'USE'
    if (failed) mutated = true
    for (const die of savingThrowSpentEffects(
      unspent.target.activeEffects,
      abilityScoreCapabilityRegistry
        .require(state.gameSystemId)
        .abilityCode(context.save.savingThrowAbilityDefinitionId)
    )) {
      spentDiceIds.add(die.id)
      endedGrants.push(die)
    }
    const cleanup = failed ? await loseConcentration(loaded.maintained) : null
    const result = completeNativeConcentrationResult({
      context,
      continuation,
      ...evidence,
      failed,
      failedSaveChoice,
      cleanup,
      occurrenceVersion: resume ? resume.response.expectedOccurrenceVersion + 1 : 1,
      initialFactsChecksum: checksumRuleDocument(facts)
    })
    if (isResumed)
      resumed = {
        result,
        selectedNatural: evidence.selectedNatural
      }
    else
      settled.push({
        result,
        commandId: concentrationCommandId(occurrenceId),
        correlationId,
        fingerprint: checksumRuleDocument({
          parentOccurrenceId: input.parentOccurrenceId,
          application,
          contextChecksum: context.contextChecksum
        }),
        definitionId: loaded.published.id,
        factsChecksum: checksumRuleDocument(facts)
      })
    correlationId = occurrenceId
    if (cleanup) remaining = damageSaveApplicationsAfterConcentrationEnd(remaining, cleanup)
  }
  // A response commit advances the Encounter once when any check it settled failed (D23); a
  // parent's own commit owns its version.
  const nextState =
    input.resume && mutated
      ? encounterRunStateSchema.parse({
          ...state,
          version: state.version + 1,
          updatedAt: input.occurredAt
        })
      : state
  const completed = settled.map(({ definitionId, factsChecksum, ...check }) => ({
    ...check,
    metadata: serverRuleExecutionReceiptCommandMetadataDtoSchema.parse({
      schemaVersion: 1,
      transition: 'START',
      definitionId,
      expectedAggregateVersion: nextState.version,
      factsChecksum,
      optionalCombatSnapshotChecksum: state.optionalCombatSnapshotChecksum
    })
  }))
  return {
    ...projection,
    completed,
    concentrationEnds,
    endedGrants,
    pending,
    answeredPause: answeredPause.snapshot,
    resumed,
    nextState
  }
}

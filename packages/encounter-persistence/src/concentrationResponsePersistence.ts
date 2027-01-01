import type {
  LiveSessionEncounterConcentrationCommitInput,
  LiveSessionEncounterConcentrationPauseInput
} from '@artificer-toolkit/schema/api/liveSessionEncounterConcentration'
import type { ActionSceneRequestDto } from '@artificer-toolkit/schema/api/encounterRuleCommands'
import type { LiveSessionEncounterRulesResponse } from '@artificer-toolkit/schema/api/liveSessionEncounterRules'
import type { LiveSessionRulesRevisions } from '@artificer-toolkit/schema/api/liveSessionRulesRevisions'
import {
  encounterCommandResultDtoSchema,
  type EncounterCommandResultDto
} from '@artificer-toolkit/schema/api/encounterData'
import {
  encounterRunStateSchema,
  type EncounterRunState
} from '@artificer-toolkit/schema/projections/encounterRunState'
import { encounterStoredRunCommandSchema } from '@artificer-toolkit/schema/projections/encounterRunPersistence'
import {
  compareDamageSaveApplications,
  damageSaveApplicationsAfterConcentrationEnd,
  damageSaveApplicationsAfterRelease,
  isMaintainedDamageApplication,
  unboundDamageSaveApplication,
  type ConcentrationMaintainedDamageApplicationDto
} from '@artificer-toolkit/schema/shared/ruleExecutionConcentration'
import {
  damageSaveCheckBoundApplication,
  damageSaveCheckMutatesRun
} from '@artificer-toolkit/schema/shared/ruleExecutionDamageSaveOutputs'
import { requireDerivedD20Mode } from '@artificer-toolkit/rules-runtime/encounterD20ModeValidation'
import { d20EvidenceMatchesPins } from '@artificer-toolkit/rules-runtime/encounterD20Settlement'
import { damageSaveContinuation } from '@artificer-toolkit/rules-runtime/encounterConcentration'
import { concentrationOccurrenceId } from '@artificer-toolkit/rules-runtime/encounterConcentrationIdentity'
import {
  chosenEncounterD20WindowOption,
  damageSaveWindowCommand,
  damageSaveWindowResume,
  encounterD20WindowSelectedIndex,
  encounterD20WindowSelection
} from '@artificer-toolkit/rules-runtime/encounterD20Window'
import {
  damageSaveRollFailed,
  heldDamageSaveDieEffectId
} from '@artificer-toolkit/rules-runtime/encounterFailedDamageSave'
import { failedSaveChoiceIndex } from '@artificer-toolkit/rules-runtime/encounterFailedSaveChoice'
import {
  encounterMassiveDamageRule,
  massiveDamageRulePinned
} from '@artificer-toolkit/rules-runtime/encounterMassiveDamage'
import { turnEffectOwner } from '@artificer-toolkit/rules-runtime/encounterTurnEffectState'
import { cleavingChildOccurrenceIdentity } from '@artificer-toolkit/rules-runtime/encounterCleavingIdentity'
import { requireInstalledConcentrationMaintenanceDefinitionId } from '@artificer-toolkit/rules-runtime/platformRulesRuntime'
import { checksumCanonicalJson } from '@artificer-toolkit/shared/canonicalJson'
import { checksumRuleDocument } from '@artificer-toolkit/shared/rules'
import { addResponseChangesToRoot } from './consumedGrantPersistence.js'
import { createActiveRuleEffectStore } from './effectStore.js'
import { insertRunCommand } from './timelineEntries.js'
import { encounterReplayReceipt } from './replayReceipts.js'
import { projectNativeGm, readEncounterGmProjection } from './nativeProjection.js'
import {
  persistNativeConcentrationResult,
  insertNativeCleavingChoice
} from './actionChildPersistence.js'
import { projectNativeConcentrationPending } from './concentrationPending.js'
import { settleFailedDamageSaveSpend } from './failedSaveSpends.js'
import { concentrationTargetPinChanged } from './concentrationTargetPin.js'
import { readEffectRepeatSaveRow, releaseEffectRepeatSave } from './effectRepeatSavePersistence.js'
import { readLiveConcentrationResponseAdmission } from './liveConcentrationResponseAdmission.js'
import { presentEncounterResultForMember } from './resultPresentation.js'
import { projectNativeD20WindowPending } from './basicActionCheckPending.js'
import { writePendingSnapshot } from './pendingSnapshots.js'
import type { readEncounterMaintenanceCapture } from './maintenanceCapture.js'
import type { applyLiveConcentrationCleanup } from './concentrationCleanupPersistence.js'
import type { persistEncounterConcentrationChildren } from './concentrationChildrenPersistence.js'
import type { EncounterCharacterWriteTransaction, EncounterWritePorts } from './ports.js'

type MaintainedSlot = NonNullable<
  Awaited<ReturnType<ReturnType<typeof createActiveRuleEffectStore>['findMaintainedState']>>
>

/** Commits the admitted check, cleanup, receipt, remaining checks and next decision atomically (D23). */
export async function persistEncounterConcentrationResponse(
  ctx: EncounterCharacterWriteTransaction & {
    ports: EncounterCharacterWriteTransaction['ports'] &
      Pick<EncounterWritePorts, 'recordConcentrationCheckRoll' | 'postRulesChatMessage'>
  },
  input: LiveSessionEncounterConcentrationCommitInput,
  callbacks: {
    currentCharacterStreamVersion(state: EncounterRunState, characterId: string): Promise<number>
    readMaintenanceCapture(
      state: EncounterRunState,
      request: LiveSessionEncounterConcentrationCommitInput['maintenanceOwners'][number]
    ): ReturnType<typeof readEncounterMaintenanceCapture>
    readActionSceneInputs(
      state: EncounterRunState,
      input: ActionSceneRequestDto,
      role: 'OWNER' | 'MEMBER'
    ): Promise<Extract<LiveSessionEncounterRulesResponse, { kind: 'ACTION_SCENE' }>['context']>
    validateReadFence(
      state: EncounterRunState,
      characterIds: readonly string[],
      revisions: LiveSessionRulesRevisions
    ): Promise<void>
    /** Spends the Sheet pool a Character's choice took from. */
    applyMechanics: Parameters<typeof settleFailedDamageSaveSpend>[2]
    applyCleanup(
      input: Parameters<typeof applyLiveConcentrationCleanup>[1]
    ): ReturnType<typeof applyLiveConcentrationCleanup>
    persistConcentrationChildren(
      input: Parameters<typeof persistEncounterConcentrationChildren>[1]
    ): ReturnType<typeof persistEncounterConcentrationChildren>
  }
): Promise<EncounterCommandResultDto> {
  const admission = await readLiveConcentrationResponseAdmission(ctx, input)
  // The successful write consumed these versions; an exact retry must return before checking them.
  if (admission.kind === 'REPLAY') return admission.result
  const { state, run, campaign, membership, occurrence, pending, fingerprint, resolution } =
    admission
  const { context, continuation, snapshot, window, held } = pending
  const response = input.concentrationResponse
  const execution = input.execution
  if (execution.status !== 'COMPLETE' || execution.applicationOutputs.kind !== 'DAMAGE_SAVE_CHECK')
    throw new Error('Live Session concentration did not complete.')
  // The holder's end was settled with the damage that prompted this check (D95).
  if (input.concentrationEnds.length)
    throw new Error('Live Session concentration response carries unexpected ends.')
  const output = execution.applicationOutputs
  const failed = output.outcome === 'SAVE_FAILURE'
  // The save the roller made: the effect's frozen policy, or the holder's derived one.
  const save = context.source === 'EFFECT_REPEAT_SAVE' ? context.d20Policy : context.save
  requireDerivedD20Mode({
    gameSystemId: state.gameSystemId,
    contributors: output.d20.contributors,
    rollMode: output.d20.derivedRollMode
  })
  requireDerivedD20Mode({ gameSystemId: state.gameSystemId, ...save })
  if (
    output.source !== context.source ||
    execution.occurrenceId !== occurrence.id ||
    execution.occurrenceVersion !== occurrence.version + 1 ||
    execution.initialFactsChecksum !== checksumRuleDocument(continuation.facts) ||
    execution.evidence.source.gameSystemId !== state.gameSystemId ||
    output.occurrenceId !== occurrence.id ||
    output.parentOccurrenceId !== context.parentOccurrenceId ||
    output.contextChecksum !== context.contextChecksum ||
    checksumCanonicalJson(output.systemVocabularySnapshot) !==
      checksumCanonicalJson(context.systemVocabularySnapshot) ||
    checksumCanonicalJson(output.targetCharacter) !==
      checksumCanonicalJson(context.targetCharacter) ||
    checksumCanonicalJson(output.trigger) !== checksumCanonicalJson(context.trigger) ||
    output.savingThrowAbilityDefinitionId !== save.savingThrowAbilityDefinitionId ||
    output.d20.requestId !== continuation.request.requestId ||
    ('requestId' in resolution && !window && output.d20.requestId !== resolution.requestId) ||
    output.d20.rollMode !== save.rollMode ||
    output.d20.keep !== save.keep ||
    !d20EvidenceMatchesPins(output.d20, save) ||
    checksumCanonicalJson(output.d20.contributors) !== checksumCanonicalJson(save.contributors) ||
    (!window &&
      resolution.kind === 'ENTER_DICE' &&
      checksumCanonicalJson(resolution.rawFaces) !== checksumCanonicalJson(output.d20.rawFaces)) ||
    execution.outputs.total !== output.d20.total ||
    execution.outputs.resultPath !==
      (damageSaveRollFailed(output) ? 'ON_SAVE_FAIL' : 'ON_SAVE_SUCCESS') ||
    Boolean(held) !== Boolean(output.failedSaveChoice)
  )
    throw new Error('Live Session concentration result does not match its pending evidence.')
  // The decision on a held die: the settled d20 is the frozen roll plus exactly the die it spent.
  let spentDieEffectId: string | null = null
  let selectedIndex: number | null = null
  const choice = output.failedSaveChoice
  if (held && choice) {
    if (resolution.kind !== 'DECLINE' && resolution.kind !== 'OPTION')
      throw new Error('Live Session failed-save choice does not match its pending evidence.')
    const { dc: _dc, ...rolled } = output.d20
    selectedIndex = failedSaveChoiceIndex(held.pin, resolution)
    const offered = held.pin.options[selectedIndex - 1]
    if (
      checksumCanonicalJson(choice.pin) !== checksumCanonicalJson(held.pin) ||
      checksumCanonicalJson(rolled) !== checksumCanonicalJson(held.d20) ||
      checksumCanonicalJson(choice.decision.chosen) !==
        checksumCanonicalJson(
          offered ? { label: offered.label, source: offered.source, cost: offered.cost } : null
        )
    )
      throw new Error('Live Session failed-save choice does not match its pending evidence.')
    spentDieEffectId = heldDamageSaveDieEffectId(held)
  } else if (window) {
    const offered = window.context.pause.payload
    const selection = encounterD20WindowSelection(resolution)
    const option = chosenEncounterD20WindowOption(offered, selection)
    const { rolled } = offered
    if (!('continuation' in rolled)) throw new Error('The concentration window is unavailable.')
    const frozenDice = rolled.d20.addedDice ?? []
    const settledDice = output.d20.addedDice ?? []
    const spent = settledDice.at(frozenDice.length)
    if (
      output.d20.selectedNatural !== rolled.d20.selectedNatural ||
      checksumCanonicalJson(output.d20.rawFaces) !== checksumCanonicalJson(rolled.d20.rawFaces) ||
      checksumCanonicalJson(settledDice.slice(0, frozenDice.length)) !==
        checksumCanonicalJson(frozenDice) ||
      settledDice.length !== frozenDice.length + (option ? 1 : 0) ||
      (option &&
        (!spent ||
          spent.label !== option.label ||
          spent.count !== option.count ||
          spent.faces !== option.faces ||
          spent.sign !== option.sign ||
          spent.rolledFaces.length !== option.count ||
          spent.rolledFaces.some((face) => face < 1 || face > option.faces) ||
          (selection.kind === 'USE' &&
            selection.faces &&
            checksumCanonicalJson(selection.faces) !== checksumCanonicalJson(spent.rolledFaces))))
    )
      throw new Error('Live Session concentration window does not match its pending evidence.')
    spentDieEffectId = option?.effectId ?? null
    selectedIndex = encounterD20WindowSelectedIndex(offered, selection)
  }
  if (context.source === 'CONCENTRATION' && output.source === 'CONCENTRATION') {
    if (
      execution.evidence.source.definitionId !== context.concentrationDefinition.id ||
      execution.evidence.source.checksum !== context.concentrationDefinition.checksum ||
      checksumCanonicalJson(output.concentrationDefinition) !==
        checksumCanonicalJson(context.concentrationDefinition) ||
      checksumCanonicalJson(output.application) !==
        checksumCanonicalJson({
          ...context.application,
          maintainedStateId: context.maintainedState.id,
          castAt: context.maintainedState.createdAt
        }) ||
      execution.outputs.targetActorId !== context.application.targetActorId ||
      execution.outputs.appliedDamage !== context.application.appliedAmount ||
      execution.outputs.contributorChecksum !== context.save.contributorChecksum ||
      execution.outputs.naturalD20 !== output.d20.selectedNatural ||
      execution.outputs.dc !== output.d20.dc
    )
      throw new Error('Live Session concentration result does not match its pending evidence.')
  } else if (context.source === 'EFFECT_REPEAT_SAVE' && output.source === 'EFFECT_REPEAT_SAVE') {
    if (
      checksumCanonicalJson(output.activeEffect) !== checksumCanonicalJson(context.activeEffect) ||
      checksumCanonicalJson(output.application) !== checksumCanonicalJson(context.application) ||
      output.d20.dc !== context.d20Policy.dc
    )
      throw new Error('Live Session repeat save result does not match its pending evidence.')
  } else if (context.source === 'MASSIVE_DAMAGE' && output.source === 'MASSIVE_DAMAGE') {
    const rule = encounterMassiveDamageRule(state)
    if (
      !massiveDamageRulePinned(rule, context) ||
      execution.evidence.source.definitionId !== rule.published.id ||
      execution.evidence.source.checksum !== rule.published.checksum ||
      checksumCanonicalJson(output.optionalCombatDefinition) !==
        checksumCanonicalJson(context.optionalCombatDefinition) ||
      checksumCanonicalJson(output.application) !==
        checksumCanonicalJson({
          ...context.application,
          optionalCombatDefinitionId: context.optionalCombatDefinition.id
        }) ||
      execution.outputs.targetActorId !== context.application.targetActorId ||
      execution.outputs.contributorChecksum !== context.save.contributorChecksum ||
      execution.outputs.naturalD20 !== output.d20.selectedNatural ||
      execution.outputs.dc !== context.trigger.dc ||
      output.d20.dc !== context.trigger.dc
    )
      throw new Error(
        'Live Session massive-damage save result does not match its pending evidence.'
      )
  } else throw new Error('Live Session damage save result does not match its pending evidence.')

  const store = createActiveRuleEffectStore(ctx)
  const slots = new Map<string, readonly MaintainedSlot[]>()
  for (const actorId of new Set(
    admission.parentApplications
      .slice(admission.applicationIndex)
      .map((application) => application.targetActorId)
  )) {
    const held = await store.findMaintainedStates({
      encounterId: state.id,
      ownerActorId: actorId,
      maintenanceDefinitionId: requireInstalledConcentrationMaintenanceDefinitionId(
        state.gameSystemId
      )
    })
    if (held.length && admission.actors.some((actor) => actor.id === actorId))
      slots.set(actorId, held)
  }
  const target = admission.actors.find((actor) => actor.id === context.application.targetActorId)
  if (
    !target ||
    // The planner found a Character offered its pools unchanged but for them.
    (!held?.pin.character &&
      (await concentrationTargetPinChanged(target, context.targetCharacter, (characterId) =>
        callbacks.currentCharacterStreamVersion(state, characterId)
      )))
  )
    throw new Error('Live Session concentration target changed.')
  // The chain after the answered check, in canonical order: Concentration checks re-derived from the
  // parent's damage and the committed slots; effect and massive-damage checks proved to be on the
  // parent and still owed by a held effect or the Encounter's pinned rule.
  const bound = damageSaveCheckBoundApplication(output)
  const massiveRule = encounterMassiveDamageRule(state)
  const boundItems = context.remaining.filter(
    (entry): entry is Exclude<typeof entry, ConcentrationMaintainedDamageApplicationDto> =>
      !isMaintainedDamageApplication(entry)
  )
  for (const item of boundItems) {
    const damage = unboundDamageSaveApplication(item)
    const holder = admission.actors.find((actor) => actor.id === damage.targetActorId)
    const onParent = admission.parentApplications.some(
      (application) => checksumRuleDocument(application) === checksumRuleDocument(damage)
    )
    if ('activeEffectId' in item) {
      if (
        !holder ||
        !onParent ||
        !(await store.list(turnEffectOwner(holder, state.id))).some(
          ({ id }) => id === item.activeEffectId
        )
      )
        throw new Error('Live Session repeat save damage order changed.')
    } else if (
      !holder ||
      !onParent ||
      item.optionalCombatDefinitionId !== massiveRule?.pin.definitionId
    )
      throw new Error('Live Session massive-damage save damage order changed.')
  }
  const remaining = [
    ...admission.parentApplications.slice(admission.applicationIndex).flatMap((application) =>
      (slots.get(application.targetActorId) ?? []).map(({ id, createdAt }) => ({
        ...application,
        maintainedStateId: id,
        castAt: createdAt
      }))
    ),
    ...boundItems
  ]
    .sort(compareDamageSaveApplications)
    .filter((entry) => compareDamageSaveApplications(entry, bound) > 0)
  if (checksumCanonicalJson(remaining) !== checksumCanonicalJson(context.remaining))
    throw new Error('Live Session concentration damage order changed.')
  let nextRemaining = remaining
  let slot: MaintainedSlot | null = null
  if (context.source === 'CONCENTRATION' && output.source === 'CONCENTRATION') {
    slot =
      slots
        .get(context.application.targetActorId)
        ?.find(({ id }) => id === context.maintainedState.id) ?? null
    if (
      !slot ||
      checksumCanonicalJson(context.maintainedState) !==
        checksumCanonicalJson({
          id: slot.id,
          createdAt: slot.createdAt,
          version: slot.version,
          maintenanceDefinitionId: slot.maintenanceDefinitionId,
          descriptorChecksum: slot.descriptorChecksum
        })
    )
      throw new Error('Live Session concentration target changed.')
    const maintainedStateId = slot.id
    const ended = (entry: (typeof remaining)[number]) =>
      isMaintainedDamageApplication(entry) && entry.maintainedStateId === maintainedStateId
    nextRemaining = output.cleanup
      ? damageSaveApplicationsAfterConcentrationEnd(remaining, output.cleanup)
      : remaining
    const next = nextRemaining[0]
    if (
      output.nextOccurrenceId !==
        (next ? concentrationOccurrenceId(context.parentOccurrenceId, next) : null) ||
      checksumCanonicalJson(output.skipped) !==
        checksumCanonicalJson(
          failed
            ? remaining
                .filter(ended)
                .map((entry) => ({ ...entry, reason: 'MAINTAINED_STATE_ENDED' }))
            : []
        )
    )
      throw new Error('Live Session concentration successor mismatch.')
  } else if (context.source === 'EFFECT_REPEAT_SAVE' && output.source === 'EFFECT_REPEAT_SAVE') {
    const effect = await readEffectRepeatSaveRow(ctx, {
      encounterId: state.id,
      holder: target,
      pin: context.activeEffect
    })
    const frozen = effect.definition.frozenGraph.source
    nextRemaining = output.released
      ? damageSaveApplicationsAfterRelease(remaining, output.released.activeEffectId)
      : remaining
    const next = nextRemaining[0]
    if (
      execution.evidence.source.definitionId !== frozen.definitionId ||
      execution.evidence.source.checksum !== frozen.checksum ||
      output.nextOccurrenceId !==
        (next ? concentrationOccurrenceId(context.parentOccurrenceId, next) : null)
    )
      throw new Error('Live Session repeat save successor mismatch.')
  } else if (
    output.nextOccurrenceId !==
    (remaining[0] ? concentrationOccurrenceId(context.parentOccurrenceId, remaining[0]) : null)
  )
    throw new Error('Live Session massive-damage save successor mismatch.')

  // Remaining checks the commit auto-rolled; one version advance covers every state change (D23).
  const commitMutated =
    damageSaveCheckMutatesRun(output) ||
    input.concentration.some(
      ({ result }) =>
        result.status === 'COMPLETE' &&
        result.applicationOutputs.kind === 'DAMAGE_SAVE_CHECK' &&
        damageSaveCheckMutatesRun(result.applicationOutputs)
    )
  const characterIds = new Set(
    admission.actors.flatMap((actor) => {
      if (actor.kind !== 'CHARACTER') return []
      return [actor.sourceId]
    })
  )
  const ownerRequests = new Set<string>()
  for (const request of input.maintenanceOwners) {
    const key = checksumCanonicalJson(request)
    const requestSlot = slots.get(request.actorId)?.find((slot) => slot.id === request.stateId)
    if (
      !commitMutated ||
      !requestSlot ||
      request.definitionId !== requestSlot.maintenanceDefinitionId ||
      ownerRequests.has(key)
    )
      throw new Error('Live Session concentration owner scope mismatch.')
    ownerRequests.add(key)
    await callbacks.readMaintenanceCapture(state, request)
    if (request.owner.kind === 'CHARACTER') characterIds.add(request.owner.characterId)
  }
  const deferred = snapshot.deferredCleaving
  if (deferred) {
    for (const option of deferred.options)
      await callbacks.readActionSceneInputs(
        state,
        {
          actorId: deferred.sourceActorId,
          targetActorId: option.targetActorId,
          sceneContext: {
            sceneId: deferred.scene.sceneId,
            expectedSceneVersion: deferred.scene.sceneVersion,
            sourceTokenId: deferred.scene.sourceTokenId,
            targetTokenId: option.targetTokenId
          }
        },
        membership.role === 'OWNER' ? 'OWNER' : 'MEMBER'
      )
  }
  await callbacks.validateReadFence(state, [...characterIds], input.revisions)
  const nextPending = input.pendingConcentration
  if (
    nextPending &&
    (nextPending.snapshotKind !== 'KERNEL_EVIDENCE' ||
      input.cleaving ||
      checksumCanonicalJson(nextPending.deferredCleaving ?? null) !==
        checksumCanonicalJson(deferred ?? null))
  )
    throw new Error('The next concentration decision does not match its parent.')
  let actors = admission.actors
  if (choice) {
    const settled = await settleFailedDamageSaveSpend(
      ctx,
      {
        encounter: state,
        occurrenceId: occurrence.id,
        creature: target,
        choice,
        occurredAt: input.occurredAt
      },
      callbacks.applyMechanics
    )
    actors = actors.map((actor) => (actor.id === settled.id ? settled : actor))
  }
  if (output.source === 'CONCENTRATION' && output.cleanup && slot)
    actors = await callbacks.applyCleanup({
      state,
      actors,
      slot,
      cleanup: output.cleanup,
      authorizedCharacterIds: characterIds,
      occurredAt: input.occurredAt
    })
  else if (output.source === 'EFFECT_REPEAT_SAVE')
    actors = await releaseEffectRepeatSave(ctx, {
      encounterId: state.id,
      actors,
      output,
      occurredAt: input.occurredAt
    })
  // The die a d20 window spent and the grants the damage ended come back with the action's undo.
  await addResponseChangesToRoot(ctx, {
    campaignId: campaign.id,
    actionOccurrenceId: context.parentOccurrenceId,
    endedGrants: input.endedGrants
  })
  const nextState = commitMutated
    ? encounterRunStateSchema.parse({
        ...state,
        version: state.version + 1,
        updatedAt: input.occurredAt
      })
    : state
  // The remaining checks this commit auto-rolled, then the first one that prompts.
  actors = (
    await callbacks.persistConcentrationChildren({
      state: nextState,
      actors,
      parentOccurrenceId: context.parentOccurrenceId,
      parentCommandFingerprint: context.parentCommandFingerprint,
      finalizedDamageEnvelopeChecksum: context.finalizedDamageEnvelopeChecksum,
      remaining: nextRemaining,
      correlationId: occurrence.id,
      userId: input.expectedUserId,
      authorizedCharacterIds: characterIds,
      occurredAt: input.occurredAt,
      damagedActorIds: new Set(),
      concentration: input.concentration,
      concentrationEnds: input.concentrationEnds,
      endedGrants: input.endedGrants,
      answeredCheck: output,
      ...(spentDieEffectId ? { answeredWindowDieEffectId: spentDieEffectId } : {}),
      pendingConcentration: nextPending
    })
  ).actors
  const ruleActors = actors.filter((actor) => actor.kind !== 'CHARACTER')
  const rules = input.rules
  if (
    commitMutated
      ? !rules ||
        rules.actors.length !== ruleActors.length ||
        new Set(rules.actors.map((actor) => actor.actorId)).size !== ruleActors.length ||
        rules.actors.some((actor) => !ruleActors.some((current) => current.id === actor.actorId))
      : rules !== null
  )
    throw new Error('Live Session concentration projection scope mismatch.')
  const projection =
    commitMutated && rules
      ? await projectNativeGm(ctx, nextState, actors, rules)
      : await readEncounterGmProjection(ctx, nextState)
  const result = encounterCommandResultDtoSchema.parse({
    projection,
    roll: null,
    occurrence: {
      occurrenceId: occurrence.id,
      occurrenceVersion: occurrence.version + 1,
      status: 'COMPLETE',
      pending: null
    }
  })
  if (commitMutated)
    await ctx.db.patch(run._id, {
      version: nextState.version,
      stateJson: JSON.stringify(nextState),
      stateChecksum: checksumCanonicalJson(nextState),

      updatedAt: input.occurredAt
    })
  await insertRunCommand(
    ctx,
    encounterStoredRunCommandSchema.parse({
      id: crypto.randomUUID(),
      campaignId: campaign.id,
      encounterId: state.id,
      commandId: response.commandId,
      commandType: response.type,
      ruleOccurrenceId: occurrence.id,
      ruleResultChecksum: checksumRuleDocument(execution),
      optionalCombatSnapshotChecksum: state.optionalCombatSnapshotChecksum,
      commandFingerprint: fingerprint,
      actorUserId: input.expectedUserId,
      version: nextState.version,
      commandJson: JSON.stringify(response),
      ...encounterReplayReceipt(result),
      createdAt: input.occurredAt
    })
  )
  await persistNativeConcentrationResult(ctx, {
    state: nextState,
    result: execution,
    occurrence,
    commandId: response.commandId,
    fingerprint,
    userId: input.expectedUserId,
    correlationId: response.correlationId ?? null,
    occurredAt: input.occurredAt,
    metadata: {
      schemaVersion: 1,
      transition: 'RESUME',
      expectedAggregateVersion: response.expectedVersion,
      expectedOccurrenceVersion: response.expectedOccurrenceVersion,
      response: {
        requestId: 'requestId' in resolution ? resolution.requestId : output.d20.requestId,
        value: selectedIndex ?? output.d20.selectedNatural
      },
      optionalCombatSnapshotChecksum: state.optionalCombatSnapshotChecksum
    }
  })
  const cleaving = input.cleaving
  if (cleaving) {
    if (
      !deferred ||
      cleaving.snapshotKind !== 'AGGREGATE_CHOICE' ||
      cleaving.applicationContext.kind !== 'ENCOUNTER_OPTIONAL_COMBAT_CLEAVING'
    )
      throw new Error('Unexpected deferred Cleaving decision.')
    const choice = cleaving.applicationContext
    if (
      cleaving.optionalCombatSnapshotChecksum !== state.optionalCombatSnapshotChecksum ||
      cleaving.occurrenceId !==
        cleavingChildOccurrenceIdentity(deferred.parentOccurrenceId, deferred.chainStep) ||
      choice.parentOccurrenceId !== deferred.parentOccurrenceId ||
      choice.parentResultChecksum !== deferred.parentResultChecksum ||
      choice.sourceActorId !== deferred.sourceActorId ||
      choice.sourceControllerCharacterId !== deferred.sourceControllerCharacterId ||
      choice.initialTargetActorId !== deferred.initialTargetActorId ||
      choice.chainStep !== deferred.chainStep ||
      checksumCanonicalJson(choice.action) !== checksumCanonicalJson(deferred.action) ||
      checksumCanonicalJson(choice.scene) !== checksumCanonicalJson(deferred.scene) ||
      checksumCanonicalJson(choice.originalAttack) !==
        checksumCanonicalJson(deferred.originalAttack) ||
      checksumCanonicalJson(choice.visitedTargetActorIds) !==
        checksumCanonicalJson(deferred.visitedTargetActorIds) ||
      choice.options.some((option) => !actors.some((actor) => actor.id === option.targetActorId))
    )
      throw new Error('Deferred Cleaving decision scope mismatch.')
    await insertNativeCleavingChoice(ctx, nextState, cleaving, input.occurredAt)
  }
  return presentEncounterResultForMember(ctx, {
    campaign,
    membership,
    result: encounterCommandResultDtoSchema.parse({ ...result, projection })
  })
}

/** Whether a window is the one the admitted save's roll opens. */
function opensPendingWindow(
  {
    appRoll,
    occurrence,
    pending
  }: Extract<Awaited<ReturnType<typeof readLiveConcentrationResponseAdmission>>, { kind: 'READY' }>,
  { window }: NonNullable<ReturnType<typeof damageSaveWindowResume>>
): boolean {
  const { commandFingerprint, commandId, pause, source } = window.context
  const { appRollId, rolled } = pause.payload
  return (
    !pending.window &&
    'continuation' in rolled &&
    checksumCanonicalJson(source) ===
      checksumCanonicalJson({ kind: 'DAMAGE_SAVE_CHECK', context: pending.context }) &&
    checksumCanonicalJson({ commandId, commandFingerprint }) ===
      checksumCanonicalJson(damageSaveWindowCommand(occurrence.id, pending.context)) &&
    rolled.initialFactsChecksum === checksumRuleDocument(pending.continuation.facts) &&
    appRollId === (appRoll?.rollId ?? null)
  )
}

/**
 * Pauses an admitted damage save on what its answer left it waiting for: the d20 window its roll opened
 * (D168), or its creature's choice once it failed (D245). The same occurrence pends on it, so only its
 * pending snapshot changes: nothing settles, and the Run, the occurrence version and the command ledger
 * stay as they were.
 */
export async function persistEncounterConcentrationPause(
  ctx: EncounterCharacterWriteTransaction,
  input: LiveSessionEncounterConcentrationPauseInput,
  callbacks: Pick<Parameters<typeof persistEncounterConcentrationResponse>[2], 'validateReadFence'>
): Promise<EncounterCommandResultDto> {
  const admission = await readLiveConcentrationResponseAdmission(ctx, input)
  if (admission.kind === 'REPLAY') return admission.result
  const { state, campaign, membership, occurrence, pending, resolution, actors } = admission
  const opened = damageSaveWindowResume(input.snapshot)
  const save = opened?.save ?? input.snapshot
  // The frozen faces are the roller's own: the entered dice, the app roll the server read, or those a
  // window already froze.
  const answeredFaces =
    resolution.kind === 'ENTER_DICE'
      ? resolution.rawFaces
      : resolution.kind === 'SYSTEM_ROLL'
        ? resolution.faces
        : (pending.window?.context.pause.payload.rolled.d20.rawFaces ?? null)
  const paused =
    opened?.window.context.pause.payload.rolled.d20 ?? input.snapshot.heldDamageSave?.d20
  if (
    pending.held ||
    !paused ||
    input.snapshot.occurrenceId !== occurrence.id ||
    input.snapshot.optionalCombatSnapshotChecksum !== state.optionalCombatSnapshotChecksum ||
    checksumCanonicalJson(save.applicationContext) !== checksumCanonicalJson(pending.context) ||
    checksumCanonicalJson(save.deferredCleaving ?? null) !==
      checksumCanonicalJson(pending.snapshot.deferredCleaving ?? null) ||
    checksumCanonicalJson(damageSaveContinuation(save)) !==
      checksumCanonicalJson(pending.continuation) ||
    paused.requestId !== pending.continuation.request.requestId ||
    checksumCanonicalJson(answeredFaces) !== checksumCanonicalJson(paused.rawFaces) ||
    (opened && !opensPendingWindow(admission, opened))
  )
    throw new Error('Live Session concentration pause does not match its pending evidence.')
  await callbacks.validateReadFence(
    state,
    actors.flatMap((actor) => (actor.kind === 'CHARACTER' ? [actor.sourceId] : [])),
    input.revisions
  )
  await ctx.db.patch(occurrence._id, {
    pendingSnapshotChecksum: await writePendingSnapshot(ctx, occurrence, input.snapshot)
  })
  return presentEncounterResultForMember(ctx, {
    campaign,
    membership,
    result: encounterCommandResultDtoSchema.parse({
      projection: await readEncounterGmProjection(ctx, state),
      roll: null,
      occurrence: {
        occurrenceId: occurrence.id,
        occurrenceVersion: occurrence.version,
        status: 'PENDING',
        pending: opened
          ? projectNativeD20WindowPending(occurrence, input.snapshot)
          : projectNativeConcentrationPending(occurrence, input.snapshot)
      }
    })
  })
}

import { isDepartedCharacterActor } from '@artificer-toolkit/encounter-persistence/characterStates'
import { readRunActor, readRunState } from '@artificer-toolkit/encounter-persistence/documents'
import { listActiveRuleEffects } from '@artificer-toolkit/encounter-persistence/effectReads'
import { readActiveSceneEncounter } from '@artificer-toolkit/encounter-persistence/sceneBindingReads'
import { readSpatialEffect } from '@artificer-toolkit/encounter-persistence/spatialEffectStore'
import {
  createActorSensePinner,
  deriveActorSceneVision
} from '@artificer-toolkit/rules-runtime/actorSenses'
import { resolveActorSight } from '@artificer-toolkit/rules-runtime/actorSight'
import { actorEmittedLight, placedZoneLights } from '@artificer-toolkit/rules-runtime/actorLight'
import { creatureInnateConditionIds } from '@artificer-toolkit/rules-runtime/encounterActiveGrants'
import { readEncounterActorConditionState } from '@artificer-toolkit/rules-runtime/encounterCharacterMechanicsBatch'
import { heldConditionIds } from '@artificer-toolkit/rules-runtime/encounterInnateConditions'
import { characterConditionIds } from '@artificer-toolkit/rules-runtime/encounterMovementTargets'
import {
  encounterActorGrantModifiers,
  encounterActorMovementPassage
} from '@artificer-toolkit/rules-runtime/encounterMovementPassagePolicy'
import { snapshotCreatureSenses } from '@artificer-toolkit/rules-runtime/encounterProjection'
import { turnEffectOwner } from '@artificer-toolkit/rules-runtime/encounterTurnEffectState'
import { combatPerceptionCapabilityRegistry } from '@artificer-toolkit/rules-runtime/platformPolicyModules'
import { evaluateCharacterActiveGrantRules } from '@artificer-toolkit/rules-runtime/character/characterRuleEvaluation'
import {
  sceneSessionVisionCompositionSchema,
  type SceneSessionVisionComposition
} from '@artificer-toolkit/schema/api/sceneSessionVision'
import type { CharacterRulePolicyOutput } from '@artificer-toolkit/schema/api/characterRules'
import type { LiveSessionRoomAuthorization } from '@artificer-toolkit/schema/api/liveSessionRoomAuthorization'
import type { CampaignSceneStateDto } from '@artificer-toolkit/schema/api/vttScenes'
import type { ActiveRuleEffectRecord } from '@artificer-toolkit/schema/projections/activeRuleEffectPersistence'
import type { EncounterRunActorState } from '@artificer-toolkit/schema/projections/encounterRunState'
import { resolveSceneActorVision, type SceneSightContext } from '@artificer-toolkit/shared/vtt'
import { mergeNativeRulesRevisions } from './nativeRulesRevisions.js'
import { hasActiveAssignment } from './roomAuthorization.js'
import { prepareRoomLiveCharacterSheet } from './roomCharacterRules.js'
import { roomEncounterReadTransaction } from './roomEncounterReadPorts.js'
import type { RoomEncounterStore, RoomTransaction } from './roomEncounterStore.js'
import type { RoomInputs } from './roomInputs.js'
import { readRoomSceneHeader } from './roomSceneRead.js'

/** The same resolved passage the server moves the actor with decides whether it passes barriers. */
function barrierPassage(
  gameSystemId: string,
  actor: EncounterRunActorState | null,
  characterPolicy: CharacterRulePolicyOutput | null
): { passesBlockingBarriers?: true } {
  return encounterActorMovementPassage(gameSystemId, actor, characterPolicy).throughBarriers
    ? { passesBlockingBarriers: true }
    : {}
}

/** What the room lights its Scene with beside the Scene itself: the System's levels and zone light. */
export type RoomSceneLight = Pick<SceneSightContext, 'illuminationLevels' | 'zoneLights'>

/**
 * Resolves current Character and Creature vision for the raw Scene without persisting presentation
 * overrides, all read from the room's current state. A token bound to an actor of the ACTIVE Run on
 * the Scene has that actor's vision; a completed or unbound Run is never composed. Any other token
 * linked to an assigned Character has that Character's own, so a party exploring outside an
 * Encounter sees by the same facts as in one (D239).
 */
export async function composeRoomSceneVision(input: {
  store: RoomEncounterStore
  transaction: RoomTransaction
  inputs: RoomInputs
  authorization: LiveSessionRoomAuthorization
  campaignId: string
  epoch: string
  scene: CampaignSceneStateDto
}): Promise<{
  scene: CampaignSceneStateDto
  characterRevisions: SceneSessionVisionComposition['characterRevisions']
  /** Linked Characters that gave no vision because no active member of the Campaign has them. */
  unassignedCharacterIds: string[]
  light: RoomSceneLight
}> {
  const { store, transaction, inputs, authorization, campaignId, epoch, scene } = input
  if (store.epoch !== epoch || inputs.epoch !== epoch)
    throw new Error('Room Scene vision authority changed.')
  const observed = inputs.revisions(campaignId, authorization.revisions)
  const ownerUserId = authorization.campaign.ownerUserId
  const ctx = await roomEncounterReadTransaction({
    store,
    transaction,
    inputs,
    authorization,
    campaignId,
    epoch,
    userId: ownerUserId,
    observed
  })
  const { campaign, membership } = await ctx.ports.requireCampaignAuthority(campaignId, ownerUserId)
  const header = readRoomSceneHeader(transaction, scene.id)
  if (
    membership.role !== 'OWNER' ||
    scene.campaignId !== campaign.id ||
    header.campaignId !== campaign.id ||
    header.id !== scene.id ||
    header.definitionId !== scene.definitionId ||
    header.definitionVersion !== scene.definitionVersion
  )
    throw new Error('Scene vision Campaign identity does not match.')
  if (header.version !== scene.version) throw new Error('Scene vision Scene version is stale.')

  const selectedTokens = new Set(scene.tokens.map((token) => token.id))
  const bindings = new Map<
    string,
    SceneSessionVisionComposition['context']['actorBindings'][number]
  >()
  /** By actor id; a Character outside the Encounter has no actor and is held by its own id. */
  const characterActors = new Map<
    string,
    { characterId: string; actor: EncounterRunActorState | null }
  >()
  const creatureActors = new Map<
    string,
    {
      actor: Extract<EncounterRunActorState, { kind: 'CREATURE' | 'CUSTOM' }>
      activeEffects: ActiveRuleEffectRecord[]
    }
  >()
  let zoneEffects: ReturnType<typeof readSpatialEffect>[] = []
  /** Tokens the Encounter speaks for, whether or not their actor has vision to compose. */
  const encounterTokenIds = new Set<string>()
  const requireCampaignCharacter = async (characterId: string) => {
    const { assignment } = await ctx.ports.requireCampaignCharacterAuthority(
      campaign.id,
      characterId,
      campaign.ownerUserId
    )
    const character = await ctx.ports.readCharacterRow(characterId)
    if (
      !character ||
      character.id !== assignment.characterId ||
      character.userId !== assignment.userId ||
      character.systemId !== campaign.gameSystemId
    )
      throw new Error('Scene vision Character identity is inconsistent.')
    return character.id
  }
  if (selectedTokens.size) {
    const held = authorization.play.encounter
    if (held?.sceneId === scene.id) await inputs.encounter(held.encounterId, transaction)
    const active = await readActiveSceneEncounter(ctx, {
      campaignId: campaign.id,
      sceneId: scene.id
    })
    if (active) {
      const { run } = active
      if (run.gameSystemId !== campaign.gameSystemId)
        throw new Error('Scene vision Encounter identity or version is stale.')
      const state = readRunState(run)
      zoneEffects = (
        await ctx.db
          .query('encounterSpatialRuleEffects')
          .withIndex('by_encounterId_sceneId_id', (query) =>
            query.eq('encounterId', run.id).eq('sceneId', scene.id)
          )
          .collect()
      ).map(readSpatialEffect)
      const tokenBindings = await ctx.db
        .query('encounterActorTokenBindings')
        .withIndex('by_encounterId_actorId', (query) => query.eq('encounterId', run.id))
        .collect()
      for (const tokenBinding of tokenBindings) {
        if (tokenBinding.sceneId !== scene.id)
          throw new Error('Scene vision actor token binding is inconsistent.')
        encounterTokenIds.add(tokenBinding.tokenId)
        const actor = await readRunActor(ctx, state, tokenBinding.actorId)
        if (actor.kind === 'CREATURE') {
          if (!selectedTokens.has(tokenBinding.tokenId)) continue
          creatureActors.set(actor.id, {
            actor,
            activeEffects: await listActiveRuleEffects(ctx, turnEffectOwner(actor, run.id), {
              ownerVerified: true
            })
          })
          bindings.set(tokenBinding.tokenId, {
            actorId: actor.id,
            tokenId: tokenBinding.tokenId
          })
          continue
        }
        if (actor.kind !== 'CHARACTER') continue
        if (await isDepartedCharacterActor(ctx, campaign.id, actor)) continue
        const characterId = await requireCampaignCharacter(actor.sourceId)
        if (!selectedTokens.has(tokenBinding.tokenId)) continue
        characterActors.set(actor.id, { characterId, actor })
        bindings.set(tokenBinding.tokenId, { actorId: actor.id, tokenId: tokenBinding.tokenId })
      }
    }
  }
  const unassignedCharacterIds = new Set<string>()
  for (const { id: tokenId, characterId } of scene.tokens) {
    if (!characterId || encounterTokenIds.has(tokenId)) continue
    if (!hasActiveAssignment(authorization, characterId)) {
      unassignedCharacterIds.add(characterId)
      continue
    }
    if (!characterActors.has(characterId))
      characterActors.set(characterId, {
        characterId: await requireCampaignCharacter(characterId),
        actor: null
      })
    bindings.set(tokenId, { actorId: characterId, tokenId })
  }
  const selectedBindings = scene.tokens.flatMap((token) => {
    const binding = bindings.get(token.id)
    return binding ? [binding] : []
  })
  const actorVisions: SceneSessionVisionComposition['context']['actorVisions'] = []
  const characterRevisions: SceneSessionVisionComposition['characterRevisions'] = []
  const pinSenses = createActorSensePinner({
    gameSystemId: campaign.gameSystemId,
    loadSystem: () => ctx.ports.requireSystem(campaign.gameSystemId),
    loadDefinition: async (id) => (await inputs.definition(id, observed, transaction)).definition
  })
  /** One actor's map vision: the Senses and sight its conditions and effects leave it, and its light. */
  const actorVision = async (
    actorId: string,
    {
      actor,
      activeEffects
    }: { actor: EncounterRunActorState | null; activeEffects: ActiveRuleEffectRecord[] },
    policy: CharacterRulePolicyOutput | null,
    held: { conditions: string[]; senses: Parameters<typeof pinSenses>[0] }
  ) => {
    const { pinnedSenses, sightSuppressed } = await resolveActorSight({
      gameSystemId: campaign.gameSystemId,
      actorId,
      pinnedSenses: await pinSenses(held.senses),
      activeEffects,
      heldConditionIds: heldConditionIds({
        state: { conditions: held.conditions },
        innateConditionIds: creatureInnateConditionIds(activeEffects, [
          ...encounterActorGrantModifiers(actor, policy)
        ])
      }),
      definitions: {
        requireCurrent: async (id) => {
          const { definition } = await inputs.definition(id, observed, transaction)
          if (!definition) throw new Error('Scene vision condition definition is unavailable.')
          return definition
        }
      }
    })
    return {
      ...deriveActorSceneVision(
        actorId,
        pinnedSenses.map(({ pin, label }) => ({
          document: pin.document,
          label,
          range: pin.range
        })),
        { light: actorEmittedLight(actor, activeEffects), sightSuppressed }
      ),
      ...barrierPassage(campaign.gameSystemId, actor, policy)
    }
  }
  for (const characterId of new Set(
    [...characterActors.values()].map((bound) => bound.characterId)
  )) {
    const revisions = observed.filter(
      (revision) => revision.scope === 'CHARACTER' && revision.id === characterId
    )
    if (revisions.length !== 1)
      throw new Error('Room Scene vision Character revision is unavailable.')
    const facts = await prepareRoomLiveCharacterSheet(
      store,
      inputs,
      {
        campaignId,
        authorityEpoch: epoch,
        expectedUserId: campaign.ownerUserId,
        expectedRole: 'OWNER',
        characterId
      },
      observed,
      transaction
    )
    mergeNativeRulesRevisions(observed, facts.revisions)
    const character = await ctx.ports.readCharacterRow(characterId)
    if (
      !character ||
      facts.active.id !== characterId ||
      facts.character.id !== characterId ||
      character.systemId !== campaign.gameSystemId ||
      facts.active._id !== character._id ||
      facts.active.play.streamVersion !== character.play.streamVersion ||
      facts.active.play.checksum !== character.play.checksum ||
      facts.character.systemId !== campaign.gameSystemId
    )
      throw new Error('Character vision source is stale.')
    const { snapshot } = facts.ruleEvaluation
    // Sense grants the Character holds (the Darkvision spell) fold in like its own features.
    const activeEffects = await listActiveRuleEffects(
      ctx,
      { kind: 'CHARACTER', characterId },
      { ownerVerified: true }
    )
    const policy = evaluateCharacterActiveGrantRules({
      gameSystemId: campaign.gameSystemId,
      evaluation: facts.ruleEvaluation,
      activeEffects,
      vocabularySnapshot: facts.prepared.context.vocabularySnapshot
    }).output
    const system = facts.prepared.context.registry.system
    if (
      snapshot.characterId !== characterId ||
      snapshot.systemId !== campaign.gameSystemId ||
      !system ||
      system.id !== campaign.gameSystemId ||
      facts.campaignContext.campaignId !== campaignId
    )
      throw new Error('Character vision source identity does not match.')
    const held = { conditions: characterConditionIds(facts), senses: policy.senses }
    for (const [actorId, { actor, characterId: boundCharacterId }] of characterActors)
      if (boundCharacterId === characterId)
        actorVisions.push(await actorVision(actorId, { actor, activeEffects }, policy, held))
    characterRevisions.push({ characterId, revision: revisions[0]!.revision })
  }
  for (const [actorId, creature] of creatureActors)
    actorVisions.push(
      await actorVision(actorId, creature, null, {
        conditions: readEncounterActorConditionState(creature.actor.conditions ?? []).ids,
        senses: snapshotCreatureSenses(creature.actor)
      })
    )
  const composition = sceneSessionVisionCompositionSchema.parse({
    context: { actorVisions, actorBindings: selectedBindings },
    characterRevisions
  })
  const composed = resolveSceneActorVision(
    scene,
    composition.context.actorBindings,
    composition.context.actorVisions
  )
  return {
    scene: composed,
    characterRevisions: composition.characterRevisions,
    unassignedCharacterIds: [...unassignedCharacterIds],
    light: {
      illuminationLevels: combatPerceptionCapabilityRegistry.require(campaign.gameSystemId)
        .illuminationLevels,
      zoneLights: placedZoneLights(zoneEffects, composed)
    }
  }
}

import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import type { ConvexHttpClient } from 'convex/browser'
import { type FunctionReturnType, makeFunctionReference } from 'convex/server'
import {
  type EncounterCommandResultDto,
  type EncounterExecuteInput,
  encounterGmProjectionDtoSchema,
  resolveEncounterActionInputDtoSchema
} from '@artificer-toolkit/schema/api/encounters'
import type {
  EncounterActionChoicesResponseDto,
  GetEncounterActionChoicesInputDto
} from '@artificer-toolkit/schema/api/encounterActionChoices'
import type { CharacterSheetCommandInputDto } from '@artificer-toolkit/schema/api/characterSheetCommandInputs'
import type { SceneDefinitionDto } from '@artificer-toolkit/schema/api/vttScenes'
import { unknownObjectSchema } from '@artificer-toolkit/schema/shared/authoredLimits'
import { senseReusableDefinitionDocumentDtoSchema } from '@artificer-toolkit/schema/shared/combatPerception'
import { SRD_RULES_CATALOGUE } from '@artificer-toolkit/source-data/srd/catalogue.js'
import { fighter as fighterClass } from '@artificer-toolkit/source-data/srd/classes/fighter.js'
import { wizard as wizardClass } from '@artificer-toolkit/source-data/srd/classes/wizard.js'
import { burningHands } from '@artificer-toolkit/source-data/srd/spells/burning-hands.js'
import { fireBolt } from '@artificer-toolkit/source-data/srd/spells/fire-bolt.js'
import { identify } from '@artificer-toolkit/source-data/srd/spells/identify.js'
import { light } from '@artificer-toolkit/source-data/srd/spells/light.js'
import { mageArmor } from '@artificer-toolkit/source-data/srd/spells/mage-armor.js'
import { mageHand } from '@artificer-toolkit/source-data/srd/spells/mage-hand.js'
import { magicMissile } from '@artificer-toolkit/source-data/srd/spells/magic-missile.js'
import { shield } from '@artificer-toolkit/source-data/srd/spells/shield.js'
import { SRD_OPTIONAL_COMBAT_DEFINITIONS } from '@artificer-toolkit/source-data/srd/optionalCombat.js'
import { sleep } from '@artificer-toolkit/source-data/srd/spells/sleep.js'
import { srdSystemRecord } from '@artificer-toolkit/source-data/srd/vocabulary.js'
import { api } from '../convex/_generated/api.js'
import { definitionReferences } from '../convex/content/definitionReferences'
import { createDevelopmentCharacter } from './developmentCharacterFixture'
import { type DevelopmentClient, executeEncounterCommand } from './developmentClient'
import { declarationCommand } from './fixtures/encounterInitiative'
import { createDevelopmentSpellCharacter } from './developmentSpellCharacterFixture'
import {
  MARKETING_SCENARIO,
  REVIEW_MARKETING_GM,
  REVIEW_MARKETING_PLAYERS,
  REVIEW_PLAYERS,
  REVIEW_READY_TITLE,
  REVIEW_SCENARIOS,
  REVIEW_STORY_BLOCKED,
  REVIEW_STORY_HOST,
  REVIEW_STORY_OPEN_HOST,
  REVIEW_STORY_PEER,
  REVIEW_STORY_READER,
  REVIEW_STORY_SHOVE_HOST,
  REVIEW_STORY_SHOWING_HOST,
  STORY_SHOVE_CAMPAIGN,
  STORY_SHOWING_CAMPAIGN,
  STORY_SOCIAL,
  REVIEW_ADMIN,
  reviewAccountEmail,
  STORY_CAMPAIGN,
  STORY_CHARACTERS,
  STORY_DEFINITIONS,
  STORY_OPEN_CAMPAIGN,
  STORY_PLAYER_CAMPAIGN,
  STORY_DRAFT_ONLY,
  STORY_HELD_EQUIPMENT,
  MARKETING_CHAT,
  MARKETING_HOMEBREW_SPELL,
  MARKETING_NOTES,
  STORY_RECORDS,
  STORY_PREPARED_SPELLS,
  STORY_SPELL_NOTE,
  type StoryCampaignSpec,
  type ReviewAccountSpec,
  type ReviewBoard,
  type ReviewMap,
  type StoryRecordSpec,
  type ReviewHero,
  type ReviewScenario,
  type ReviewStep
} from './developmentReviewDataScenarios'

const actionChoices = makeFunctionReference<
  'query',
  GetEncounterActionChoicesInputDto,
  EncounterActionChoicesResponseDto
>('encounters/actionChoices:get')

type Resolution = Extract<
  EncounterExecuteInput['command'],
  { type: 'RESOLVE_RULE_OCCURRENCE' }
>['resolution']

type PendingOccurrence = NonNullable<EncounterCommandResultDto['occurrence']>['pending']

/**
 * The GM's answer to an initiative decision: the top score, the first tie choice, the declared
 * option of the actor's first step. Null for any other pending decision.
 */
function initiativeResolution(
  encounterId: string,
  pending:
    | PendingOccurrence
    | FunctionReturnType<typeof api.encounters.pendingReads.pendingRuleOccurrence>,
  declaredAction: (actorId: string) => string | undefined = () => undefined
): Resolution | null {
  switch (pending?.kind) {
    case 'INITIATIVE_EVIDENCE':
      return {
        kind: 'ENTER_INTEGER',
        requestId: pending.request.requestId,
        value: pending.request.max
      }
    case 'INITIATIVE_ORDER': {
      const entityId = pending.optionIds[0]
      assert.ok(entityId, 'The initiative tie has no choice.')
      return { kind: 'INITIATIVE_ENTITY', requestId: pending.requestId, entityId }
    }
    case 'INITIATIVE_DECLARATION': {
      // The option whose label starts with the actor's next scripted turn action, else the first option.
      const label = declaredAction(pending.actorId)
      const option = label && pending.primaryOptions.find((entry) => entry.label.startsWith(label))
      return declarationCommand({
        encounterId,
        pending: option ? { ...pending, primaryOptions: [option] } : pending
      }).command.resolution
    }
    default:
      return null
  }
}

export type ReviewClient = DevelopmentClient & Pick<ConvexHttpClient, 'action'>
export type ReviewAccount = {
  client: ReviewClient
  userId: string
  username: string
  /** The sign-in email, which the operator steps address an account by. */
  email: string
}

export type ReviewContext = {
  gm: ReviewAccount
  /** One account per entry of REVIEW_PLAYERS, in order. */
  players: readonly ReviewAccount[]
  /** The superadmin account; only the local set (0) has one. */
  admin?: ReviewAccount
  /** Accounts that join no Campaign. */
  spares: readonly ReviewAccount[]
  /** Operator step: sets an account's tier. The GM tier's hosted-Campaign limit fits every review Campaign. */
  setTier: (email: string, tier: 'GM' | 'FREE') => Promise<void>
  /** Operator step: promotes the admin account to superadmin (deployment-admin `authAdmin:setRole`). */
  grantSuperadmin: (email: string) => Promise<void>
  /** Closes a finished Campaign's room where a harness would otherwise keep every room open; a live backend closes idle rooms itself. */
  releaseRoom?: (campaignId: string) => Promise<void>
  /** Publishes what the room holds to Convex: a running table saves only at save points (D90). */
  checkpoint: (campaignId: string) => Promise<void>
  /** Builds the Campaign's content snapshots where nothing schedules them (convex-test); a live backend builds its own. */
  buildSnapshots?: (campaignId: string) => Promise<void>
  /** Runs once the Campaign has its players and before its Run: chat is a Convex command only until the live table holds authority. */
  beforeRun?: (campaignId: string) => Promise<void>
  log: (message: string) => void
}

export type ReviewSeedResult = { created: string[]; skipped: string[] }

/** A stable, v4-shaped id for a review record, so a rebuild after a reset reuses the same ids. */
export function reviewId(slug: string): string {
  const hex = createHash('sha256').update(`artificer-review:${slug}`).digest('hex')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`
}

/** Class publication runs as an action, so the story account's client calls actions too. */
export type StoryClient = DevelopmentClient & Pick<ConvexHttpClient, 'action'>

/**
 * The story-data step (D221): what Storybook backend stories read beyond the deploy and SRD seed,
 * made through product commands at the fixed ids in `STORY_RECORDS`. It runs after the review data locally and
 * before the stories in the `storybook-backend-browser` proof, and saves `STORY_DRAFT_ONLY` as a
 * never-activated draft. `connect` signs in as the account and
 * returns its client. A re-run keeps every record a previous run finished.
 */
export async function seedStoryData(
  connect: (spec: ReviewAccountSpec) => Promise<StoryClient>,
  /** The story Characters copy more content than a free account may own, so the account is promoted while they are built. */
  setTier: (email: string, tier: 'GM' | 'FREE') => Promise<void>,
  room: StoryRoom,
  /** Operator step: promotes the account to superadmin, as the review data does for its admin. */
  grantSuperadmin: (email: string) => Promise<void>,
  /** One step toward delivering queued notifications: the backend's own dispatcher runs each minute. */
  deliverNotifications: () => Promise<void> = () =>
    new Promise((resolve) => setTimeout(resolve, 2_000))
): Promise<void> {
  const reader = await connect(REVIEW_STORY_READER)
  const readerEmail = reviewAccountEmail(REVIEW_STORY_READER)
  for (const { subjectKind, masterId, ownedActive, ownedDraft } of Object.values(STORY_RECORDS)) {
    await activateStoryCopy(reader, subjectKind, masterId, ownedActive)
    await seedDraftOnActive(reader, subjectKind, masterId, ownedDraft)
  }
  await seedStoryDraftOnly(reader)
  await seedStoryDefinitions(reader)
  const host = await connect(REVIEW_STORY_HOST)
  const campaignId = await seedStoryCampaign(reader, host, room)
  await seedStoryPlayerCampaign(host, reader, room, STORY_PLAYER_CAMPAIGN)
  await seedStoryPlayerCampaign(
    await connect(REVIEW_STORY_OPEN_HOST),
    reader,
    room,
    STORY_OPEN_CAMPAIGN
  )
  await seedStoryPlayerCampaign(
    await connect(REVIEW_STORY_SHOVE_HOST),
    reader,
    room,
    STORY_SHOVE_CAMPAIGN
  )
  await seedStoryShowingCampaign(await connect(REVIEW_STORY_SHOWING_HOST), reader)
  await setTier(readerEmail, 'GM')
  await seedStoryCharacters(reader)
  // The Campaign stories read the plan limits of a free account.
  await setTier(readerEmail, 'FREE')
  await seedStorySocial(
    {
      reader,
      peer: await connect(REVIEW_STORY_PEER),
      blocked: await connect(REVIEW_STORY_BLOCKED),
      admin: await connect(REVIEW_ADMIN)
    },
    grantSuperadmin,
    campaignId,
    deliverNotifications
  )
}

/** A marketing map image, kept with the marketing page that ships its optimized copy. */
function mapImagePath(file: string): string {
  return fileURLToPath(new URL(`../../web/src/marketing/assets/maps/${file}`, import.meta.url))
}

/**
 * The marketing scenario (RELEASE-9): `MARKETING_SCENARIO` built by the review-data scenario builder
 * on three accounts of its own, so no story account or story test sees it. A Campaign that is already
 * finished is kept.
 */
export async function seedMarketingData(
  connect: (spec: ReviewAccountSpec) => Promise<StoryClient>,
  setTier: (email: string, tier: 'GM' | 'FREE') => Promise<void>,
  room: StoryRoom
): Promise<void> {
  const account = async (spec: ReviewAccountSpec): Promise<ReviewAccount> => {
    const client = await connect(spec)
    const { userId } = await client.query(api.account.identity, {})
    return { client, userId, username: spec.username, email: reviewAccountEmail(spec) }
  }
  const gm = await account(REVIEW_MARKETING_GM)
  const players = [
    await account(REVIEW_MARKETING_PLAYERS[0]),
    await account(REVIEW_MARKETING_PLAYERS[1])
  ]
  const existing = await findCampaign(gm.client, MARKETING_SCENARIO.campaign)
  if (existing) {
    assert.ok(
      await isFinished(gm.client, existing),
      `Marketing Campaign "${MARKETING_SCENARIO.campaign}" is incomplete; reset the local backend and run again.`
    )
    return
  }
  for (const { email } of [gm, ...players]) await setTier(email, 'GM')
  // The scenario's steps type their dice, which the room reads from each roller's preference.
  for (const { client } of [gm, ...players])
    await client.mutation(api.account.setAutoRollDice, { autoRollDice: false })
  await buildScenario(
    {
      gm,
      players,
      spares: [],
      setTier,
      grantSuperadmin: async () => {},
      checkpoint: room.checkpoint,
      buildSnapshots: room.buildSnapshots,
      releaseRoom: room.releaseRoom,
      beforeRun: (campaignId) => seedMarketingChat(gm, players, campaignId),
      log: () => {}
    },
    MARKETING_SCENARIO
  )
  // The GM's own homebrew spell, an Active copy of Fireball with an edit waiting in the Builder.
  await seedDraftOnActive(
    gm.client,
    'SPELL',
    MARKETING_HOMEBREW_SPELL.masterId,
    MARKETING_HOMEBREW_SPELL
  )
  await seedMarketingNotes(gm)
}

/** The shared notes the marketing captures show on the Campaign page (RELEASE-9). */
async function seedMarketingNotes(gm: ReviewAccount) {
  const campaignId = await findCampaign(gm.client, MARKETING_SCENARIO.campaign)
  assert.ok(campaignId, `Marketing Campaign "${MARKETING_SCENARIO.campaign}" was not built.`)
  for (const note of MARKETING_NOTES)
    await gm.client.mutation(api.campaigns.notebooks.create, {
      campaignId,
      visibility: 'SHARED',
      ...note
    })
}

/** The table chat the marketing captures show (RELEASE-9). */
async function seedMarketingChat(
  gm: ReviewAccount,
  players: readonly ReviewAccount[],
  campaignId: string
) {
  for (const { author, body } of MARKETING_CHAT) {
    const speaker = author === 'gm' ? gm : players[author]
    assert.ok(speaker, 'A marketing chat line names a missing account.')
    await speaker.client.mutation(api.campaigns.chat.send, {
      campaignId,
      room: 'TABLE',
      mode: 'OOC',
      body,
      clientNonce: crypto.randomUUID()
    })
  }
}

/**
 * What the story seed needs of the room, which holds a started Run until a save point (D90): the
 * harness or deployment publishes it to Convex and, where it would otherwise stay open, closes it.
 */
export type StoryRoom = {
  checkpoint: (campaignId: string) => Promise<void>
  releaseRoom?: (campaignId: string) => Promise<void>
  /** Builds the Campaign's content snapshots where nothing schedules them (convex-test). */
  buildSnapshots?: (campaignId: string) => Promise<void>
}

/** Saves `STORY_DRAFT_ONLY` as a never-activated draft unless a previous run already did. */
async function seedStoryDraftOnly(client: StoryClient) {
  const { subjectKind, subjectId, label, payload } = STORY_DRAFT_ONLY
  if (await client.query(api.content.drafts.get, { subjectKind, subjectId })) return
  await client.mutation(api.content.drafts.save, {
    subjectKind,
    subjectId,
    systemId: srdSystemRecord.id,
    label,
    payload
  })
}

async function findOrCreateStoryCampaign(client: StoryClient, name: string): Promise<string> {
  return (
    (await findCampaign(client, name)) ??
    (
      await client.mutation(api.campaigns.create.create, {
        name,
        format: 'ONGOING',
        toneTags: ['HEROIC'],
        contentMaturity: 'STANDARD',
        gameSystemId: srdSystemRecord.id,
        primaryRulesCatalogueId: SRD_RULES_CATALOGUE.id
      })
    ).id
  )
}

/**
 * Authors the story Sense definitions: one left new, one with a saved draft, one published. A
 * definition is created only while none carries its label, and each later step runs only while its
 * state is unreached, so a re-run keeps what a previous run finished.
 */
async function seedStoryDefinitions(client: StoryClient) {
  const { fresh, drafted, published } = STORY_DEFINITIONS
  for (const { label, description } of [fresh, drafted, published]) {
    const existing = await findStoryDefinition(client, label)
    const workspace =
      existing ??
      (await client.mutation(definitionReferences.create, {
        gameSystemId: srdSystemRecord.id,
        definitionFamilyKey: 'sense',
        label,
        description
      }))
    if (label === fresh.label || workspace.currentVersion !== null) continue
    const withDraft =
      workspace.draftVersion === null
        ? await client.mutation(definitionReferences.saveDraft, {
            definitionId: workspace.id,
            expectedDefinitionVersion: workspace.version,
            expectedDraftVersion: null,
            document: senseReusableDefinitionDocumentDtoSchema.parse({
              schemaVersion: 1,
              kind: 'SENSE',
              id: workspace.id,
              gameSystemId: srdSystemRecord.id,
              capabilities: [
                {
                  channel: 'VISUAL',
                  accessGrade: 'PRECISE',
                  satisfies: ['DETECT', 'LOCATE', 'PRECISE', 'SEE'],
                  illuminationAccess: 'DIM',
                  obscurementAccess: 'NONE',
                  perceivesInvisible: false,
                  physicalConstraints: ['LINE_OF_EFFECT']
                }
              ]
            })
          })
        : workspace
    if (label !== published.label) continue
    assert.ok(withDraft.draftVersion !== null, 'Story definition ${label} has no draft.')
    await client.mutation(definitionReferences.publish, {
      definitionId: withDraft.id,
      expectedDefinitionVersion: withDraft.version,
      expectedDraftVersion: withDraft.draftVersion
    })
  }
}

async function findStoryDefinition(client: StoryClient, label: string) {
  let cursor: string | null = null
  for (;;) {
    const page: {
      page: { id: string; label: string }[]
      isDone: boolean
      continueCursor: string
    } = await client.query(api.content.definitions.list, {
      gameSystemId: srdSystemRecord.id,
      cursor,
      limit: 10
    })
    const match = page.page.find((definition) => definition.label === label)
    if (match) return client.query(definitionReferences.get, { definitionId: match.id })
    if (page.isDone) return null
    cursor = page.continueCursor
  }
}

/**
 * Hosts a story Campaign with its play settings, Encounter Blueprint and prepared Run. Each step
 * replays harmlessly: the Blueprint and Run are keyed by fixed command ids and settings are
 * written only while unset.
 */
async function prepareStoryRun(
  client: StoryClient,
  { slug, name, blueprintName, enemyLabel, playSettings, creatures }: StoryCampaignSpec
) {
  const campaignId = await findOrCreateStoryCampaign(client, name)
  const current = await client.query(api.campaigns.playSettings.get, { campaignId })
  if (current.quorum !== playSettings.quorum) {
    const { version, updatedAt: _updatedAt, ...fields } = current
    const options = await client.query(api.campaigns.playSettings.options, { campaignId })
    const policy = options.initiativePolicies[0]
    assert.ok(policy, 'The story Campaign is offered no initiative policy.')
    await client.mutation(api.campaigns.playSettings.save, {
      ...fields,
      ...playSettings,
      expectedVersion: version,
      safetyPractices: ['SESSION_ZERO'],
      automationMode: 'ASSISTED',
      initiativePolicyDefinitionId: policy.definitionId,
      initiativeTieDefinitionId: policy.defaultTieResolverDefinitionId,
      optionalCombatRuleDefinitionIds: options.optionalCombatRules
        .slice(0, 1)
        .map((rule) => rule.definitionId)
    })
  }
  const blueprint = await client.mutation(api.encounters.blueprints.create, {
    gameSystemId: srdSystemRecord.id,
    name: blueprintName,
    commandId: reviewId(`${slug}-blueprint`),
    enemies: [
      { kind: 'CUSTOM', label: enemyLabel, maxHitPoints: 22 },
      ...(creatures ?? []).map(({ enemy }) => enemy)
    ]
  })
  const run = await client.mutation(api.encounters.runs.create, {
    campaignId,
    blueprintId: blueprint.id,
    commandId: reviewId(`${slug}-run`)
  })
  assert.equal(run.actors.length, 1 + (creatures ?? []).length, 'The story Run lost a creature.')
  // The Run does not keep the Blueprint's order, so each actor is found by its label, or a creature
  // taken from the SRD by its source; creatures of one source are interchangeable.
  const actor = run.actors.find(({ label }) => label === enemyLabel)
  assert.ok(actor, 'The story Run has no creature.')
  const unclaimed = run.actors.filter((candidate) => candidate !== actor)
  const crowd = (creatures ?? []).map(({ enemy }) => {
    const index = unclaimed.findIndex((candidate) =>
      enemy.kind === 'CUSTOM'
        ? candidate.kind === 'CUSTOM' && candidate.label === enemy.label
        : candidate.kind === 'CREATURE' && candidate.sourceId === enemy.sourceId
    )
    const [claimed] = index < 0 ? [] : unclaimed.splice(index, 1)
    assert.ok(claimed, 'The story Run lost a creature.')
    return claimed
  })
  return { campaignId, run, actor, crowd }
}

/**
 * Hosts the story Campaign and fills what its stories read: the story host joined as its one
 * player (the GM's fog controls list the Campaign's players), a loot table on the Run's creature,
 * then the Run started and presented, returning the Campaign's id. The Run is started, presented
 * and bound only while it is still prepared.
 */
async function seedStoryCampaign(
  client: StoryClient,
  host: StoryClient,
  room: StoryRoom
): Promise<string> {
  const { campaignId, run, actor } = await prepareStoryRun(client, STORY_CAMPAIGN)
  if (!(await findCampaign(host, STORY_CAMPAIGN.name)))
    await admitPlayers(
      { client },
      campaignId,
      [{ client: host, username: REVIEW_STORY_HOST.username }],
      REVIEW_PLAYERS.length
    )
  const { lootTable } = STORY_CAMPAIGN
  const owner = {
    kind: 'ENCOUNTER_ACTOR',
    campaignId,
    encounterId: run.id,
    actorId: actor.id
  } as const
  const loot = await client.query(api.loot.tables.get, { owner })
  if (loot.version === 0) {
    const coin = srdSystemRecord.currencies[0]
    assert.ok(coin, 'The SRD System defines no currency.')
    await client.mutation(api.loot.tables.save, {
      owner,
      expectedVersion: loot.version,
      tables: [
        {
          id: crypto.randomUUID(),
          name: lootTable.name,
          ranges: [
            { id: crypto.randomUUID(), min: 1, max: 10, entries: [] },
            {
              id: crypto.randomUUID(),
              min: 11,
              max: null,
              entries: [{ kind: 'COIN', denominationId: coin.id, amount: lootTable.coinAmount }]
            }
          ]
        }
      ]
    })
  }
  const preparedBlueprint = await client.mutation(api.encounters.blueprints.create, {
    gameSystemId: srdSystemRecord.id,
    name: STORY_CAMPAIGN.preparedBlueprintName,
    commandId: reviewId('story-prepared-blueprint'),
    enemies: [{ kind: 'CUSTOM', label: STORY_CAMPAIGN.enemyLabel, maxHitPoints: 22 }]
  })
  await client.mutation(api.encounters.runs.create, {
    campaignId,
    blueprintId: preparedBlueprint.id,
    commandId: reviewId('story-prepared-run')
  })
  const { userId } = await client.query(api.account.identity, {})
  await presentStoryRun(
    client,
    room,
    STORY_CAMPAIGN,
    { campaignId, run, actor, crowd: [] },
    { client, userId }
  )
  return campaignId
}

/**
 * Hosts a Campaign the story reader plays in: the reader joins it through the invitation commands,
 * and its presented Scene gives the reader a token it controls (the reader's own Character waits on
 * the story Characters, so the token stands for none).
 */
async function seedStoryPlayerCampaign(
  host: StoryClient,
  reader: StoryClient,
  room: StoryRoom,
  campaign: StoryCampaignSpec
) {
  const prepared = await prepareStoryRun(host, campaign)
  if (!(await findCampaign(reader, campaign.name)))
    await admitPlayers(
      { client: host },
      prepared.campaignId,
      [{ client: reader, username: REVIEW_STORY_READER.username }],
      1
    )
  const { userId } = await reader.query(api.account.identity, {})
  await presentStoryRun(host, room, campaign, prepared, { client: reader, userId })
}

/**
 * Starts the prepared Run, presents the Campaign's Scene (the creature's token bound to its actor,
 * an unbound ally token that the ally's player controls), binds the Run to it and publishes the room.
 */
async function presentStoryRun(
  client: StoryClient,
  room: StoryRoom,
  {
    slug,
    name,
    scene,
    zones,
    shownScene,
    enemyState,
    enemyVision,
    creatures = [],
    shove
  }: StoryCampaignSpec,
  { campaignId, run, actor, crowd: crowdActors }: Awaited<ReturnType<typeof prepareStoryRun>>,
  ally: { client: StoryClient; userId: string }
) {
  if (run.status !== 'PREPARED') return
  const conditionRefs = (codes: readonly string[]) =>
    codes.map((code) => {
      const type = srdSystemRecord.conditionTypes.find((candidate) => candidate.code === code)
      assert.ok(type, `The SRD has no condition type ${code}.`)
      return { conditionTypeId: type.id }
    })
  const crowd = crowdActors.map((crowdActor, index) => ({
    actor: crowdActor,
    spec: creatures[index]!
  }))
  await room.buildSnapshots?.(campaignId)
  await awaitSnapshotHeads(client, srdSystemRecord.id)
  const execute: ExecuteCommand = (command) => client.mutation(executeEncounterCommand, { command })
  // Optional rules are switched on while the Run is still prepared, before START.
  const optionalRuleIds = [
    ...(crowd.some(({ spec }) => spec.morale) ? [optionalCombatDefinitionId('MORALE')] : []),
    ...(shove ? [optionalCombatDefinitionId('SHOVE_ASIDE')] : [])
  ]
  const created =
    optionalRuleIds.length > 0
      ? {
          id: run.id,
          version: (
            await execute({
              type: 'REPLACE_OPTIONAL_COMBAT_RULES',
              encounterId: run.id,
              commandId: crypto.randomUUID(),
              expectedVersion: run.version,
              definitionIds: optionalRuleIds
            })
          ).projection.version
        }
      : run
  // The shove's dice wait for the player and the GM to enter them; the room reads each roller's
  // preference when it opens at START, and the preferences are restored once the shove is seeded.
  const rollers = shove ? [client, ally.client] : []
  for (const roller of rollers)
    await roller.mutation(api.account.setAutoRollDice, { autoRollDice: false })
  const started = await startRun(execute, created, name)
  const presented = await presentRunScene(client, {
    campaignId,
    run: started,
    name: scene.name,
    board: scene.board,
    tokens: [
      {
        actorId: actor.id,
        label: actor.label,
        position: scene.enemyPosition,
        tokenId: reviewId(`${slug}-scene-enemy-token`),
        controlledBy: [],
        squares: 1,
        hidden: false,
        vision: enemyVision
      },
      {
        actorId: null,
        label: scene.allyLabel,
        position: scene.allyPosition,
        tokenId: reviewId(`${slug}-scene-ally-token`),
        controlledBy: [ally.userId],
        squares: 1,
        hidden: false
      },
      ...crowd.map(({ actor: crowdActor, spec }, index) => ({
        actorId: crowdActor.id,
        label: spec.tokenLabel ?? crowdActor.label,
        position: spec.position,
        tokenId: reviewId(`${slug}-scene-creature-${index}-token`),
        controlledBy: [],
        squares: 1,
        hidden: spec.hidden === true
      }))
    ]
  })
  let version = presented.run.version
  for (const { label, point, radiusFeet, spotDc } of zones) {
    const placed = await execute({
      type: 'PLACE_ZONE',
      encounterId: run.id,
      commandId: crypto.randomUUID(),
      expectedVersion: version,
      point,
      zone: {
        id: crypto.randomUUID(),
        effectKind: 'MANIFEST',
        manifestKind: 'ZONE',
        attachmentKind: 'PLACED_SPACE',
        label,
        shape: {
          id: crypto.randomUUID(),
          shapeKind: 'CIRCLE',
          radius: { amount: radiusFeet, unit: 'FEET' }
        },
        components: []
      },
      ...(spotDc ? { spotDc } : {})
    })
    version = placed.projection.version
  }
  const conditioned = [
    ...(enemyState
      ? [
          {
            actorId: actor.id,
            currentHitPoints: enemyState.currentHitPoints,
            conditionCodes: enemyState.conditionCodes
          }
        ]
      : []),
    ...crowd.flatMap(({ actor: crowdActor, spec }) =>
      spec.conditionCodes ? [{ actorId: crowdActor.id, conditionCodes: spec.conditionCodes }] : []
    )
  ]
  for (const { actorId, conditionCodes, ...hitPoints } of conditioned) {
    const updated = await execute({
      type: 'UPDATE_ACTOR',
      encounterId: run.id,
      commandId: crypto.randomUUID(),
      expectedVersion: version,
      actorId,
      ...hitPoints,
      conditions: conditionRefs(conditionCodes)
    })
    version = updated.projection.version
  }
  for (const { actor: crowdActor, spec } of crowd) {
    if (!spec.morale) continue
    const checked = await execute({
      type: 'MORALE_SAVE',
      encounterId: run.id,
      commandId: crypto.randomUUID(),
      expectedVersion: version,
      actorId: crowdActor.id,
      triggerKind: spec.morale.triggerKind,
      leaderActorId: null,
      overwhelmingOpposition: false,
      escapePossible: true,
      roll: { kind: 'AUTO_ROLL' },
      visibility: 'PUBLIC'
    })
    const confirmed = await execute({
      type: 'CONFIRM_MORALE',
      encounterId: run.id,
      commandId: crypto.randomUUID(),
      expectedVersion: checked.projection.version,
      actorId: crowdActor.id,
      disposition: spec.morale.disposition
    })
    version = confirmed.projection.version
  }
  if (shove) {
    const shoveParty = (index: number) => ({
      id: crowd[index]!.actor.id,
      tokenId: reviewId(`${slug}-scene-creature-${index}-token`)
    })
    await seedStoryShove({
      gm: client,
      player: ally,
      encounterId: run.id,
      sceneId: presented.sceneId,
      version,
      shover: shoveParty(shove.shover),
      target: shoveParty(shove.target),
      option: shove.option,
      checkpoint: () => room.checkpoint(campaignId)
    })
    for (const roller of rollers)
      await roller.mutation(api.account.setAutoRollDice, { autoRollDice: true })
  }
  if (shownScene)
    await createShownScene(client, campaignId, shownScene.name, scene.board.ambientIllumination)
  await room.checkpoint(campaignId)
  await room.releaseRoom?.(campaignId)
}

/** Builds each story Character through the Builder commit once; a Character that exists is kept. */
async function seedStoryCharacters(reader: StoryClient) {
  const { fighter, multiclass, caster, draftPending, astralHolder } = STORY_CHARACTERS
  const exists = async (characterId: string) =>
    Boolean(await reader.query(api.characters.sheet.get, { id: characterId }))
  if (!(await exists(fighter.characterId)))
    // Granted Class proficiencies only: chosen ones need Builder choices this seed does not make.
    await createDevelopmentCharacter(
      reader,
      fighter.characterId,
      {
        proficiencies: fighterClass.proficiencies?.filter(
          ({ selectionKind }) => selectionKind === 'GRANTED'
        )
      },
      fighter.label
    )
  // The Status stories open a held Condition, which a Character gains through the Sheet command.
  const sheet = await reader.query(api.characters.sheet.get, { id: fighter.characterId })
  const poisoned = sheet?.reference.conditionOptions.find(({ label }) => label === 'Poisoned')
  assert.ok(sheet && poisoned, 'The story Fighter must read the System Poisoned Condition.')
  if (!sheet.overview.conditions.some(({ conditionTypeId }) => conditionTypeId === poisoned.id))
    await reader.mutation(api.characters.sheetCommands.execute, {
      id: fighter.characterId,
      command: {
        type: 'ADD_CONDITION',
        commandId: crypto.randomUUID(),
        expectedVersion: sheet.meta.streamVersion,
        conditionTypeId: poisoned.id
      }
    })
  await seedStoryExtras(reader, fighter.characterId)
  if (!(await exists(multiclass.characterId)))
    await createDevelopmentCharacter(reader, multiclass.characterId, {}, multiclass.label, {
      source: wizardClass,
      spells: [
        fireBolt,
        light,
        mageHand,
        magicMissile,
        shield,
        burningHands,
        sleep,
        mageArmor,
        identify
      ]
    })
  await seedStoryPreparedSpells(reader, multiclass.characterId)
  await seedStorySpellNote(reader, multiclass.characterId)
  if (!(await exists(caster.characterId)))
    await createDevelopmentSpellCharacter(
      reader,
      caster.characterId,
      undefined,
      undefined,
      undefined,
      undefined,
      caster.label
    )
  // The Spells story opens spent slots, which a Character spends through the Sheet command.
  const casterSheet = await reader.query(api.characters.sheet.get, { id: caster.characterId })
  assert.ok(casterSheet, 'The story caster must read its Sheet.')
  let casterVersion = casterSheet.meta.streamVersion
  for (const { slotKey, remaining } of casterSheet.spells.slots)
    for (let spent = 0; spent < remaining; spent += 1)
      ({ streamVersion: casterVersion } = await reader.mutation(
        api.characters.sheetCommands.execute,
        {
          id: caster.characterId,
          command: {
            type: 'USE_SPELL_SLOT',
            commandId: crypto.randomUUID(),
            expectedVersion: casterVersion,
            slotKey
          }
        }
      ))
  if (!(await exists(draftPending.characterId)))
    await createDevelopmentCharacter(reader, draftPending.characterId, {}, draftPending.label)
  // Reopening an active Character in the Builder, as its Edit action does, leaves a draft waiting.
  if (!(await reader.query(api.characters.drafts.get, { id: draftPending.characterId })))
    await reader.mutation(api.characters.drafts.create, {
      id: draftPending.characterId,
      systemId: srdSystemRecord.id
    })
  await seedStoryAstralHolder(reader, astralHolder.characterId, astralHolder.label)
}

/** A Sheet command without the fields the executor stamps. */
type UnsentSheetCommand<Command = CharacterSheetCommandInputDto> = Command extends unknown
  ? Omit<Command, 'commandId' | 'expectedVersion'>
  : never

/** The Inventory stories open a published homebrew weapon carried attuned with one charge spent, which a Character gains through the Sheet commands. */
async function seedStoryAstralHolder(reader: StoryClient, characterId: string, label: string) {
  const { subjectKind, subjectId, label: weaponLabel, payload } = STORY_HELD_EQUIPMENT
  if (!(await reader.query(api.characters.sheet.get, { id: characterId })))
    await createDevelopmentCharacter(reader, characterId, {}, label)
  if (!(await reader.query(api.content.details.get, { subjectKind, id: subjectId }))?.item) {
    const draft = await reader.mutation(api.content.drafts.save, {
      subjectKind,
      subjectId,
      systemId: srdSystemRecord.id,
      label: weaponLabel,
      payload
    })
    assert.ok(draft.updatedAt, `Story weapon ${weaponLabel} has no draft to publish.`)
    await reader.mutation(api.content.publication.publishDraft, {
      subjectKind,
      subjectId,
      expectedDraftUpdatedAt: draft.updatedAt
    })
  }
  const read = async () => {
    const sheet = await reader.query(api.characters.sheet.get, { id: characterId })
    assert.ok(sheet, 'The story Astral holder must read its Sheet.')
    return sheet
  }
  const execute = async (command: UnsentSheetCommand) =>
    reader.mutation(api.characters.sheetCommands.execute, {
      id: characterId,
      command: {
        ...command,
        commandId: crypto.randomUUID(),
        expectedVersion: (await read()).meta.streamVersion
      }
    })
  const held = () =>
    read().then((sheet) => sheet.inventory.items.find((item) => item.equipmentId === subjectId))
  if (!(await held()))
    await execute({ type: 'ADD_INVENTORY_ITEM', equipmentId: subjectId, quantity: 1 })
  const item = await held()
  assert.ok(item, 'The story Astral holder lost its weapon.')
  if (!item.equippedSlot) await execute({ type: 'EQUIP_ITEM', itemId: item.id })
  if (!(await held())?.attuned) await execute({ type: 'ATTUNE_ITEM', itemId: item.id })
  const charges = (await read()).resources.items.find(
    ({ owner }) => owner.kind === 'ITEM_INSTANCE' && owner.itemInstanceId === item.id
  )
  assert.ok(charges, 'The story weapon grants no charges.')
  if (charges.used === 0) await execute({ type: 'USE_SHEET_RESOURCE', owner: charges.owner })
}

/** The Extras stories open a companion and a vehicle, which a Character gains through the Sheet command. */
async function seedStoryExtras(reader: StoryClient, characterId: string) {
  const read = async () => {
    const sheet = await reader.query(api.characters.sheet.get, { id: characterId })
    assert.ok(sheet, 'The story Fighter must read its Sheet.')
    return sheet
  }
  const catalogued = async (kind: 'CREATURE' | 'VEHICLE', label: string) => {
    const { items } = await reader.query(api.characters.extraOptions.list, {
      id: characterId,
      kind,
      query: label,
      limit: 25
    })
    const option = items.find((item) => item.label === label)
    assert.ok(option, `The System has no ${kind} ${label} to add as an extra.`)
    return option.id
  }
  if (!(await read()).extras.items.some(({ kind }) => kind === 'COMPANION')) {
    const creatureId = await catalogued('CREATURE', 'Owl')
    await reader.mutation(api.characters.sheetCommands.execute, {
      id: characterId,
      command: {
        type: 'ADD_SHEET_EXTRA',
        commandId: crypto.randomUUID(),
        expectedVersion: (await read()).meta.streamVersion,
        extra: { kind: 'COMPANION', creatureId, originKind: 'SUMMONED' }
      }
    })
    const sheet = await read()
    const companion = sheet.extras.items.find(({ kind }) => kind === 'COMPANION')
    assert.ok(companion, 'The story Fighter lost its companion.')
    await reader.mutation(api.characters.sheetCommands.execute, {
      id: characterId,
      command: {
        type: 'UPDATE_SHEET_EXTRA',
        commandId: crypto.randomUUID(),
        expectedVersion: sheet.meta.streamVersion,
        extra: { kind: 'COMPANION', extraId: companion.id, customName: 'Ferdinand' }
      }
    })
  }
  if (!(await read()).extras.items.some(({ kind }) => kind === 'VEHICLE'))
    await reader.mutation(api.characters.sheetCommands.execute, {
      id: characterId,
      command: {
        type: 'ADD_SHEET_EXTRA',
        commandId: crypto.randomUUID(),
        expectedVersion: (await read()).meta.streamVersion,
        extra: { kind: 'VEHICLE', vehicleId: await catalogued('VEHICLE', 'Sailing Ship') }
      }
    })
}

/** A Wizard's spellbook lists known spells; the Spells section shows only those the Wizard prepared. */
async function seedStoryPreparedSpells(reader: StoryClient, characterId: string) {
  const read = async () => {
    const panel = await reader.query(api.characters.panels.get, {
      id: characterId,
      target: { kind: 'SPELLS' }
    })
    assert.ok(panel?.kind === 'SPELLS', 'The story multiclass must read its Spells panel.')
    return panel.groups.flatMap((group) => group.sources)
  }
  const sources = await read()
  const chosen = STORY_PREPARED_SPELLS.map((label) => {
    const source = sources.find((candidate) => candidate.label === label && candidate.canPrepare)
    assert.ok(source?.preparationClassId, `The story multiclass cannot prepare ${label}.`)
    return { ...source, preparationClassId: source.preparationClassId }
  })
  if (chosen.every(({ prepared }) => prepared)) return
  const sheet = await reader.query(api.characters.sheet.get, { id: characterId })
  assert.ok(sheet, 'The story multiclass must read its Sheet.')
  await reader.mutation(api.characters.sheetCommands.execute, {
    id: characterId,
    command: {
      type: 'SET_PREPARED_SPELLS',
      commandId: crypto.randomUUID(),
      expectedVersion: sheet.meta.streamVersion,
      classId: chosen[0]!.preparationClassId,
      spellIds: chosen.map(({ spellId }) => spellId)
    }
  })
}
/** The Spell inspector's configured-customization story opens Burning Hands with a note on its source. */
async function seedStorySpellNote(reader: StoryClient, characterId: string) {
  const sheet = await reader.query(api.characters.sheet.get, { id: characterId })
  const source = sheet?.spells.spells
    .find(({ label }) => label === 'Burning Hands')
    ?.sources?.find(({ source: { sourceKind } }) => sourceKind === 'CLASS')
  assert.ok(sheet && source, 'The story multiclass must read a Class source for Burning Hands.')
  if (source.notes === undefined)
    await reader.mutation(api.characters.sheetCommands.execute, {
      id: characterId,
      command: {
        type: 'UPDATE_SPELL_SOURCE_CUSTOMIZATION',
        commandId: crypto.randomUUID(),
        expectedVersion: sheet.meta.streamVersion,
        source: source.source,
        notes: STORY_SPELL_NOTE
      }
    })
}

function optionalCombatDefinitionId(
  kind: (typeof SRD_OPTIONAL_COMBAT_DEFINITIONS)[number]['document']['kind']
): string {
  const rule = SRD_OPTIONAL_COMBAT_DEFINITIONS.find(
    (definition) => definition.document.kind === kind
  )
  assert.ok(rule, `The SRD publishes no ${kind} rule.`)
  return rule.id
}

/**
 * The GM hands the shover to the player, who shoves the target with `option` (D157). The player's
 * d20s show 20 and the GM's defending check 1, so the shover wins and the Run waits on the player's
 * pick of where the target lands, which is left pending.
 */
async function seedStoryShove({
  gm,
  player,
  encounterId,
  sceneId,
  version,
  shover,
  target,
  option,
  checkpoint
}: {
  gm: StoryClient
  player: { client: StoryClient; userId: string }
  encounterId: string
  sceneId: string
  version: number
  shover: { id: string; tokenId: string }
  target: { id: string; tokenId: string }
  option: string
  checkpoint: () => Promise<void>
}) {
  const gmExecute: ExecuteCommand = (command) => gm.mutation(executeEncounterCommand, { command })
  // A friendly shover makes the shove hostile to the target, as at the table.
  let projection = encounterGmProjectionDtoSchema.parse(
    (
      await gmExecute({
        type: 'UPDATE_ACTOR',
        encounterId,
        commandId: crypto.randomUUID(),
        expectedVersion: version,
        actorId: shover.id,
        controllerUserIds: [player.userId],
        disposition: 'FRIENDLY'
      })
    ).projection
  )
  if (projection.currentActorId !== shover.id)
    projection = encounterGmProjectionDtoSchema.parse(
      (
        await gmExecute({
          type: 'SET_CURRENT_ACTOR',
          encounterId,
          commandId: crypto.randomUUID(),
          expectedVersion: projection.version,
          actorId: shover.id
        })
      ).projection
    )
  const choices = await gm.query(actionChoices, {
    encounterId,
    expectedVersion: projection.version,
    actorId: shover.id
  })
  const shove = choices?.basicActionChoices.flatMap((choice) => {
    const picked =
      choice.target.kind === 'ACTOR'
        ? choice.target.choiceOptions?.find(({ label }) => label === option)
        : undefined
    return picked ? [{ actionId: choice.id, choiceOptionId: picked.id }] : []
  })[0]
  assert.ok(shove, `The shover has no "${option}" basic action.`)
  const { version: expectedSceneVersion } = await gm.query(api.scenes.recipientReads.header, {
    sceneId
  })
  const answer = (
    client: StoryClient,
    pending: { occurrenceId: string; occurrenceVersion: number; encounterVersion: number },
    resolution: Resolution
  ) =>
    client.mutation(executeEncounterCommand, {
      command: {
        type: 'RESOLVE_RULE_OCCURRENCE',
        encounterId,
        commandId: crypto.randomUUID(),
        expectedVersion: pending.encounterVersion,
        correlationId: null,
        occurrenceId: pending.occurrenceId,
        expectedOccurrenceVersion: pending.occurrenceVersion,
        resolution
      }
    })
  const issued = await player.client.mutation(executeEncounterCommand, {
    command: resolveEncounterActionInputDtoSchema.parse({
      type: 'RESOLVE_ACTION',
      encounterId,
      commandId: crypto.randomUUID(),
      expectedVersion: projection.version,
      actorId: shover.id,
      actionId: shove.actionId,
      target: { kind: 'ACTOR', actorId: target.id, choiceOptionId: shove.choiceOptionId },
      sceneContext: {
        sceneId,
        expectedSceneVersion,
        sourceTokenId: shover.tokenId,
        targetTokenId: target.tokenId
      },
      acknowledgedWarnings: [],
      acceptedWieldConflict: null,
      optionalCombatIntent: null
    })
  })
  const roll = issued.occurrence?.pending
  assert.ok(roll?.kind === 'D20_EVIDENCE', 'The shover rolls the contest first.')
  const faces = (rollMode: string, face: number) => (rollMode === 'NORMAL' ? [face] : [face, face])
  await answer(player.client, roll, {
    kind: 'ENTER_DICE',
    requestId: roll.request.requestId,
    rawFaces: faces(roll.request.rollMode, 20),
    rollMode: roll.request.rollMode
  })
  await checkpoint()
  const defence = await gm.query(api.encounters.pendingReads.pendingRuleOccurrence, {
    encounterId
  })
  assert.ok(defence?.kind === 'CONTEST_CHECK', 'The target defends the contest next.')
  const [check] = defence.checks
  assert.ok(check, 'The contest offers the target no check.')
  const defended = await answer(gm, defence, {
    kind: 'CONTEST_CHECK',
    requestId: defence.requestId,
    checkDefinitionId: check.checkDefinitionId,
    roll: {
      kind: 'ENTER_DICE',
      requestId: defence.requestId,
      rawFaces: faces(check.rollMode, 1),
      rollMode: check.rollMode
    }
  })
  assert.equal(
    defended.occurrence?.status === 'PENDING' ? defended.occurrence.pending?.kind : undefined,
    'FORCED_MOVEMENT_DESTINATION',
    'The won shove waits for where the target lands.'
  )
}

/**
 * Hosts the Campaign whose GM is showing a Scene to the reader through the real showing command (D87):
 * the reader joins it, and the Scene is created and shown only while nothing is on show.
 */
async function seedStoryShowingCampaign(host: StoryClient, reader: StoryClient) {
  const { name, shownScene } = STORY_SHOWING_CAMPAIGN
  const campaignId = await findOrCreateStoryCampaign(host, name)
  if (!(await findCampaign(reader, name)))
    await admitPlayers(
      { client: host },
      campaignId,
      [{ client: reader, username: REVIEW_STORY_READER.username }],
      1
    )
  if (await host.query(api.scenes.showings.current, { campaignId })) return
  const scene = await createShownScene(host, campaignId, shownScene.name, 'BRIGHT')
  await host.mutation(api.scenes.showings.show, { campaignId, sceneId: scene.liveSceneId })
}

/** An unpresented Scene on its own real map: what the GM shows to players (D87) without presenting it. */
async function createShownScene(
  client: StoryClient,
  campaignId: string,
  name: string,
  ambientIllumination: ReviewBoard['ambientIllumination']
) {
  const { createEncounterLifecycleScene } = await import('./developmentEncounterScenes')
  const token = (label: string, x: number) => ({
    id: crypto.randomUUID(),
    assetId: null,
    controlledByUserIds: [],
    height: 50,
    hidden: false,
    label,
    locked: false as const,
    position: { x, y: 100 },
    rotationDegrees: 0,
    senses: [],
    vision: null,
    width: 50
  })
  return createEncounterLifecycleScene({
    owner: client,
    campaignId,
    name,
    options: {
      fogMode: 'OFF',
      ambientIllumination,
      map: { width: 800, height: 600 },
      grid: {
        kind: 'SQUARE',
        origin: { x: 0, y: 0 },
        cellSize: 50,
        distancePerCell: 5,
        diagonalPolicy: 'EQUAL',
        unit: 'FEET'
      },
      tokens: [token('Story Shown Guard', 100), token('Story Shown Scout', 200)]
    }
  })
}

/**
 * The Social Hub state the story account sees, through product commands: its listing for the story
 * Campaign, an application and an invitation for the peer, and a report and block on the other
 * stranger, with the notifications those queue. The admin gets a Social profile and superadmin, so it
 * reads that report in the moderation queue. A step runs only while its result is missing; the
 * report waits on the block, which cannot be read back.
 */
async function seedStorySocial(
  {
    reader,
    peer,
    blocked,
    admin
  }: { reader: StoryClient; peer: StoryClient; blocked: StoryClient; admin: StoryClient },
  grantSuperadmin: (email: string) => Promise<void>,
  campaignId: string,
  deliverNotifications: () => Promise<void>
) {
  // The moderation queue admits a superadmin with an active Social profile, and the reader's report
  // below is what it lists.
  await admin.query(api.account.identity, {})
  await grantSuperadmin(reviewAccountEmail(REVIEW_ADMIN))
  // Another account's Social profile page resolves only for a public account.
  await peer.mutation(api.account.setProfileVisibility, { visibility: 'PUBLIC' })
  const firstPage = { paginationOpts: { cursor: null, numItems: 8 } }
  // The peer hosts a table of its own whose listing stays a draft: the state the listing editor
  // stories open, which the reader's open listing cannot show.
  const peerTable = await findOrCreateStoryCampaign(peer, STORY_SOCIAL.peerTableName)
  const peerListings = await peer.query(api.social.listings.listOwned, firstPage)
  if (!peerListings.page.some(({ title }) => title === STORY_SOCIAL.peerTableName))
    await createReviewListingDraft(peer, peerTable, REVIEW_PLAYERS.length)
  const owned = await reader.query(api.social.listings.listOwned, firstPage)
  const listing =
    owned.page.find(({ title }) => title === STORY_CAMPAIGN.name) ??
    (await openReviewListing(reader, campaignId, REVIEW_PLAYERS.length))
  assert.equal(listing.status, 'OPEN', 'The story listing is not open; reset the local backend.')
  const { listingPublicId } = listing

  const applications = await peer.query(api.social.admissionLists.listOwnApplications, {
    ...firstPage,
    group: 'PENDING'
  })
  if (!applications.page.some((application) => application.listingPublicId === listingPublicId)) {
    // The story host's acceptance of its seat notified the reader. The reader's bell shows only the
    // peer's application as new, so that earlier notice is seen before the application arrives.
    await awaitFeedItem(reader, 'SOCIAL_INVITATION_DECIDED', deliverNotifications)
    await reader.mutation(api.notifications.markAllSeen, {})
    await peer.mutation(api.social.applications.submit, {
      listingPublicId,
      message: STORY_SOCIAL.applicationMessage,
      expectedListingVersion: listing.version
    })
  }

  const invitations = await reader.query(api.social.admissionLists.listListingInvitations, {
    ...firstPage,
    listingPublicId,
    group: 'PENDING',
    asOf: new Date().toISOString()
  })
  if (
    !invitations.page.some(
      ({ recipientUsername }) => recipientUsername === REVIEW_STORY_PEER.username
    )
  )
    await reader.mutation(api.social.invitations.create, {
      target: {
        kind: 'LISTING',
        listingPublicId: listingPublicId,
        expectedListingVersion: listing.version
      },
      username: REVIEW_STORY_PEER.username
    })

  const { profilePublicId: blockedId } = await blocked.query(api.social.profiles.getEligibility, {})
  assert.ok(blockedId, 'The blocked story account has no Social profile.')
  const blocks = await reader.query(api.social.blockLists.list, firstPage)
  if (!blocks.page.some(({ profile }) => profile.profilePublicId === blockedId)) {
    await reader.mutation(api.social.reports.create, {
      input: {
        targetKind: 'PROFILE',
        targetPublicId: blockedId,
        reason: 'OTHER',
        details: STORY_SOCIAL.reportDetails
      }
    })
    await reader.mutation(api.social.blocks.create, { profilePublicId: blockedId })
  }

  await awaitFeedItem(reader, 'SOCIAL_APPLICATION_SUBMITTED', deliverNotifications)
  await awaitFeedItem(peer, 'SOCIAL_INVITATION_RECEIVED', deliverNotifications)
}

/** Waits for the queued notification to reach the account's feed, which the dispatcher fills. */
async function awaitFeedItem(
  client: StoryClient,
  kind: FunctionReturnType<typeof api.notifications.feed>['items'][number]['data']['kind'],
  deliverNotifications: () => Promise<void>
) {
  for (let attempt = 0; attempt < 60; attempt++) {
    const { items } = await client.query(api.notifications.feed, {})
    if (items.some(({ data }) => data.kind === kind)) return
    await deliverNotifications()
  }
  throw new Error(`The ${kind} notification never reached its feed.`)
}

/** Activates a copy of `masterId` as `record`, then edits it again so a draft waits on top of it. */
async function seedDraftOnActive(
  client: StoryClient,
  subjectKind: (typeof STORY_RECORDS)[keyof typeof STORY_RECORDS]['subjectKind'],
  masterId: string,
  record: StoryRecordSpec
) {
  await activateStoryCopy(client, subjectKind, masterId, record)
  const lookup = { subjectKind, subjectId: record.subjectId }
  if (await client.query(api.content.drafts.get, lookup)) return
  const active = await client.query(api.content.details.get, { subjectKind, id: record.subjectId })
  assert.ok(active?.item, `Story record ${record.label} is not active.`)
  await client.mutation(api.content.drafts.save, {
    ...lookup,
    systemId: srdSystemRecord.id,
    label: record.label,
    payload: active.item
  })
}

/** Copies `masterId` as the author does ("Duplicate to edit"), names the copy `record` and activates it. */
async function activateStoryCopy(
  client: StoryClient,
  subjectKind: (typeof STORY_RECORDS)[keyof typeof STORY_RECORDS]['subjectKind'],
  masterId: string,
  record: StoryRecordSpec
) {
  const existing = await client.query(api.content.details.get, {
    subjectKind,
    id: record.subjectId
  })
  if (existing?.item) return
  // The copy gets a fresh id; its document moves to the record's fixed id and the copy is dropped.
  // Duplication points the copy's self-references (a Class's own spell-slot budget) at its fresh id,
  // so the move repoints them too.
  const copy = await client.mutation(api.content.drafts.duplicate, {
    subjectKind,
    subjectId: masterId
  })
  const draft = await client.mutation(api.content.drafts.save, {
    subjectKind,
    subjectId: record.subjectId,
    systemId: copy.systemId,
    label: record.label,
    payload: unknownObjectSchema.parse(
      JSON.parse(JSON.stringify(copy.payload).replaceAll(copy.subjectId, record.subjectId))
    )
  })
  await client.mutation(api.content.drafts.discard, { subjectKind, subjectId: copy.subjectId })
  assert.ok(draft.updatedAt, `Story record ${record.label} has no draft to activate.`)
  const publication = { subjectId: record.subjectId, expectedDraftUpdatedAt: draft.updatedAt }
  // As the web app publishes: Class compiles in an action, the other domains in one mutation.
  if (subjectKind === 'CLASS')
    await client.action(api.content.classPublicationActions.publishDraft, {
      ...publication,
      subjectKind
    })
  else await client.mutation(api.content.publication.publishDraft, { ...publication, subjectKind })
}

/**
 * Builds the review Campaigns that are not finished yet: each is created last-Session-first-proof,
 * so a Campaign that has its `REVIEW_READY_TITLE` Session is complete and is left alone. A Campaign
 * without it is a failed earlier run, which only a backend reset clears.
 */
export async function seedReviewData(
  context: ReviewContext,
  scenarios: readonly ReviewScenario[] = REVIEW_SCENARIOS
): Promise<ReviewSeedResult> {
  assert.equal(context.players.length, REVIEW_PLAYERS.length, 'One account per review player.')
  const result: ReviewSeedResult = { created: [], skipped: [] }
  await context.setTier(context.gm.email, 'GM')
  if (context.admin) await context.grantSuperadmin(context.admin.email)
  // The room caches each roller's preference, so every account stays off: dice are typed.
  for (const account of [
    context.gm,
    ...context.players,
    ...(context.admin ? [context.admin] : []),
    ...context.spares
  ])
    await account.client.mutation(api.account.setAutoRollDice, { autoRollDice: false })
  for (const scenario of scenarios) {
    const existing = await findCampaign(context.gm.client, scenario.campaign)
    if (existing) {
      assert.ok(
        await isFinished(context.gm.client, existing),
        `Review Campaign "${scenario.campaign}" is incomplete; reset the local backend and run again.`
      )
      result.skipped.push(scenario.campaign)
      continue
    }
    await buildScenario(context, scenario)
    result.created.push(scenario.campaign)
  }
  return result
}

async function findCampaign(client: ReviewClient, name: string): Promise<string | null> {
  let cursor: string | null = null
  for (;;) {
    const page: { page: { id: string; name: string }[]; isDone: boolean; continueCursor: string } =
      await client.query(api.campaigns.queries.list, {
        paginationOpts: { cursor, numItems: 8 }
      })
    const match = page.page.find((campaign) => campaign.name === name)
    if (match) return match.id
    if (page.isDone) return null
    cursor = page.continueCursor
  }
}

async function isFinished(client: ReviewClient, campaignId: string): Promise<boolean> {
  // Sessions list newest first, and the marker is created last.
  const page = await client.query(api.campaigns.sessions.list, {
    campaignId,
    paginationOpts: { cursor: null, numItems: 8 }
  })
  return page.page.some((session) => session.title === REVIEW_READY_TITLE)
}

/** Opens the Social listing a review table shares: the host's draft with the table's expectations. */
async function openReviewListing(
  host: ReviewClient,
  campaignId: string,
  capacity: number,
  summary?: string
) {
  const draft = await createReviewListingDraft(host, campaignId, capacity, summary)
  return host.mutation(api.social.listings.open, {
    listingPublicId: draft.listingPublicId,
    expectedVersion: draft.version
  })
}

/** The host's draft listing for a review table, carrying the table's expectations. */
function createReviewListingDraft(
  host: ReviewClient,
  campaignId: string,
  capacity: number,
  summary = 'Review table'
) {
  return host.mutation(api.social.listingDrafts.create, {
    input: {
      campaignId,
      summary,
      audience: 'PUBLIC',
      systemId: srdSystemRecord.id,
      playMode: 'ONLINE',
      capacity,
      schedule: {
        kind: 'FLEXIBLE',
        timeZone: 'America/Chicago',
        summary: 'Whenever the review runs'
      },
      location: null,
      expectations: {
        contentGuidance: 'Standard adventure content.',
        attendancePolicy: 'Tell the table when unavailable.',
        allowedContentRules: 'Campaign-shared and SRD content.',
        tableConduct: 'Be kind and collaborate.',
        contentBoundaries: 'Discuss boundaries before play.',
        safetyPractices: ['LINES_AND_VEILS'],
        safetyDetails: 'Pause and discuss when needed.'
      }
    }
  })
}

async function admitPlayers(
  host: Pick<ReviewAccount, 'client'>,
  campaignId: string,
  members: readonly Pick<ReviewAccount, 'client' | 'username'>[],
  capacity: number,
  summary?: string
) {
  const listing = await openReviewListing(host.client, campaignId, capacity, summary)
  for (const member of members) {
    const invitation = await host.client.mutation(api.social.invitations.create, {
      target: {
        kind: 'LISTING',
        listingPublicId: listing.listingPublicId,
        expectedListingVersion: listing.version
      },
      username: member.username
    })
    await member.client.mutation(api.social.invitations.accept, {
      invitePublicId: invitation.invitePublicId,
      expectedVersion: invitation.version
    })
  }
}

async function createHero(
  scenario: ReviewScenario,
  hero: ReviewHero,
  owner: ReviewAccount
): Promise<{ characterId: string; classId: string | null; spellIds: string[] }> {
  const characterId = hero.characterId ?? reviewId(`${scenario.campaign}/${hero.slug}`)
  if (!hero.spells) {
    await createDevelopmentCharacter(
      owner.client,
      characterId,
      {},
      hero.label,
      undefined,
      hero.copyLabels,
      hero.keepGrantedProficiencies
    )
    return { characterId, classId: null, spellIds: [] }
  }
  const created = await createDevelopmentSpellCharacter(
    owner.client,
    characterId,
    hero.spells.list,
    hero.spells.slots,
    undefined,
    undefined,
    hero.label,
    hero.copyLabels,
    hero.keepGrantedProficiencies
  )
  return { characterId, classId: created.classId, spellIds: [...created.spellSubjectIds.values()] }
}

async function buildScenario(context: ReviewContext, scenario: ReviewScenario) {
  const { gm, players, log } = context
  const accounts = scenario.heroes.map((hero) => {
    const account = players[hero.player]
    assert.ok(account, `Review hero ${hero.slug} names a missing player.`)
    return account
  })
  const members = [...new Set(accounts)]
  const campaign = await gm.client.mutation(api.campaigns.create.create, {
    name: scenario.campaign,
    format: 'ONGOING',
    toneTags: ['HEROIC'],
    contentMaturity: 'STANDARD',
    gameSystemId: srdSystemRecord.id,
    primaryRulesCatalogueId: SRD_RULES_CATALOGUE.id
  })
  const campaignId = campaign.id
  log(`${scenario.campaign}: Campaign created`)
  await admitPlayers(gm, campaignId, members, REVIEW_PLAYERS.length, scenario.listingSummary)

  const settings = await gm.client.query(api.campaigns.playSettings.get, { campaignId })
  const { version, updatedAt: _updatedAt, ...fields } = settings
  await gm.client.mutation(api.campaigns.playSettings.save, {
    ...fields,
    expectedVersion: version,
    ...scenario.play,
    initiativeTieDefinitionId: null
  })

  const heroRecords: { hero: ReviewHero; owner: ReviewAccount; characterId: string }[] = []
  for (const [index, hero] of scenario.heroes.entries()) {
    const owner = accounts[index]!
    const { characterId, classId, spellIds } = await createHero(scenario, hero, owner)
    await owner.client.mutation(api.campaigns.assignments.assign, { campaignId, characterId })
    if (classId) await prepareSpells(owner.client, characterId, classId, spellIds)
    heroRecords.push({ hero, owner, characterId })
  }
  log(`${scenario.campaign}: ${heroRecords.length} Character(s) assigned`)
  // The room reads the snapshots current when it activates, so they are built before the first command.
  await context.buildSnapshots?.(campaignId)
  await awaitSnapshotHeads(accounts[0]!.client, campaign.gameSystemId, heroRecords[0]!.characterId)

  await context.beforeRun?.(campaignId)
  const blueprint = await gm.client.mutation(api.encounters.blueprints.create, {
    gameSystemId: campaign.gameSystemId,
    name: `${scenario.campaign} encounter`,
    commandId: crypto.randomUUID(),
    enemies: scenario.creatures.map((creature) => ({
      kind: 'CREATURE' as const,
      sourceId: creature.sourceId
    }))
  })
  const created = await gm.client.mutation(api.encounters.runs.create, {
    campaignId,
    blueprintId: blueprint.id,
    commandId: crypto.randomUUID()
  })
  log(`${scenario.campaign}: Run ${created.id} prepared`)
  const prepared = encounterGmProjectionDtoSchema.parse(
    await gm.client.query(api.encounters.projectionReads.get, { encounterId: created.id })
  )
  // Heroes by slug, creatures by key: the n-th spec creature of a source is its n-th actor.
  const actors = new Map<
    string,
    {
      id: string
      label: string
      position: { x: number; y: number }
      tokenId: string
      controlledBy: string[]
      squares: number
      hidden: boolean
    }
  >()
  for (const { hero, owner, characterId } of heroRecords) {
    const actor = prepared.actors.find(
      (entry) => entry.kind === 'CHARACTER' && entry.sourceId === characterId
    )
    assert.ok(actor, `Review hero ${hero.slug} is absent from the Run.`)
    actors.set(hero.slug, {
      id: actor.id,
      label: actor.label,
      position: hero.position,
      tokenId: crypto.randomUUID(),
      controlledBy: [owner.userId],
      squares: 1,
      hidden: false
    })
  }
  const seen = new Map<string, number>()
  for (const creature of scenario.creatures) {
    const ordinal = seen.get(creature.sourceId) ?? 0
    seen.set(creature.sourceId, ordinal + 1)
    const actor = prepared.actors.filter(
      (entry) => entry.kind === 'CREATURE' && entry.sourceId === creature.sourceId
    )[ordinal]
    assert.ok(actor, `Review creature ${creature.key} is absent from the Run.`)
    actors.set(creature.key, {
      id: actor.id,
      label: actor.label,
      position: creature.position,
      tokenId: crypto.randomUUID(),
      controlledBy: [],
      squares: creature.squares ?? 1,
      hidden: creature.hidden ?? false
    })
  }

  // An actor declares, each round, the action its next scripted turn takes first.
  const turnActions = new Map<string, string[]>()
  const turnAction = new Map<string, string | undefined>()
  for (const step of scenario.steps) {
    const found = actors.get(step.actor)
    assert.ok(found, `Review step names an unknown actor "${step.actor}".`)
    const turns = turnActions.get(found.id) ?? []
    if ('advance' in step) {
      turns.push(turnAction.get(found.id) ?? '')
      turnAction.delete(found.id)
    } else if (step.action && !turnAction.has(found.id)) turnAction.set(found.id, step.action)
    turnActions.set(found.id, turns)
  }
  const declaredAction = (actorId: string) => turnActions.get(actorId)?.shift() || undefined
  const execute = (command: EncounterExecuteInput['command']) =>
    gm.client.mutation(executeEncounterCommand, { command })
  const started = await startRun(execute, created, scenario.campaign, declaredAction)
  log(`${scenario.campaign}: Run started`)

  const { sceneId, run } = await presentRunScene(gm.client, {
    campaignId,
    run: started,
    name: `${scenario.campaign} map`,
    board: scenario.board,
    map: scenario.map,
    tokens: [...actors.values()].map((actor) => ({ ...actor, actorId: actor.id }))
  })
  await gm.client.mutation(api.campaigns.sessions.create, {
    campaignId,
    title: `${scenario.campaign} session`
  })
  await context.checkpoint(campaignId)
  log(`${scenario.campaign}: Encounter and map ready`)

  const ownerOf = new Map(heroRecords.map(({ owner, hero }) => [actors.get(hero.slug)!.id, owner]))
  const playStep = stepPlayer({
    context,
    campaignId,
    encounterId: run.id,
    sceneId,
    actors,
    ownerOf,
    declaredAction,
    execute
  })
  for (const step of scenario.steps) await playStep(step)
  await context.checkpoint(campaignId)
  log(`${scenario.campaign}: ${scenario.steps.length} step(s) played`)

  await gm.client.mutation(api.campaigns.sessions.create, {
    campaignId,
    title: REVIEW_READY_TITLE
  })
  await context.releaseRoom?.(campaignId)
}

type ExecuteCommand = (
  command: EncounterExecuteInput['command']
) => Promise<FunctionReturnType<typeof executeEncounterCommand>>

type RunProjection = ReturnType<typeof encounterGmProjectionDtoSchema.parse>

/** Starts a prepared Run and answers every initiative decision with the GM's scripted choice. */
async function startRun(
  execute: ExecuteCommand,
  created: { id: string; version: number },
  label: string,
  declaredAction?: (actorId: string) => string | undefined
): Promise<RunProjection> {
  let started = await execute({
    type: 'START',
    encounterId: created.id,
    commandId: crypto.randomUUID(),
    expectedVersion: created.version
  })
  for (let resolutions = 0; started.occurrence?.status === 'PENDING'; resolutions++) {
    assert.ok(resolutions < 30, `${label} initiative did not settle.`)
    const pending = started.occurrence.pending
    const resolution = initiativeResolution(created.id, pending, declaredAction)
    if (!resolution)
      throw new Error(
        `${label} met an unexpected initiative continuation: ${pending?.kind ?? 'none'}.`
      )
    started = await execute({
      type: 'RESOLVE_RULE_OCCURRENCE',
      encounterId: created.id,
      commandId: crypto.randomUUID(),
      expectedVersion: started.projection.version,
      correlationId: null,
      occurrenceId: started.occurrence.occurrenceId,
      expectedOccurrenceVersion: started.occurrence.occurrenceVersion,
      resolution
    })
  }
  return encounterGmProjectionDtoSchema.parse(started.projection)
}

type SceneToken = {
  /** The Run actor the token is bound to; null for a token no actor stands for. */
  actorId: string | null
  label: string
  position: { x: number; y: number }
  tokenId: string
  controlledBy: string[]
  squares: number
  hidden: boolean
  vision?: SceneDefinitionDto['tokens'][number]['vision']
}

/**
 * Builds a Scene on a real map, presents it as the Campaign's live Scene, binds the started Run to
 * it and binds each actor's token. The GM client's room commands publish at the caller's checkpoint.
 */
async function presentRunScene(
  gm: ReviewClient,
  {
    campaignId,
    run,
    name,
    board,
    map,
    tokens
  }: {
    campaignId: string
    run: RunProjection
    name: string
    board: ReviewBoard
    /** The Scene's real map; absent builds the default 800x600 board of 50 px squares. */
    map?: ReviewMap
    tokens: readonly SceneToken[]
  }
): Promise<{ sceneId: string; run: RunProjection }> {
  const { createEncounterLifecycleScene } = await import('./developmentEncounterScenes')
  const { bindScene, bindToken } = await import('./developmentEncounterLifecycle')
  const { width, height, cellSize } = map ?? { width: 800, height: 600, cellSize: 50 }
  const [firstToken, secondToken, ...otherTokens] = tokens.map((token) => ({
    id: token.tokenId,
    assetId: null,
    controlledByUserIds: token.controlledBy,
    height: token.squares * cellSize,
    hidden: token.hidden,
    label: token.label,
    locked: false as const,
    position: token.position,
    rotationDegrees: 0,
    senses: [],
    vision: token.vision ?? null,
    width: token.squares * cellSize
  }))
  assert.ok(firstToken && secondToken, 'A Scene needs at least two tokens.')
  const scene = await createEncounterLifecycleScene({
    owner: gm,
    campaignId,
    name,
    options: {
      fogMode: board.fogMode,
      ambientIllumination: board.ambientIllumination,
      barriers: board.barriers.map((barrier) => ({ ...barrier, id: crypto.randomUUID() })),
      lights: board.lights.map((light) => ({ ...light, id: crypto.randomUUID() })),
      map: { width, height },
      ...(map && { imagePath: mapImagePath(map.file) }),
      grid: {
        kind: 'SQUARE',
        origin: { x: 0, y: 0 },
        cellSize,
        distancePerCell: 5,
        diagonalPolicy: 'EQUAL',
        unit: 'FEET'
      },
      tokens: [firstToken, secondToken, ...otherTokens]
    }
  })
  const presentation = await gm.query(api.scenes.presentations.get, { campaignId })
  await gm.action(api.scenes.presentations.setLive, {
    type: 'SET_CAMPAIGN_LIVE_SCENE_PRESENTATION',
    commandId: crypto.randomUUID(),
    campaignId,
    sceneId: scene.liveSceneId,
    expectedPresentationVersion: presentation?.version ?? null
  })
  await gm.mutation(bindScene, {
    type: 'BIND_ENCOUNTER_TO_PRESENTED_SCENE',
    encounterId: run.id,
    commandId: crypto.randomUUID()
  })
  let bound = encounterGmProjectionDtoSchema.parse(
    await gm.query(api.encounters.projectionReads.get, { encounterId: run.id })
  )
  for (const token of tokens) {
    if (!token.actorId) continue
    bound = encounterGmProjectionDtoSchema.parse(
      (
        await gm.mutation(bindToken, {
          input: {
            type: 'SET_ENCOUNTER_SCENE_ACTOR_TOKEN_BINDING',
            commandId: crypto.randomUUID(),
            encounterId: bound.id,
            expectedEncounterVersion: bound.version,
            actorId: token.actorId,
            sceneId: scene.liveSceneId,
            tokenId: token.tokenId
          }
        })
      ).projection
    )
  }
  return { sceneId: scene.liveSceneId, run: bound }
}
/** Sheet commands go through Convex, so they come before the room holds the Character. */
async function prepareSpells(
  client: ReviewClient,
  characterId: string,
  classId: string,
  spellIds: readonly string[]
) {
  const sheet = await client.query(api.characters.sheet.get, { id: characterId })
  assert.ok(sheet, 'The review Character sheet must be readable.')
  let streamVersion = sheet.meta.streamVersion
  for (const type of ['SET_KNOWN_SPELLS', 'SET_PREPARED_SPELLS'] as const)
    streamVersion = (
      await client.mutation(api.characters.sheetCommands.execute, {
        id: characterId,
        command: {
          type,
          classId,
          spellIds: [...spellIds],
          commandId: crypto.randomUUID(),
          expectedVersion: streamVersion
        }
      })
    ).streamVersion
}

/** Snapshot builds run a moment after each publish; the room refuses to activate on a stale head. */
async function awaitSnapshotHeads(client: ReviewClient, systemId: string, characterId?: string) {
  const deadline = Date.now() + 60_000
  for (;;) {
    const { sources, campaign } = await client.query(api.contentSnapshots.manifest.manifest, {
      systemId,
      characterId
    })
    const heads = [...sources.map((source) => source.head), campaign?.head]
    if (heads.every((head) => !head || head.builtRevision === head.revision)) return
    assert.ok(Date.now() < deadline, 'Content snapshot heads did not finish building.')
    await new Promise((resolve) => setTimeout(resolve, 500))
  }
}

type PlacedActor = {
  id: string
  label: string
  position: { x: number; y: number }
  tokenId: string
}

function stepPlayer({
  context,
  campaignId,
  encounterId,
  sceneId,
  actors,
  ownerOf,
  declaredAction,
  execute
}: {
  context: ReviewContext
  campaignId: string
  encounterId: string
  sceneId: string
  actors: ReadonlyMap<string, PlacedActor>
  /** The account that controls each hero actor; it answers that actor's reaction prompts. */
  ownerOf: ReadonlyMap<string, ReviewAccount>
  /** The next declaration an actor makes at initiative: the start of its scripted turn's action. */
  declaredAction: (actorId: string) => string | undefined
  execute: (command: EncounterExecuteInput['command']) => Promise<EncounterCommandResultDto>
}) {
  const { gm, checkpoint } = context
  const actor = (key: string) => {
    const found = actors.get(key)
    assert.ok(found, `Review step names an unknown actor "${key}".`)
    return found
  }
  const center = ({ position }: PlacedActor) => ({ x: position.x + 25, y: position.y + 25 })
  const readProjection = async () => {
    await checkpoint(campaignId)
    return encounterGmProjectionDtoSchema.parse(
      await gm.client.query(api.encounters.projectionReads.get, { encounterId })
    )
  }

  /** Stands in for every die of an action: each d20 shows `d20`, each damage roll its minimum. */
  const settle = async (start: EncounterCommandResultDto, d20: number) => {
    let current = start
    for (let answers = 0; current.occurrence?.status === 'PENDING'; answers++) {
      assert.ok(answers < 20, 'A review action did not settle.')
      const { occurrence } = current
      await checkpoint(campaignId)
      const pending =
        occurrence.pending ??
        (await gm.client.query(api.encounters.pendingReads.pendingRuleOccurrence, { encounterId }))
      assert.ok(pending, 'A review action has no pending decision.')
      let resolution: Resolution
      let client: ReviewClient = gm.client
      if (pending?.kind === 'D20_EVIDENCE')
        resolution = {
          kind: 'ENTER_DICE',
          requestId: pending.request.requestId,
          rawFaces: pending.request.rollMode === 'NORMAL' ? [d20] : [d20, d20],
          rollMode: pending.request.rollMode
        }
      else if (pending?.kind === 'ACTION_OUTCOME_EVIDENCE')
        resolution = {
          kind: 'ENTER_INTEGER',
          requestId: pending.request.requestId,
          value: pending.request.min
        }
      else if (pending?.kind === 'AREA_SAVES') {
        // The caster's result lists no one else's saves; the GM's view lists every one.
        const { pending: view } = await gm.client.query(api.encounters.activeReads.active, {
          campaignId
        })
        const save = view?.kind === 'AREA_SAVES' ? view.saves[0] : undefined
        assert.ok(save, 'The area has no save to answer.')
        resolution = {
          kind: 'ENTER_DICE',
          requestId: save.request.requestId,
          rawFaces: save.request.rollMode === 'NORMAL' ? [d20] : [d20, d20],
          rollMode: save.request.rollMode
        }
      } else if (pending?.kind === 'REACTION_CHOICE') {
        const option = pending.options[0]
        assert.ok(option, 'The reaction has no option to take.')
        resolution = { kind: 'OPTION', optionId: option.optionId }
        // The reacting Character's own player decides it, as at a table.
        client = ownerOf.get(pending.targetActorId)?.client ?? gm.client
      } else {
        // A turn that wraps the round asks for the next round's initiative.
        const initiative = initiativeResolution(encounterId, pending, declaredAction)
        if (!initiative)
          throw new Error(`A review action met an unexpected pending ${pending.kind}.`)
        resolution = initiative
      }
      current = await client.mutation(executeEncounterCommand, {
        command: {
          type: 'RESOLVE_RULE_OCCURRENCE',
          encounterId,
          commandId: crypto.randomUUID(),
          expectedVersion: pending.encounterVersion,
          correlationId: null,
          occurrenceId: pending.occurrenceId,
          expectedOccurrenceVersion: pending.occurrenceVersion,
          resolution
        }
      })
    }
    return current
  }

  const makeCurrent = async (actorId: string) => {
    const projection = await readProjection()
    if (projection.currentActorId === actorId) return projection
    return encounterGmProjectionDtoSchema.parse(
      (
        await execute({
          type: 'SET_CURRENT_ACTOR',
          encounterId,
          commandId: crypto.randomUUID(),
          expectedVersion: projection.version,
          actorId
        })
      ).projection
    )
  }

  return async (step: ReviewStep) => {
    const source = actor(step.actor)
    const projection = await makeCurrent(source.id)
    if ('advance' in step) {
      await settle(
        await execute({
          type: 'ADVANCE_TURN',
          encounterId,
          commandId: crypto.randomUUID(),
          expectedVersion: projection.version
        }),
        14
      )
      return
    }
    const target = actor(step.target)
    const choices = await gm.client.query(actionChoices, {
      encounterId,
      expectedVersion: projection.version,
      actorId: source.id
    })
    assert.ok(choices, `${source.label} has no action choices.`)
    const choice = choices.actions.find((candidate) =>
      step.action ? candidate.label.startsWith(step.action) : candidate.attackBonus !== undefined
    )
    assert.ok(choice, `${source.label} has no "${step.action ?? 'attack'}" action choice.`)
    const { version: sceneVersion } = await gm.client.query(api.scenes.recipientReads.header, {
      sceneId
    })
    const scene = { sceneId, expectedSceneVersion: sceneVersion }
    const aim = (() => {
      switch (choice.target.kind) {
        case 'SELF':
          return { kind: 'ACTOR' as const, actorId: source.id }
        case 'ACTOR':
          return { kind: 'ACTOR' as const, actorId: target.id }
        case 'ACTORS':
          return { kind: 'ACTORS' as const, actorIds: [target.id], scene: null }
        case 'POINT':
          return { kind: 'POINT' as const, ...scene, point: center(target) }
        case 'DIRECTED':
          return {
            kind: 'DIRECTED' as const,
            ...scene,
            origin: center(source),
            toward: center(target)
          }
        case 'CASTER_CENTERED':
          return { kind: 'CASTER_CENTERED' as const, ...scene }
        default:
          throw new Error(`Review steps cannot aim a ${choice.target.kind} action.`)
      }
    })()
    const { gmRollVisibility } = await gm.client.query(api.account.rollPreferences, {})
    const issued = await execute(
      resolveEncounterActionInputDtoSchema.parse({
        type: 'RESOLVE_ACTION',
        encounterId,
        commandId: crypto.randomUUID(),
        expectedVersion: projection.version,
        actorId: source.id,
        target: aim,
        actionId: choice.id,
        ...(aim.kind === 'ACTOR' && aim.actorId !== source.id
          ? {
              sceneContext: {
                ...scene,
                sourceTokenId: source.tokenId,
                targetTokenId: target.tokenId
              }
            }
          : {}),
        visibility: gmRollVisibility,
        acknowledgedWarnings: [],
        acceptedWieldConflict: null,
        optionalCombatIntent: null
      })
    )
    await settle(issued, step.d20 ?? 14)
  }
}

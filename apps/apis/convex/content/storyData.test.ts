// @vitest-environment node
import { expect, it } from 'vitest'
import type { FunctionReturnType } from 'convex/server'
import { register } from '@convex-dev/r2/test'
import { register as registerRetrier } from '@convex-dev/action-retrier/test'
import { detectMagic } from '@artificer-toolkit/source-data/srd/spells/detect-magic.js'
import { magicMissile } from '@artificer-toolkit/source-data/srd/spells/magic-missile.js'
import { shield } from '@artificer-toolkit/source-data/srd/spells/shield.js'
import { accountEmail } from '../../tests/fixtures/accountEmail'
import { publicationFixture } from '../../tests/fixtures/publication'
import { convexDevelopmentClient } from '../../tests/fixtures/convexDevelopmentClient'
import { srdSystemRecord } from '@artificer-toolkit/source-data/srd/vocabulary.js'
import { createPartyUser } from '../../tests/fixtures/partyPlayer'
import type { ActionCtx } from '../_generated/server'
import {
  attachRoomWorker,
  checkpointRoom,
  closeRoom,
  roomDevelopmentClient,
  seedRoomContentSnapshots,
  useLocalRoomWorker,
  useRealTimeClock
} from '../../tests/fixtures/localRoomWorker'
import {
  reviewId,
  seedStoryData,
  type StoryClient,
  type StoryRoom
} from '../../tests/developmentReviewData'
import {
  REVIEW_ADMIN,
  reviewAccountEmail,
  REVIEW_STORY_BLOCKED,
  REVIEW_STORY_HOST,
  REVIEW_STORY_OPEN_HOST,
  REVIEW_STORY_PEER,
  REVIEW_STORY_READER,
  REVIEW_STORY_SHOVE_HOST,
  REVIEW_STORY_SHOWING_HOST,
  STORY_CAMPAIGN,
  STORY_CHARACTERS,
  STORY_DEFINITIONS,
  STORY_DRAFT_ONLY,
  STORY_HELD_EQUIPMENT,
  STORY_OPEN_CAMPAIGN,
  STORY_PLAYER_CAMPAIGN,
  STORY_RECORDS,
  STORY_SHOVE_CAMPAIGN,
  STORY_SHOWING_CAMPAIGN,
  STORY_ZONES,
  STORY_SOCIAL
} from '../../tests/developmentReviewDataScenarios'
import { api, components, internal } from '../_generated/api'
import { definitionReferences } from './definitionReferences'

useLocalRoomWorker()
// The room needs a clock that moves; full-corpus work must not expire the fixture's auth session.
useRealTimeClock()

// Storybook backend stories open these records by id and expect each in its authoring state (D221).
it('gives the story account an active copy and a copy with a waiting draft per domain, one never-activated draft, its Sense definitions and its Campaign, once', async () => {
  const { t, first, second } = await publicationFixture(
    import.meta.glob('/apps/apis/convex/**/*.*s'),
    import.meta.glob('../betterAuth/**/*.*s'),
    []
  )
  register(t)
  registerRetrier(t, 'r2/actionRetrier')
  await t.run((ctx) =>
    ctx.runMutation(components.betterAuth.adapter.updateMany, {
      input: { model: 'session', update: { expiresAt: Date.now() + 3 * 86_400_000 } },
      paginationOpts: { cursor: null, numItems: 10 }
    })
  )
  await t.action(internal.content.seed.seed, {})
  // The room refuses a member with no username, hosting a Social listing needs one, and the
  // fixture's accounts have none; the invitation names the reader's.
  await first.caller.mutation(api.account.updateProfile, {
    username: REVIEW_STORY_READER.username,
    bio: null
  })
  await second.caller.mutation(api.account.updateProfile, {
    username: REVIEW_STORY_HOST.username,
    bio: null
  })
  // The operator steps address the reader by the email the review data signs it in with.
  const fixtureEmail = await accountEmail(t, first.userId)
  await t.run((ctx) =>
    ctx.runMutation(components.betterAuth.adapter.updateOne, {
      input: {
        model: 'user',
        where: [{ field: 'email', value: fixtureEmail }],
        update: { email: reviewAccountEmail(REVIEW_STORY_READER) }
      }
    })
  )
  await attachRoomWorker(t)
  // START and the Scene binding go through the real room, as on the local backend.
  const roomReader = roomDevelopmentClient(first.caller)
  const roomHost = roomDevelopmentClient(second.caller)
  // The open-fog Campaign has a host of its own: the free tier hosts one Campaign per account.
  const openHostUser = await createPartyUser(t, {
    username: REVIEW_STORY_OPEN_HOST.username,
    email: `${REVIEW_STORY_OPEN_HOST.username.toLowerCase()}@example.invalid`
  })
  const roomOpenHost = roomDevelopmentClient(openHostUser.caller)
  // So has the Campaign whose Run waits on the reader's forced-movement pick.
  const shoveHostUser = await createPartyUser(t, {
    username: REVIEW_STORY_SHOVE_HOST.username,
    email: `${REVIEW_STORY_SHOVE_HOST.username.toLowerCase()}@example.invalid`
  })
  const roomShoveHost = roomDevelopmentClient(shoveHostUser.caller)
  const room: StoryRoom = {
    checkpoint: async (campaignId) => {
      await checkpointRoom(campaignId)
    },
    buildSnapshots: seedRoomContentSnapshots,
    releaseRoom: async (campaignId) => {
      roomReader.closeRooms()
      roomHost.closeRooms()
      roomOpenHost.closeRooms()
      roomShoveHost.closeRooms()
      await closeRoom(campaignId)
    }
  }
  const clientFor = (caller: typeof first.caller): StoryClient => ({
    ...convexDevelopmentClient(caller),
    action: (action, ...args) =>
      caller.action<(ctx: ActionCtx) => Promise<FunctionReturnType<typeof action>>>((ctx) =>
        ctx.runAction(action, ...args)
      )
  })
  const reader: StoryClient = roomReader
  const strangerUser = (spec: { username: string }) =>
    createPartyUser(t, {
      username: spec.username,
      email: `${spec.username.toLowerCase()}@example.invalid`
    })
  const stranger = async (spec: { username: string }) =>
    clientFor((await strangerUser(spec)).caller)
  // The Scene showing has a host of its own for the same reason: one hosted Campaign per account.
  const showingHostUser = await strangerUser(REVIEW_STORY_SHOWING_HOST)
  const showingHost = clientFor(showingHostUser.caller)
  const clients = {
    [REVIEW_STORY_READER.key]: reader,
    [REVIEW_STORY_HOST.key]: roomHost,
    [REVIEW_STORY_OPEN_HOST.key]: roomOpenHost,
    [REVIEW_STORY_SHOVE_HOST.key]: roomShoveHost,
    [REVIEW_STORY_SHOWING_HOST.key]: showingHost,
    [REVIEW_STORY_PEER.key]: await stranger(REVIEW_STORY_PEER),
    [REVIEW_STORY_BLOCKED.key]: await stranger(REVIEW_STORY_BLOCKED),
    [REVIEW_ADMIN.key]: await stranger(REVIEW_ADMIN)
  }
  const accounts: string[] = []
  const connect = async (spec: { key: string }) => {
    accounts.push(spec.key)
    return clients[spec.key as keyof typeof clients]
  }
  // Queued notifications reach the feeds when the backend dispatcher runs.
  const deliverNotifications = async () => {
    await t.mutation(internal.notifications.delivery.dispatch, {})
  }
  const characters = Object.values(STORY_CHARACTERS)
  // Four copies per Character (race, background, class, equipment) and three spells for the
  // caster; the multiclass Character's Wizard is the SRD Class itself.
  const characterCopyCount = characters.length * 4 + 3
  const stored = () =>
    t.run(async (ctx) => ({
      roots: (
        await ctx.db
          .query('authoredRoots')
          .withIndex('by_ownerUserId', (q) => q.eq('ownerUserId', first.userId))
          .collect()
      )
        .map((root) => `${root.subjectKind} ${root.label}`)
        .sort(),
      characters: (
        await ctx.db
          .query('characters')
          .withIndex('by_userId', (q) => q.eq('userId', first.userId))
          .collect()
      )
        .map((character) => `${character.id} ${character.label}`)
        .sort(),
      drafts: (
        await ctx.db
          .query('authoredDrafts')
          .withIndex('by_userId', (q) => q.eq('userId', first.userId))
          .collect()
      )
        .map((draft) => `${draft.subjectKind} ${draft.label} ${draft.draftState}`)
        .sort()
    }))

  const setTier = async (email: string, tier: 'GM' | 'FREE') => {
    await t.mutation(internal.accountEntitlements.setTier, { email, tier })
  }
  // The operator step the local backend runs: the deployment-admin role change.
  const grantSuperadmin = async (email: string) => {
    await t.mutation(internal.authAdmin.setRole, { email, role: 'superadmin' })
  }
  await seedStoryData(connect, setTier, room, grantSuperadmin, deliverNotifications)
  const seeded = await stored()
  await seedStoryData(connect, setTier, room, grantSuperadmin, deliverNotifications)

  const connected = [
    REVIEW_STORY_READER.key,
    REVIEW_STORY_HOST.key,
    REVIEW_STORY_OPEN_HOST.key,
    REVIEW_STORY_SHOVE_HOST.key,
    REVIEW_STORY_SHOWING_HOST.key,
    REVIEW_STORY_PEER.key,
    REVIEW_STORY_BLOCKED.key,
    REVIEW_ADMIN.key
  ]
  expect(accounts).toEqual([...connected, ...connected])
  const records = Object.values(STORY_RECORDS)
  // A story Character's Builder commit copies its race, background, class and equipment under
  // labels ending in its id, and the caster also owns copies of its three default spells.
  const isCharacterCopy = (root: string) =>
    characters.some(({ characterId }) => root.endsWith(characterId)) ||
    [magicMissile, shield, detectMagic].some(({ label }) => root === `SPELL ${label}`)
  expect(seeded.roots.filter(isCharacterCopy)).toHaveLength(characterCopyCount)
  expect({
    ...seeded,
    roots: seeded.roots.filter((root) => !isCharacterCopy(root))
  }).toEqual({
    characters: characters.map(({ characterId, label }) => `${characterId} ${label}`).sort(),
    roots: [
      ...records.flatMap(({ subjectKind, ownedActive, ownedDraft }) => [
        `${subjectKind} ${ownedActive.label}`,
        `${subjectKind} ${ownedDraft.label}`
      ]),
      `${STORY_HELD_EQUIPMENT.subjectKind} ${STORY_HELD_EQUIPMENT.label}`
    ].sort(),
    drafts: [
      ...records.map(
        ({ subjectKind, ownedDraft }) => `${subjectKind} ${ownedDraft.label} ACTIVE_WITH_DRAFT`
      ),
      `${STORY_DRAFT_ONLY.subjectKind} ${STORY_DRAFT_ONLY.label} DRAFT_ONLY`
    ].sort()
  })
  for (const { subjectKind, ownedActive, ownedDraft } of records) {
    for (const record of [ownedActive, ownedDraft]) {
      const read = await reader.query(api.content.details.get, {
        subjectKind,
        id: record.subjectId
      })
      expect(read?.item).toMatchObject({ id: record.subjectId, label: record.label })
    }
  }
  for (const { characterId, label } of characters) {
    const sheet = await reader.query(api.characters.sheet.get, { id: characterId })
    expect(sheet?.identity.label).toBe(label)
    expect(sheet?.meta.hasBuilderDraft).toBe(
      characterId === STORY_CHARACTERS.draftPending.characterId
    )
  }
  const fighterSheet = await reader.query(api.characters.sheet.get, {
    id: STORY_CHARACTERS.fighter.characterId
  })
  const poisoned = fighterSheet?.reference.conditionOptions.find(
    ({ label }) => label === 'Poisoned'
  )
  expect(fighterSheet?.overview.conditions.map(({ conditionTypeId }) => conditionTypeId)).toEqual([
    poisoned?.id
  ])
  // The Spells story opens the caster with every spell slot spent, once however often it is seeded.
  const casterSheet = await reader.query(api.characters.sheet.get, {
    id: STORY_CHARACTERS.caster.characterId
  })
  expect(casterSheet?.spells.slots.length).toBeGreaterThan(0)
  expect(
    casterSheet?.spells.slots.map(({ remaining, used, max }) => [remaining, used, max])
  ).toEqual(casterSheet?.spells.slots.map(({ max }) => [0, max, max]))
  // The Inventory stories open the Astral holder's published weapon, attuned, with one of its three charges spent.
  const astralSheet = await reader.query(api.characters.sheet.get, {
    id: STORY_CHARACTERS.astralHolder.characterId
  })
  const astralWeapon = astralSheet?.inventory.items.find(
    ({ equipmentId }) => equipmentId === STORY_HELD_EQUIPMENT.subjectId
  )
  expect(astralWeapon).toMatchObject({
    label: STORY_HELD_EQUIPMENT.label,
    attuned: true,
    equippedSlot: expect.any(String)
  })
  expect(
    astralSheet?.resources.items.filter(
      ({ owner }) => owner.kind === 'ITEM_INSTANCE' && owner.itemInstanceId === astralWeapon?.id
    )
  ).toMatchObject([{ used: 1, max: 3, remaining: 2 }])
  expect((await reader.query(api.accountEntitlements.get, {})).tier).toBe('FREE')
  expect(await stored()).toEqual(seeded)

  // Backend stories find the Campaign by name and open its settings, Run and creature loot.
  const campaigns = (await t.run((ctx) => ctx.db.query('campaigns').collect())).filter(
    ({ name }) => name === STORY_CAMPAIGN.name
  )
  expect(campaigns).toHaveLength(1)
  const campaignId = campaigns[0]!.id
  const runs = await reader.query(api.encounters.projectionReads.list, { campaignId })
  // One started Run and the next Encounter prepared beside it, the active one listed first.
  expect(runs.map(({ status }) => status)).toEqual(['ACTIVE', 'PREPARED'])
  // The started Run is bound to the presented Scene: its board as stored, the creature's token bound to
  // its actor, and the ally token the story account's own.
  const presentation = await reader.query(api.scenes.presentations.get, { campaignId })
  expect(presentation?.campaignId).toBe(campaignId)
  const presentedBoard = (boardCampaignId: string, sceneName: string) =>
    t.run(async (ctx) => {
      const saves = (await ctx.db.query('sceneDefinitionSaves').collect()).filter(
        (row) =>
          row.settings.campaignId === boardCampaignId &&
          row.settings.name === sceneName &&
          row.status === 'PUBLISHED'
      )
      const entities = (
        await Promise.all(
          saves.map((save) =>
            ctx.db
              .query('sceneDefinitionEntities')
              .withIndex('by_saveId', (query) => query.eq('saveId', save.id))
              .collect()
          )
        )
      )
        .flat()
        .map((row) => row.value)
      return {
        saves: saves.length,
        fogMode: saves[0]?.settings.fogMode,
        barriers: entities
          .flatMap((value) => (value.collection === 'barriers' ? [value.entity.kind] : []))
          .sort(),
        tokens: entities
          .flatMap((value) =>
            value.collection === 'tokens'
              ? [[value.entity.label, value.entity.controlledByUserIds]]
              : []
          )
          .sort()
      }
    })
  // The story host plays in the story Campaign, so the GM's fog controls list a player.
  const activeMemberUserIds = async (id: string) =>
    (
      await t.run((ctx) =>
        ctx.db
          .query('campaignMemberships')
          .withIndex('by_campaignId_status', (q) => q.eq('campaignId', id).eq('status', 'ACTIVE'))
          .collect()
      )
    )
      .map(({ userId }) => userId)
      .sort()
  expect(await activeMemberUserIds(campaignId)).toEqual([first.userId, second.userId].sort())
  expect(await presentedBoard(campaignId, STORY_CAMPAIGN.scene.name)).toEqual({
    saves: 1,
    fogMode: STORY_CAMPAIGN.scene.board.fogMode,
    barriers: ['DOOR', 'WALL', 'WALL'],
    tokens: [
      [STORY_CAMPAIGN.scene.allyLabel, [first.userId]],
      [STORY_CAMPAIGN.enemyLabel, []]
    ].sort()
  })
  // The Scene editor story opens that Scene's definition: listed for the host, on a map asset the
  // real upload path finalized.
  const sceneList = await reader.query(api.scenes.definitionReads.list, {
    campaignId,
    paginationOpts: { cursor: null, numItems: 8 }
  })
  // The GM shows the other, unpresented Scene to players (D87).
  expect(sceneList.page.map(({ name }) => name).sort()).toEqual(
    [STORY_CAMPAIGN.scene.name, STORY_CAMPAIGN.shownScene!.name].sort()
  )
  const storyScene = sceneList.page.find(({ name }) => name === STORY_CAMPAIGN.scene.name)
  expect(storyScene).toMatchObject({ name: STORY_CAMPAIGN.scene.name, campaignId })
  expect(storyScene!.counts).toMatchObject({ barriers: 3, tokens: 2 })
  const mapAsset = await t.run((ctx) =>
    ctx.db
      .query('mediaAssets')
      .withIndex('by_publicId', (q) => q.eq('id', storyScene!.map.assetId))
      .unique()
  )
  expect(mapAsset).toMatchObject({ profileClass: 'VTT_MAP', status: 'READY' })
  const bindings = await t.run(async (ctx) => ({
    scenes: (await ctx.db.query('encounterSceneBindings').collect()).length,
    tokens: (await ctx.db.query('encounterActorTokenBindings').collect())
      .map(({ tokenId }) => tokenId)
      .sort()
  }))
  expect(bindings).toEqual({
    scenes: 4,
    tokens: [
      reviewId(`${STORY_CAMPAIGN.slug}-scene-enemy-token`),
      reviewId(`${STORY_PLAYER_CAMPAIGN.slug}-scene-enemy-token`),
      ...[STORY_OPEN_CAMPAIGN, STORY_SHOVE_CAMPAIGN].flatMap(({ slug, creatures }) => [
        reviewId(`${slug}-scene-enemy-token`),
        ...creatures.map((_, index) => reviewId(`${slug}-scene-creature-${index}-token`))
      ])
    ].sort()
  })

  // The reader plays in a second Campaign the story host owns: joined through the invitation commands,
  // with its own Run bound to the presented Scene, whose ally token the reader controls.
  const playerCampaigns = (await t.run((ctx) => ctx.db.query('campaigns').collect())).filter(
    ({ name }) => name === STORY_PLAYER_CAMPAIGN.name
  )
  expect(playerCampaigns).toHaveLength(1)
  const playerCampaignId = playerCampaigns[0]!.id
  expect(playerCampaigns[0]!.ownerUserId).toBe(second.userId)
  expect(await activeMemberUserIds(playerCampaignId)).toEqual([first.userId, second.userId].sort())
  expect(
    (await reader.query(api.encounters.projectionReads.list, { campaignId: playerCampaignId })).map(
      ({ status }) => status
    )
  ).toEqual(['ACTIVE'])
  expect(
    (await reader.query(api.scenes.presentations.get, { campaignId: playerCampaignId }))?.campaignId
  ).toBe(playerCampaignId)
  expect(await presentedBoard(playerCampaignId, STORY_PLAYER_CAMPAIGN.scene.name)).toMatchObject({
    saves: 1,
    tokens: [
      [STORY_PLAYER_CAMPAIGN.scene.allyLabel, [first.userId]],
      [STORY_PLAYER_CAMPAIGN.enemyLabel, []]
    ].sort()
  })
  // Both Runs hold the placed zones the tabletop stories draw: the GM of the story Campaign reads both,
  // and the reader as a player in the second Campaign reads only the one in plain sight (MOVE-3.3).
  const zonesRead = async (id: string) =>
    (await reader.query(api.encounters.activeReads.active, { campaignId: id })).placedZones.map(
      ({ label, spotDc }) => [label, spotDc?.value ?? null]
    )
  expect(await zonesRead(campaignId)).toEqual(
    STORY_ZONES.map(({ label, ...zone }) => [label, 'spotDc' in zone ? zone.spotDc.value : null])
  )
  expect(await zonesRead(playerCampaignId)).toEqual(
    STORY_ZONES.filter((zone) => !('spotDc' in zone)).map(({ label }) => [label, null])
  )
  // The GM's command left the story creature poisoned and frightened at the seeded hit points, which
  // the tabletop stories read back as statuses on its token.
  const storyCreature = (
    await reader.query(api.encounters.activeReads.active, { campaignId })
  ).encounter?.actors.find(({ label }) => label === STORY_CAMPAIGN.enemyLabel)
  expect(storyCreature).toMatchObject({
    currentHitPoints: STORY_CAMPAIGN.enemyState.currentHitPoints,
    conditions: STORY_CAMPAIGN.enemyState.conditionCodes.map((code) => ({
      conditionTypeId: srdSystemRecord.conditionTypes.find((type) => type.code === code)!.id
    }))
  })

  // The reader plays in a third Campaign, with no fog, that its own host (the open host) runs: the
  // creatures, passive auras and statuses the tabletop stories read back.
  const openCampaigns = (await t.run((ctx) => ctx.db.query('campaigns').collect())).filter(
    ({ name }) => name === STORY_OPEN_CAMPAIGN.name
  )
  expect(openCampaigns).toHaveLength(1)
  const openCampaignId = openCampaigns[0]!.id
  expect(openCampaigns[0]!.ownerUserId).toBe(openHostUser.userId)
  expect(await activeMemberUserIds(openCampaignId)).toEqual(
    [first.userId, openHostUser.userId].sort()
  )
  expect(
    (await reader.query(api.encounters.projectionReads.list, { campaignId: openCampaignId })).map(
      ({ status }) => status
    )
  ).toEqual(['ACTIVE'])
  const openBoard = await presentedBoard(openCampaignId, STORY_OPEN_CAMPAIGN.scene.name)
  expect(openBoard).toMatchObject({ saves: 1, fogMode: 'OFF' })
  expect(openBoard.tokens).toHaveLength(2 + STORY_OPEN_CAMPAIGN.creatures.length)
  expect(openBoard.tokens).toEqual(
    expect.arrayContaining([
      [STORY_OPEN_CAMPAIGN.scene.allyLabel, [first.userId]],
      [STORY_OPEN_CAMPAIGN.enemyLabel, []]
    ])
  )
  const openActors = (
    await roomOpenHost.query(api.encounters.activeReads.active, {
      campaignId: openCampaignId
    })
  ).encounter?.actors
  const prone = srdSystemRecord.conditionTypes.find((type) => type.code === 'PRONE')!.id
  expect(
    openActors
      ?.filter(({ conditions }) => conditions.some((c) => c.conditionTypeId === prone))
      .map(({ label }) => label)
  ).toEqual([STORY_OPEN_CAMPAIGN.creatures[0].enemy.label])
  expect(
    openActors?.find(({ label }) => label === STORY_OPEN_CAMPAIGN.enemyLabel)?.conditions
  ).toHaveLength(STORY_OPEN_CAMPAIGN.enemyState.conditionCodes.length)
  // The GM confirmed one Balor's morale save as fleeing, which the GM's token shows as Fled.
  const { morale: expectedMorale } = STORY_OPEN_CAMPAIGN.creatures[2]
  expect(
    openActors?.flatMap((actor) =>
      'morale' in actor && actor.morale ? [[actor.label, actor.morale]] : []
    )
  ).toEqual([['Balor', expect.objectContaining(expectedMorale)]])
  // The GM reads both Balors' Fire Auras. A Convex read cannot tell which tokens a player's map draws
  // (D121), so the player's one visible aura is proved in the room, by the stories.
  expect(
    (await roomOpenHost.query(api.encounters.activeReads.active, { campaignId: openCampaignId }))
      .auras
  ).toHaveLength(2)
  // In a fourth Campaign the reader's Wolf shoved the Goblin aside and the Run waits on the reader to
  // pick where it lands (D157): the board picker the tabletop stories answer.
  const shoveCampaigns = (await t.run((ctx) => ctx.db.query('campaigns').collect())).filter(
    ({ name }) => name === STORY_SHOVE_CAMPAIGN.name
  )
  expect(shoveCampaigns).toHaveLength(1)
  const shoveCampaignId = shoveCampaigns[0]!.id
  expect(shoveCampaigns[0]!.ownerUserId).toBe(shoveHostUser.userId)
  expect(await activeMemberUserIds(shoveCampaignId)).toEqual(
    [first.userId, shoveHostUser.userId].sort()
  )
  expect(
    (await reader.query(api.encounters.projectionReads.list, { campaignId: shoveCampaignId })).map(
      ({ status }) => status
    )
  ).toEqual(['ACTIVE'])
  const shoveActors =
    (await roomShoveHost.query(api.encounters.activeReads.active, { campaignId: shoveCampaignId }))
      .encounter?.actors ?? []
  const [shover, shoved] = [
    STORY_SHOVE_CAMPAIGN.shove.shover,
    STORY_SHOVE_CAMPAIGN.shove.target
  ].map((index) => {
    const { sourceId } = STORY_SHOVE_CAMPAIGN.creatures[index]!.enemy
    return shoveActors.find((actor) => actor.kind === 'CREATURE' && actor.sourceId === sourceId)
  })
  expect(shover?.controllerUserIds).toEqual([first.userId])
  const shovePending = (
    await reader.query(api.encounters.activeReads.active, { campaignId: shoveCampaignId })
  ).pending
  expect(shovePending).toMatchObject({
    kind: 'FORCED_MOVEMENT_DESTINATION',
    sourceActorId: shover?.id,
    targetActorId: shoved?.id
  })
  expect(
    shovePending?.kind === 'FORCED_MOVEMENT_DESTINATION' ? shovePending.positions.length : 0
  ).toBeGreaterThan(1)
  // The reader watches a fifth Campaign's GM show a Scene, with no Run: the shown-scene viewer.
  const showingCampaigns = (await t.run((ctx) => ctx.db.query('campaigns').collect())).filter(
    ({ name }) => name === STORY_SHOWING_CAMPAIGN.name
  )
  expect(showingCampaigns).toHaveLength(1)
  const showingCampaignId = showingCampaigns[0]!.id
  expect(showingCampaigns[0]!.ownerUserId).toBe(showingHostUser.userId)
  expect(await activeMemberUserIds(showingCampaignId)).toEqual(
    [first.userId, showingHostUser.userId].sort()
  )
  expect(
    await reader.query(api.encounters.projectionReads.list, { campaignId: showingCampaignId })
  ).toEqual([])
  expect(
    (await reader.query(api.scenes.showings.current, { campaignId: showingCampaignId }))?.sceneName
  ).toBe(STORY_SHOWING_CAMPAIGN.shownScene.name)
  const settings = await reader.query(api.campaigns.playSettings.get, { campaignId })
  expect(settings).toMatchObject({ ...STORY_CAMPAIGN.playSettings, automationMode: 'ASSISTED' })
  expect(settings.initiativePolicyDefinitionId).not.toBeNull()
  const loot = await t.run((ctx) => ctx.db.query('lootTables').collect())
  expect(loot.map(({ owner, tables }) => [owner.kind, tables.map(({ name }) => name)])).toEqual([
    ['ENCOUNTER_ACTOR', [STORY_CAMPAIGN.lootTable.name]]
  ])

  // The reader table has the peer application and invitation and a blocked, reported stranger, and
  // each queued notification reached its recipient feed once. The player Campaign's own invitation
  // (the host's to the reader) is not the peer's, so it is left out of both.
  const social = await t.run(async (ctx) => ({
    applications: (await ctx.db.query('socialApplications').collect()).map(
      ({ message, status }) => [message, status]
    ),
    invitations: (await ctx.db.query('campaignInvites').collect())
      .filter(({ recipientUsername }) => recipientUsername === REVIEW_STORY_PEER.username)
      .map(({ recipientUsername, status }) => [recipientUsername, status]),
    blocks: (await ctx.db.query('socialBlocks').collect()).length,
    reports: (await ctx.db.query('socialReports').collect()).map(({ details }) => details)
  }))
  expect(social).toEqual({
    applications: [[STORY_SOCIAL.applicationMessage, 'SUBMITTED']],
    invitations: [[REVIEW_STORY_PEER.username, 'PENDING']],
    blocks: 1,
    reports: [STORY_SOCIAL.reportDetails]
  })
  const feedCount = async (client: StoryClient, kind: string) =>
    (await client.query(api.notifications.feed, {})).items.filter(({ data }) => data.kind === kind)
      .length
  expect(await feedCount(reader, 'SOCIAL_APPLICATION_SUBMITTED')).toBe(1)
  expect(await feedCount(clients[REVIEW_STORY_PEER.key], 'SOCIAL_INVITATION_RECEIVED')).toBe(1)

  // The superadmin story account reads the reader's report in the moderation queue.
  const queue = await clients[REVIEW_ADMIN.key].query(api.social.moderation.list, {
    paginationOpts: { cursor: null, numItems: 8 }
  })
  expect(queue.page.map(({ targetKind, reason, status }) => [targetKind, reason, status])).toEqual([
    ['PROFILE', 'OTHER', 'SUBMITTED']
  ])

  // The reader's listing is open; the peer hosts its own Campaign whose listing is still a draft,
  // which the listing editor stories open.
  const hosted = async (client: StoryClient) =>
    (
      await client.query(api.social.listings.listOwned, {
        paginationOpts: { cursor: null, numItems: 8 }
      })
    ).page.map(({ title, status }) => [title, status])
  expect(await hosted(reader)).toEqual([[STORY_CAMPAIGN.name, 'OPEN']])
  expect(await hosted(clients[REVIEW_STORY_PEER.key])).toEqual([
    [STORY_SOCIAL.peerTableName, 'DRAFT']
  ])

  // The System detail stories open one definition per state, found by label.
  const owned = (await t.run((ctx) => ctx.db.query('reusableDefinitions').collect())).filter(
    ({ ownerUserId }) => ownerUserId === first.userId
  )
  const stateOf = async (label: string) => {
    const matches = owned.filter((definition) => definition.label === label)
    expect(matches).toHaveLength(1)
    const { version, draftVersion, currentVersion } = await reader.query(definitionReferences.get, {
      definitionId: matches[0]!.id
    })
    return { version, draftVersion, currentVersion }
  }
  expect(await stateOf(STORY_DEFINITIONS.fresh.label)).toEqual({
    version: 0,
    draftVersion: null,
    currentVersion: null
  })
  expect(await stateOf(STORY_DEFINITIONS.drafted.label)).toEqual({
    version: 0,
    draftVersion: 0,
    currentVersion: null
  })
  expect(await stateOf(STORY_DEFINITIONS.published.label)).toEqual({
    version: 1,
    draftVersion: null,
    currentVersion: 1
  })
}, 240_000)

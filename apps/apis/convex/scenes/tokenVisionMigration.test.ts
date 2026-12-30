import migrations from '@convex-dev/migrations/test'
import { defineSchema, makeFunctionReference } from 'convex/server'
import { afterEach, expect, it, vi } from 'vitest'
import type {
  SceneDefinitionEntityPage,
  SceneDefinitionEntityPageInput
} from '@artificer-toolkit/schema/api/sceneDefinitionSave'
import type { SceneBarrier, SceneToken } from '@artificer-toolkit/shared/vtt/scene'
import { checksumCanonicalJson } from '@artificer-toolkit/shared/canonicalJson'
import { seedLiveToken } from '../../tests/fixtures/liveSceneToken'
import { createSceneDefinitionFixture, publishScene } from '../../tests/fixtures/sceneDefinitions'
import schema from '../schema'
import { parseLiveEntity } from './liveDocuments'

const runMigration = makeFunctionReference<'mutation', Record<string, never>, unknown>(
  'scenes/tokenVisionMigration:run'
)
const definitionEntities = makeFunctionReference<
  'query',
  SceneDefinitionEntityPageInput,
  SceneDefinitionEntityPage
>('scenes/definitionReads:entities')

/** The two values a token's `vision` held before D239: unset, or a hand-set cone. */
const CONE = {
  angleDegrees: 90,
  brightRange: 30,
  dimRange: 60,
  directionDegrees: 45,
  enabled: true
}

const token = (label: string): SceneToken => ({
  id: crypto.randomUUID(),
  assetId: null,
  controlledByUserIds: [],
  height: 1,
  width: 1,
  hidden: false,
  label,
  locked: false,
  position: { x: 100, y: 100 },
  rotationDegrees: 0,
  senses: []
})

afterEach(() => vi.useRealTimers())

/** A published Scene whose stored tokens, in its definition and its live state, still carry `vision`. */
async function legacyScene() {
  // The committed schema refuses these rows, so validation is off, as in the transitional deploy.
  const base = await createSceneDefinitionFixture(
    defineSchema(schema.tables, { schemaValidation: false })
  )
  migrations.register(base.t)
  const [scout, guard, gone] = [token('Scout'), token('Guard'), token('Gone')]
  const wall: SceneBarrier = {
    id: crypto.randomUUID(),
    kind: 'WALL',
    a: { x: 0, y: 0 },
    b: { x: 0, y: 100 },
    blocksLight: true,
    blocksMovement: true
  }
  const tokens = [scout, guard, gone]
  const { save, sceneId } = await publishScene(base, { tokens, barriers: [wall] })
  const live = { ...base, tokens, sceneId }
  await seedLiveToken(live, scout.id, { ...scout, position: { x: 200, y: 100 } })
  await seedLiveToken(live, gone.id, null)

  const legacyValue = (value: { collection: string; entity: object }) => ({
    ...value,
    entity: {
      ...value.entity,
      vision: 'label' in value.entity && value.entity.label === 'Scout' ? CONE : null
    }
  })
  await base.t.run(async (ctx) => {
    for (const { _id, _creationTime, ...row } of await ctx.db
      .query('sceneDefinitionEntities')
      .collect()) {
      if (row.value.collection !== 'tokens') continue
      const value = legacyValue(row.value)
      await ctx.db.replace(
        _id,
        JSON.parse(JSON.stringify({ ...row, value, checksum: checksumCanonicalJson(value) }))
      )
    }
    for (const { _id, _creationTime, checksum: _checksum, ...row } of await ctx.db
      .query('sceneLiveEntities')
      .collect()) {
      if (!row.value) continue
      const content = { ...row, value: legacyValue(row.value) }
      await ctx.db.replace(
        _id,
        JSON.parse(JSON.stringify({ ...content, checksum: checksumCanonicalJson(content) }))
      )
    }
  })

  const rows = () =>
    base.t.run(async (ctx) => ({
      definition: await ctx.db.query('sceneDefinitionEntities').collect(),
      live: await ctx.db.query('sceneLiveEntities').collect()
    }))
  const readDefinition = async (collection: 'tokens' | 'barriers') =>
    (
      await base.owner.caller.query(definitionEntities, {
        campaignId: base.campaign.id,
        sceneId: save.sceneId,
        saveId: save.saveId,
        collection,
        paginationOpts: { cursor: null, numItems: 8 }
      })
    ).page.map(({ value }) => value.entity)
  const migrate = async () => {
    vi.useFakeTimers()
    await base.t.mutation(runMigration, {})
    await base.t.finishAllScheduledFunctions(vi.runAllTimers)
    vi.useRealTimers()
  }
  return { base, scout, guard, gone, wall, rows, readDefinition, migrate }
}

it('removes the stored vision cone from definition and live tokens, and every Scene read accepts them', async () => {
  const scene = await legacyScene()
  const before = await scene.rows()
  await expect(scene.readDefinition('tokens')).rejects.toThrow()
  const legacyLive = before.live.find(({ value }) => value !== null)!
  expect(() => parseLiveEntity(legacyLive, 1)).toThrow()

  await scene.migrate()

  expect(await scene.readDefinition('tokens')).toEqual([scene.scout, scene.guard, scene.gone])
  const migrated = await scene.rows()
  expect(migrated.live.map((row) => parseLiveEntity(row, 1)).map(({ value }) => value)).toEqual([
    { collection: 'tokens', entity: { ...scene.scout, position: { x: 200, y: 100 } } },
    null
  ])
  // A wall and a removed token's tombstone hold no cone; their rows are untouched.
  const others = ({ definition, live }: typeof before) => [
    ...definition.filter(({ value }) => value.collection !== 'tokens'),
    ...live.filter(({ value }) => value === null)
  ]
  expect(await scene.readDefinition('barriers')).toEqual([scene.wall])
  expect(others(migrated)).toEqual(others(before))
  expect(others(migrated)).toHaveLength(2)

  // A second run changes nothing.
  await scene.migrate()
  expect(await scene.rows()).toEqual(migrated)
})

it('leaves live tokens alone while a live table still holds the Scene, and finishes once it closes', async () => {
  const scene = await legacyScene()
  const before = await scene.rows()
  const now = new Date().toISOString()
  const authority = await scene.base.t.run((ctx) =>
    ctx.db.insert('campaignLiveAuthorities', {
      campaignId: scene.base.campaign.id,
      epoch: crypto.randomUUID(),
      phase: 'DO_ACTIVE',
      activationFingerprint: 'a'.repeat(64),
      persistedSequence: 0,
      persistedStateChecksum: 'a'.repeat(64),
      createdAt: now,
      updatedAt: now
    })
  )

  await scene.migrate()
  expect((await scene.rows()).live).toEqual(before.live)

  await scene.base.t.run((ctx) => ctx.db.delete(authority))
  await scene.migrate()
  const { live } = await scene.rows()
  expect(live.map((row) => parseLiveEntity(row, 1).value?.entity)).toEqual([
    { ...scene.scout, position: { x: 200, y: 100 } },
    undefined
  ])
})

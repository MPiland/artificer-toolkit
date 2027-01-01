import { readFileSync } from 'node:fs'
import { brotliDecompressSync } from 'node:zlib'
import { runToCompletion } from '@convex-dev/migrations'
import migrations from '@convex-dev/migrations/test'
import type { TestConvex } from 'convex-test'
import { defineSchema } from 'convex/server'
import { expect, it, vi } from 'vitest'
import type { JsonValue } from '@artificer-toolkit/schema/projections/identity'
import { prepareSrdImport } from '@artificer-toolkit/source-data/srd/import.js'
import { convexTest } from '../../tests/convexTest'
import { fixture } from '../../tests/fixtures/characters'
import {
  convertedCounts,
  PATH_RESULTS_START,
  pathResultsMigrationPage,
  type PathResultsPosition,
  publishedRootAndVersion,
  runPathResultsMigration
} from '../../tests/fixtures/pathResultsMigration'
import { encodeSrdCorpus } from '../../tests/srdManifestEncoding'
import { api, components, internal } from '../_generated/api'
import type { TableNames } from '../_generated/dataModel'
import { readBlueprint } from '../encounters/blueprints'
import schema from '../schema'
import { readStoredAuthoredVersionDocument } from './documents'

/**
 * The staging order of `docs/runbooks/phase-8-2-release.md`, run over a store as staging holds it.
 *
 * `stagingStore.json.br` is that store: part of the corpus of release m949, seeded by the real code of
 * m952, with what one user made in it through the product, and then half of the changed records
 * replaced by the corpus of m952, which is where the seed of m952 stopped on staging. No code here can
 * write that shape again, so the file is a recording. Delete it with this test and the conversion,
 * once staging has migrated.
 */

const embedded = vi.hoisted(() => ({ encoded: '' }))
vi.mock('./srdManifest.generated', () => ({
  get srdManifestBrotliBase64() {
    return embedded.encoded
  }
}))

type Row = Record<string, unknown> & { _id: string }
type Tables = Partial<Record<TableNames, Row[]>>
type Store = {
  userId: string
  characterId: string
  homebrew: Record<string, string>
  draftId: string
  blueprintId: string
  subjectIds: string[]
  sheet: Record<string, unknown>
  tables: Tables
}

const TABLES = Object.keys(schema.tables) as TableNames[]
const STORE = new URL('../../tests/fixtures/stagingStore.json.br', import.meta.url)

function readStore(): Store {
  const text = brotliDecompressSync(readFileSync(STORE)).toString('utf8')
  // A stored payload part is bytes, recorded as its text.
  return JSON.parse(text, (_key, value: unknown) => {
    if (typeof value !== 'object' || value === null) return value
    if ('$text' in value) return new TextEncoder().encode(value.$text as string).buffer
    if ('$bytes' in value)
      return Uint8Array.from(Buffer.from(value.$bytes as string, 'base64')).buffer
    return value
  }) as Store
}

function withRowIds(value: unknown, ids: ReadonlyMap<string, string>): unknown {
  if (typeof value === 'string') return ids.get(value) ?? value
  if (typeof value !== 'object' || value === null || value instanceof ArrayBuffer) return value
  if (Array.isArray(value)) return value.map((item) => withRowIds(item, ids))
  return Object.fromEntries(
    Object.entries(value).map(([key, child]) => [key, withRowIds(child, ids)])
  )
}

/** Inserts every row of `tables`. The test database gives each a new id and creation time. */
async function copyInto(t: TestConvex<typeof schema>, tables: Tables) {
  const ids = new Map<string, string>()
  // A root names its version's row id, the one reference between rows by `_id`.
  const ordered = [
    'authoredVersions' as const,
    ...TABLES.filter((name) => name !== 'authoredVersions')
  ]
  for (const table of ordered) {
    const rows = tables[table] ?? []
    for (let start = 0; start < rows.length; start += 50)
      await t.run(async (ctx) => {
        for (const { _id, _creationTime, ...row } of rows.slice(start, start + 50))
          ids.set(_id, await ctx.db.insert(table, withRowIds(row, ids) as never))
      })
  }
  // A root's catalogue facts state the creation time of its version.
  await t.run(async (ctx) => {
    for (const root of await ctx.db.query('authoredRoots').collect()) {
      const version = (await ctx.db.get(root.currentVersionId))!
      const activeUpdatedAt = new Date(version._creationTime).toISOString()
      if (root.catalogue)
        await ctx.db.patch(root._id, { catalogue: { ...root.catalogue, activeUpdatedAt } })
    }
  })
}

async function readTables(t: TestConvex<typeof schema>) {
  const tables: Tables = {}
  for (const table of TABLES)
    tables[table] = (await t.run((ctx) => ctx.db.query(table).collect())) as unknown as Row[]
  return tables
}

/** A deployment holding `store`, with its user signed in. */
async function deploymentWith(store: Store, tableSchema: typeof schema) {
  const { t, owner } = await fixture(tableSchema)
  migrations.register(t)
  const authUserId = await t.run(async (ctx) => {
    const profiles = await ctx.db.query('userProfiles').collect()
    const signedIn = profiles.find(({ userId }) => userId === owner.userId)!.authUserId
    for (const table of TABLES)
      for (const row of await ctx.db.query(table).collect()) await ctx.db.delete(row._id)
    return signedIn
  })
  await copyInto(t, store.tables)
  await t.run(async (ctx) => {
    const profiles = await ctx.db.query('userProfiles').collect()
    const author = profiles.find(({ userId }) => userId === store.userId)!
    await ctx.db.patch(author._id, { authUserId })
  })
  return { t, caller: owner.caller }
}

/** Every name and description in `value`, sorted: what its author wrote, whatever shape holds it. */
function authoredTexts(value: unknown): string[] {
  if (typeof value !== 'object' || value === null) return []
  return Object.entries(value)
    .flatMap(([key, child]) =>
      (key === 'label' || key === 'description') && typeof child === 'string'
        ? [child]
        : authoredTexts(child)
    )
    .sort()
}

/** An authored document as its author knows it. */
function authored(document: JsonValue) {
  const { abilityScores, hitPoints, speeds, features } = document as {
    abilityScores?: JsonValue
    hitPoints?: JsonValue
    speeds?: JsonValue
    features?: { label: string; description: string }[]
  }
  // The damage and condition lists of a creature are an undescribed feature now (D245).
  const isDefenses = ({ label, description }: { label: string; description: string }) =>
    label === 'Defenses' && description === ''
  return {
    texts: authoredTexts({
      ...(document as object),
      features: features?.filter((feature) => !isDefenses(feature))
    }),
    abilityScores,
    hitPoints,
    speeds
  }
}

type Setup = { enemies: JsonValue[]; snapshots: { payload: JsonValue }[] }

/** What the user made, as stored: each published item, the open draft and the Blueprint's setup. */
function readUserContent(t: TestConvex<typeof schema>, { userId, draftId }: Store) {
  return t.run(async (ctx) => {
    const roots = (await ctx.db.query('authoredRoots').collect()).filter(
      ({ ownerUserId }) => ownerUserId === userId
    )
    const published = []
    for (const { id, label } of roots) {
      const { version } = await publishedRootAndVersion(ctx, id)
      const document = await readStoredAuthoredVersionDocument(ctx, version)
      published.push({ id, label, versionId: version.versionId, ...authored(document) })
    }
    const parts = (await ctx.db.query('authoredDraftPayloadChunks').collect())
      .filter(({ subjectId }) => subjectId === draftId)
      .toSorted((left, right) => left.chunkIndex - right.chunkIndex)
    const draft: JsonValue = JSON.parse(
      parts.map(({ bytes }) => new TextDecoder().decode(bytes)).join('')
    )
    const blueprints = await ctx.db.query('encounterBlueprints').collect()
    const setup: Setup = JSON.parse(blueprints[0]!.setupJson)
    return {
      published,
      draft: authored(draft),
      blueprint: {
        id: blueprints[0]!.id,
        name: blueprints[0]!.name,
        enemies: setup.enemies,
        creatures: setup.snapshots.map(({ payload }) => authored(payload))
      }
    }
  })
}

it('takes a store in the shape of staging to one the validated schema accepts, in the documented order', async () => {
  const store = readStore()
  const srd = prepareSrdImport()
  const subjects = srd.subjects.filter(({ id }) => store.subjectIds.includes(id))
  expect(subjects).toHaveLength(store.subjectIds.length)
  embedded.encoded = encodeSrdCorpus({
    systems: srd.systems,
    subjects,
    definitions: srd.definitions,
    catalogue: srd.catalogue,
    contentSource: srd.contentSource
  }).encoded
  const modules = import.meta.glob('/apps/apis/convex/**/*.*s')
  // Why the order starts with a deploy that does not validate what is stored.
  await expect(copyInto(convexTest(schema, modules), store.tables)).rejects.toThrow(
    'Validator error'
  )

  const transitional = defineSchema(schema.tables, { schemaValidation: false })
  const { t, caller } = await deploymentWith(store, transitional as unknown as typeof schema)
  const before = await readUserContent(t, store)
  expect(before.published).toHaveLength(7)
  expect(before.blueprint.creatures).toHaveLength(42)

  const dryRun = await t.action(runPathResultsMigration, { dryRun: true })
  expect(dryRun.refusals).toEqual([])
  expect(convertedCounts(dryRun)).toMatchObject({
    authoredDrafts: 1,
    encounterBlueprints: 1,
    systemVocabularySnapshots: 1
  })
  // A run stops between two creatures of the Blueprint: one is converted, and the row is readable.
  const { defenseTypes } = await t.query(internal.content.pathResultsMigration.defenseTypes, {
    cursor: null
  })
  const step = (at: PathResultsPosition) =>
    t.mutation(pathResultsMigrationPage, {
      store: dryRun.stores.findIndex(({ table }) => table === 'encounterBlueprints'),
      at,
      write: true,
      defenseTypes
    })
  const checked = await step(PATH_RESULTS_START)
  expect(checked.next).toEqual({ cursor: null, step: 1, converted: false })
  expect((await step(checked.next!)).next).toEqual({ cursor: null, step: 2, converted: true })
  const readBlueprintRow = async () =>
    (await t.run((ctx) => ctx.db.query('encounterBlueprints').first()))!
  const halfway = await readBlueprintRow()
  expect(readBlueprint(halfway).id).toBe(store.blueprintId)
  const [formerSnapshots, snapshots] = [
    store.tables.encounterBlueprints![0]!.setupJson as string,
    halfway.setupJson
  ].map((json) => (JSON.parse(json) as Setup).snapshots.map((item) => JSON.stringify(item)))
  expect(snapshots![0]).not.toBe(formerSnapshots![0])
  expect(snapshots!.slice(1)).toEqual(formerSnapshots!.slice(1))

  expect((await t.action(runPathResultsMigration, { dryRun: false })).written).toBe(true)
  expect(convertedCounts(await t.action(runPathResultsMigration, { dryRun: false }))).toEqual({})

  await expect(t.action(internal.content.seed.seed, {})).rejects.toThrow(
    'Remove them with content/retiredDefinitions:run first.'
  )
  const { definitions } = await t.action(internal.content.retiredDefinitions.run, {})
  expect(definitions.map(({ label }) => label).sort()).toEqual([
    'Breathing availability',
    'Recharge 4–6 lifecycle',
    'Recharge 5–6 graph',
    'Recharge 5–6 lifecycle',
    'Recharge 6 graph',
    'Recharge 6 lifecycle'
  ])
  const confirmedIds = definitions.map(({ id }) => id)
  expect(await t.action(internal.content.retiredDefinitions.run, { confirmedIds })).toMatchObject({
    removed: true
  })

  await t.action(internal.content.seed.seed, {})
  const backfilled = await t.run((ctx) =>
    runToCompletion(
      ctx,
      components.migrations,
      internal.content.sourceMigrations.backfillAuthoringSources
    )
  )
  expect(backfilled.isDone).toBe(true)
  expect(await t.action(internal.content.seed.audit, {})).toMatchObject({
    subjects: subjects.length,
    definitions: srd.definitions.length
  })

  // The normal deploy reads every stored row against the schema.
  const after = await readTables(t)
  await copyInto(convexTest(schema, modules), after)
  const text = JSON.stringify(after, (_key, value: unknown) =>
    value instanceof ArrayBuffer ? new TextDecoder().decode(value) : value
  )
  expect(confirmedIds.filter((id) => text.includes(id))).toEqual([])

  expect(await readUserContent(t, store)).toEqual(before)
  expect(readBlueprint(await readBlueprintRow()).id).toBe(store.blueprintId)
  expect(await caller.query(api.characters.sheet.get, { id: store.characterId })).toEqual(
    store.sheet
  )
}, 240_000)

import { defineSchema } from 'convex/server'
import { beforeEach, expect, it, vi } from 'vitest'
import {
  SRD_CONTENT_SOURCE,
  SRD_RULES_CATALOGUE
} from '@artificer-toolkit/source-data/srd/catalogue.js'
import { prepareSrdImport } from '@artificer-toolkit/source-data/srd/import.js'
import { srdSystemRecord } from '@artificer-toolkit/source-data/srd/vocabulary.js'
import { checksumRuleDocument } from '@artificer-toolkit/shared/rules'
import { convexTest } from '../../tests/convexTest'
import { importedSubject } from '../../tests/fixtures/publication'
import { plainWolf } from '../../tests/fixtures/srdCreatures'
import { encodeSrdCorpus } from '../../tests/srdManifestEncoding'
import { internal } from '../_generated/api'
import type { TableNames } from '../_generated/dataModel'
import type { MutationCtx } from '../_generated/server'
import schema from '../schema'
import { partTables } from './retiredDefinitionRows'

const embedded = vi.hoisted(() => ({ encoded: '' }))
vi.mock('./srdManifest.generated', () => ({
  get srdManifestBrotliBase64() {
    return embedded.encoded
  }
}))

const [kept, retired] = prepareSrdImport().definitions.filter(
  // The System names its senses and conditions too, and the seed never drops a vocabulary entry.
  ({ id }) => !JSON.stringify(srdSystemRecord).includes(id)
)
if (!kept || !retired) throw new Error('Expected two SRD definitions.')

/** The SRD Wolf with a text that names `definition`. */
function wolfWith(definition: { id: string }) {
  const document = { ...plainWolf, description: definition.id }
  return importedSubject({ ...plainWolf, subjectKind: 'CREATURE', document })
}

function embed(definitions: unknown[], subject = wolfWith(kept)) {
  const document = JSON.parse(JSON.stringify(srdSystemRecord)) as unknown
  embedded.encoded = encodeSrdCorpus({
    systems: [
      { id: srdSystemRecord.id, document, checksum: checksumRuleDocument(srdSystemRecord) }
    ],
    subjects: [subject],
    definitions,
    catalogue: SRD_RULES_CATALOGUE,
    contentSource: SRD_CONTENT_SOURCE
  }).encoded
}

const run = internal.content.retiredDefinitions.run
const seed = internal.content.seed.seed
const confirmed = { confirmedIds: [retired.id] }

/** A store seeded with both senses, under a corpus that has since dropped one of them. */
async function storeWithRetired() {
  const t = convexTest(
    // A test row stands for any stored row that holds the id, whatever its table requires.
    defineSchema(schema.tables, { schemaValidation: false }) as unknown as typeof schema,
    import.meta.glob('/apps/apis/convex/**/*.*s')
  )
  embed([kept, retired], wolfWith(retired))
  await t.action(seed, {})
  embed([kept])
  return {
    t,
    definitionIds: () =>
      t.run(async (ctx) =>
        (await ctx.db.query('reusableDefinitions').collect()).map(({ id }) => id)
      )
  }
}

const insertAny = (ctx: MutationCtx, table: TableNames, row: object) =>
  ctx.db.insert(table, row as never)

let store: Awaited<ReturnType<typeof storeWithRetired>>
beforeEach(async () => {
  store = await storeWithRetired()
}, 60_000)

it('lists a retired definition with what names it, removes it once confirmed, and then lets the seed run', async () => {
  const { t, definitionIds } = store
  await expect(t.action(seed, {})).rejects.toThrow('content/retiredDefinitions:run')

  const listed = await t.action(run, {})

  expect(listed.removed).toBe(false)
  expect(listed.definitions).toEqual([
    {
      id: retired.id,
      label: retired.label,
      family: retired.definitionFamilyKey,
      references: expect.arrayContaining([
        expect.objectContaining({
          table: 'authoredVersionPayloadChunks',
          state: 'REPLACED_BY_SEED'
        })
      ])
    }
  ])
  // Only the Wolf names it, and the seed writes the Wolf again without it.
  const { references } = listed.definitions[0]!
  expect(references.filter(({ state }) => state !== 'REPLACED_BY_SEED')).toEqual([])
  expect(await definitionIds()).toHaveLength(2)

  await expect(t.action(run, { confirmedIds: [] })).rejects.toThrow(
    `These definitions are retired too and not confirmed: ${retired.id}.`
  )
  await expect(t.action(run, { confirmedIds: [retired.id, kept.id] })).rejects.toThrow(
    `The corpus still holds ${kept.id}.`
  )
  expect(await definitionIds()).toHaveLength(2)

  expect(await t.action(run, confirmed)).toEqual({ ...listed, removed: true })
  expect(await definitionIds()).toEqual([kept.id])
  expect(await t.action(run, confirmed)).toEqual({ removed: false, definitions: [] })

  expect(await t.action(seed, {})).toMatchObject({ definitions: 1, subjects: 1 })
}, 60_000)

it('refuses while canonical content the corpus keeps, or a copy a user owns, names the definition', async () => {
  const { t, definitionIds } = store
  embed([kept], wolfWith(retired))
  await expect(t.action(run, confirmed)).rejects.toThrow('still name a retired definition')

  embed([kept])
  await t.run(async (ctx) => {
    const root = (await ctx.db.query('authoredRoots').first())!
    await ctx.db.patch(root._id, { ownerUserId: 'author' })
  })
  await expect(t.action(run, confirmed)).rejects.toThrow('still name a retired definition')
  expect(await definitionIds()).toHaveLength(2)
}, 60_000)

it('finds a reference in every table of the schema, and refuses while a live table is open', async () => {
  const { t, definitionIds } = store
  const tables = (Object.keys(schema.tables) as TableNames[]).filter(
    (table) => table !== 'campaignLiveAuthorities'
  )
  await t.run(async (ctx) => {
    for (const table of tables)
      await insertAny(ctx, table, {
        id: `row of ${table}`,
        ownerUserId: 'author',
        json: JSON.stringify({ nested: [retired.id] })
      })
  })

  const { definitions } = await t.action(run, {})

  const inUse = definitions[0]!.references.filter(({ state }) => state === 'IN_USE')
  expect(inUse.map(({ table, id }) => `${table} ${id}`).sort()).toEqual(
    tables.map((table) => `${table} row of ${table}`).sort()
  )
  await expect(t.action(run, confirmed)).rejects.toThrow(
    `Nothing was removed: ${tables.length} stored rows still name a retired definition.`
  )
  expect(await definitionIds()).toContain(retired.id)

  await t.run((ctx) => insertAny(ctx, 'campaignLiveAuthorities', {}))
  await expect(t.action(run, {})).rejects.toThrow('A live table is open')
}, 120_000)

it('finds an id that is cut in two between the parts of one document', async () => {
  const { t } = store
  expect(partTables.map(({ table }) => table).sort()).toEqual(
    Object.keys(schema.tables)
      // A fog chunk is a map region of its own, not part of a longer text.
      .filter((table) => /(Chunks|Parts)$/.test(table) && table !== 'sceneFogChunks')
      .sort()
  )
  const halves = [`{"id":"${retired.id.slice(0, 20)}`, `${retired.id.slice(20)}"}`]
  await t.run(async (ctx) => {
    for (const { table } of partTables)
      for (const [index, half] of halves.entries())
        await insertAny(ctx, table, {
          ...{ subjectId: 'document', payloadId: 'document', versionId: 'document' },
          ...{ characterId: 'document', occurrenceId: 'document', ledgerId: 'document' },
          ...{ chunkIndex: index, sequence: index, index },
          bytes: new TextEncoder().encode(half).buffer,
          partJson: half
        })
  })

  const { definitions } = await t.action(run, {})

  expect(
    definitions[0]!.references
      .filter(({ state }) => state === 'IN_USE')
      .map(({ table }) => table)
      .sort()
  ).toEqual(partTables.map(({ table }) => table).sort())
}, 60_000)

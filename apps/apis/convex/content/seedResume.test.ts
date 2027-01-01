import { convexTest } from '../../tests/convexTest'
import type { TestConvex } from 'convex-test'
import { expect, it, vi } from 'vitest'
import { prepareSrdImport } from '@artificer-toolkit/source-data/srd/import.js'
import { jsonValueSchema } from '@artificer-toolkit/schema/projections/identity'
import type { SourceImportSubjectDto } from '@artificer-toolkit/schema/api/sourceImport'
import { checksumRuleDocument } from '@artificer-toolkit/shared/rules'
import { encodeBrotliBase64 } from '../../tests/srdManifestEncoding'
import { importedSubject } from '../../tests/fixtures/publication'
import { internal } from '../_generated/api'
import schema from '../schema'

const embedded = vi.hoisted(() => ({ encoded: '' }))
vi.mock('./srdManifest.generated', () => ({
  get srdManifestBrotliBase64() {
    return embedded.encoded
  }
}))

// Stops the seed the way a timeout does: the batches before it are committed, the rest never run.
const interruption = vi.hoisted(() => ({ afterBatches: Infinity }))
vi.mock('./importBatches', async (importActual) => {
  const actual = await importActual<typeof import('./importBatches')>()
  return {
    ...actual,
    *sourceImportBatches<T>(...args: Parameters<typeof actual.sourceImportBatches<T>>) {
      let batches = 0
      for (const batch of actual.sourceImportBatches(...args)) {
        if (batches++ === interruption.afterBatches) throw new Error('The seed was stopped.')
        yield batch
      }
    }
  }
})

const manifest = prepareSrdImport()
const LABELS = [
  'Monk',
  'Way of the Open Hand',
  'Elf',
  'High Elf',
  'Dagger',
  'Dagger +1',
  'Acolyte',
  'Fire Bolt',
  'Wolf'
]
const corpusN = LABELS.map((label) => {
  const subject = manifest.subjects.find((candidate) => candidate.label === label)
  if (!subject) throw new Error(`Missing SRD ${label}.`)
  return subject
}).toSorted((a, b) => (a.id < b.id ? -1 : 1))
// Every record changes, so a stop leaves new parents over old children.
const corpusNext = corpusN.map((subject) =>
  importedSubject({
    ...subject,
    document: { ...(subject.document as object), description: 'Revised.' }
  })
)

function embed(subjects: readonly SourceImportSubjectDto[]) {
  const { systems, catalogue, contentSource } = manifest
  const corpus = { systems, subjects, definitions: [], catalogue, contentSource }
  const manifestChecksum = checksumRuleDocument(jsonValueSchema.parse(corpus))
  embedded.encoded = encodeBrotliBase64(JSON.stringify({ ...corpus, manifestChecksum }))
}

const CONTENT_TABLES = [
  'authoredRoots',
  'authoredVersions',
  'authoredVersionPayloadChunks',
  'authoredVersionCompilations',
  'authoredSourceFacts',
  'authoredSpellClasses',
  'authoredCatalogueCounts',
  'authoredCatalogueOwnerCounts'
] as const

/** Every stored content row without what differs between two identical runs: row ids and times. */
async function storedContent(t: TestConvex<typeof schema>) {
  const volatile = new Set(['_id', '_creationTime', 'currentVersionId', 'activeUpdatedAt'])
  return await t.run(async (ctx) => {
    const tables: Record<string, string[]> = {}
    for (const table of CONTENT_TABLES)
      tables[table] = (await ctx.db.query(table).collect())
        .map((row) =>
          JSON.stringify(row, (key, value: unknown) =>
            volatile.has(key)
              ? undefined
              : value instanceof ArrayBuffer
                ? [...new Uint8Array(value)].join()
                : value
          )
        )
        .toSorted()
    return tables
  })
}

async function seededWithN() {
  const t = convexTest(schema, import.meta.glob('/apps/apis/convex/**/*.*s'))
  interruption.afterBatches = Infinity
  embed(corpusN)
  await t.action(internal.content.seed.seed, {})
  embed(corpusNext)
  return t
}

it('ends with the same stored content when it is stopped midway and run again', async () => {
  const uninterrupted = await seededWithN()
  expect(await uninterrupted.action(internal.content.seed.seed, {})).toMatchObject({
    inserted: 0,
    replaced: corpusN.length
  })

  const resumed = await seededWithN()
  const half = Math.floor(corpusN.length / 2)
  interruption.afterBatches = half
  await expect(resumed.action(internal.content.seed.seed, {})).rejects.toThrow(
    'The seed was stopped.'
  )
  await expect(resumed.action(internal.content.seed.audit, {})).rejects.toThrow()
  interruption.afterBatches = Infinity
  // Each replaced record is a batch alone, so the stop kept the first half and only the rest is left.
  expect(await resumed.action(internal.content.seed.seed, {})).toMatchObject({
    inserted: 0,
    replaced: corpusN.length - half
  })

  expect(await resumed.action(internal.content.seed.audit, {})).toMatchObject({
    subjects: corpusN.length
  })
  expect(await storedContent(resumed)).toEqual(await storedContent(uninterrupted))
}, 240_000)

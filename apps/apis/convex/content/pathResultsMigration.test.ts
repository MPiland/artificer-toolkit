import { SRD, srdByLabel } from '@artificer-toolkit/rules-runtime/testing/dnd5eSrdCharacter'
import { creatureFeature } from '@artificer-toolkit/rules-runtime/testing/dnd5eSrdEncounter'
import { creatureAuthoredDtoSchema } from '@artificer-toolkit/schema/subjects/creature'
import { defensesFeature } from '@artificer-toolkit/source-data/srd/defenseGrants.js'
import { conditionTypeId } from '@artificer-toolkit/source-data/srd/spells/shared.js'
import { defineSchema, makeFunctionReference } from 'convex/server'
import type { ValidatorJSON } from 'convex/values'
import { describe, expect, it } from 'vitest'
import { authoredCatalogueMetadataSchema } from '@artificer-toolkit/schema/api/authoredCatalogue'
import type {
  AuthoredDetailReadInput,
  AuthoredDetailReadResult
} from '@artificer-toolkit/schema/api/content'
import {
  authoredPublishDraftInputSchema,
  authoredStoredCompilationSchema,
  type AuthoredPublicationDocument,
  type AuthoredPublicationResult,
  type AuthoredPublishDraftInput
} from '@artificer-toolkit/schema/api/authoredPublication'
import { jsonValueSchema, type JsonValue } from '@artificer-toolkit/schema/projections/identity'
import { checksumCanonicalJson } from '@artificer-toolkit/shared/canonicalJson'
import { spellAuthoredDtoSchema } from '@artificer-toolkit/schema/subjects/spell'
import {
  canonicalizeRuleDocument,
  checksumCanonicalRuleDocument
} from '@artificer-toolkit/shared/rules/checksum'
import { bard } from '@artificer-toolkit/source-data/srd/classes/bard.js'
import { druid } from '@artificer-toolkit/source-data/srd/classes/druid.js'
import { sorcerer } from '@artificer-toolkit/source-data/srd/classes/sorcerer.js'
import { wizard } from '@artificer-toolkit/source-data/srd/classes/wizard.js'
import { heatMetal } from '@artificer-toolkit/source-data/srd/spells/heat-metal.js'
import { prismaticSpray } from '@artificer-toolkit/source-data/srd/spells/prismatic-spray.js'
import { srdSystemRecord } from '@artificer-toolkit/source-data/srd/vocabulary.js'
import {
  convertedCounts,
  formerCastingTimeShape,
  formerDefenseShape,
  formerPathShape,
  PATH_RESULTS_START,
  pathResultsMigrationPage,
  type PathResultsPosition,
  publishedRootAndVersion,
  repeatedPathShape,
  runPathResultsMigration
} from '../../tests/fixtures/pathResultsMigration'
import {
  importedSubject,
  publicationFixture,
  readSpellClassRows
} from '../../tests/fixtures/publication'
import { plainWolf } from '../../tests/fixtures/srdCreatures'
import { api } from '../_generated/api'
import type { MutationCtx, QueryCtx } from '../_generated/server'
import schema from '../schema'
import { syncCatalogueMetadata } from './catalogueMetadata'
import {
  deleteDraftPayload,
  insertDraftPayload,
  readAuthoredVersionCompilationRow,
  readDraftPayloadJson,
  readStoredAuthoredVersionDocument,
  replaceAuthoredVersionCompilation,
  replaceAuthoredVersionDocument
} from './documents'
import { convertPathResults } from './pathResultsConversion'
import { pathResultColumns } from './pathResultsMigration'
import { compilePublicationDocument } from './publicationDocument'
import { readStoredSourceFacts, writeSourceFacts } from './sourceFacts'

const publish = makeFunctionReference<
  'mutation',
  AuthoredPublishDraftInput,
  AuthoredPublicationResult
>('content/publication:publishDraft')
const details = makeFunctionReference<'query', AuthoredDetailReadInput, AuthoredDetailReadResult>(
  'content/details:get'
)

const STALE_CHECKSUM = 'f'.repeat(64)

/**
 * A homebrew copy of Heat Metal (its repeat offers embed the authored Effect in its compilation),
 * published and then being edited, an unpublished copy of Prismatic Spray, and both SRD Spells.
 */
async function fixture(tableSchema = schema) {
  const base = await publicationFixture(
    import.meta.glob('/apps/apis/convex/**/*.*s'),
    import.meta.glob('../betterAuth/**/*.*s'),
    [
      [heatMetal, prismaticSpray].map((spell) =>
        importedSubject({ subjectKind: 'SPELL', ...spell, document: spell })
      ),
      ...[bard, druid, sorcerer, wizard].map((record) => [
        importedSubject({ subjectKind: 'CLASS', ...record, document: record })
      ])
    ],
    tableSchema
  )
  const { caller } = base.first
  const copy = await caller.mutation(api.content.drafts.duplicate, {
    subjectKind: 'SPELL',
    subjectId: heatMetal.id
  })
  await caller.mutation(
    publish,
    authoredPublishDraftInputSchema.parse({
      subjectKind: 'SPELL',
      subjectId: copy.subjectId,
      expectedDraftUpdatedAt: copy.updatedAt
    })
  )
  const edit = await caller.mutation(api.content.drafts.save, {
    subjectKind: 'SPELL',
    subjectId: copy.subjectId,
    systemId: copy.systemId,
    label: 'Hotter Metal',
    payload: { ...copy.payload, description: 'Unpublished' }
  })
  const unfinished = await caller.mutation(api.content.drafts.duplicate, {
    subjectKind: 'SPELL',
    subjectId: prismaticSpray.id
  })
  return { ...base, homebrewId: copy.subjectId, edit, unfinishedId: unfinished.subjectId }
}

async function readDraftRow(ctx: QueryCtx, subjectId: string) {
  const draft = await ctx.db
    .query('authoredDrafts')
    .withIndex('by_subjectId', (query) => query.eq('subjectId', subjectId))
    .unique()
  if (!draft) throw new Error('Missing draft fixture.')
  return draft
}

async function readDraftState(ctx: QueryCtx, subjectId: string) {
  const draft = await readDraftRow(ctx, subjectId)
  const payload: JsonValue = JSON.parse(await readDraftPayloadJson(ctx, draft))
  return {
    basePublishedChecksum: draft.basePublishedChecksum,
    updatedAt: draft.updatedAt,
    payload
  }
}

/** Everything stored for a published item: its root, version row, document and derived rows. */
async function readPublishedState(ctx: QueryCtx, subjectId: string) {
  const { root, version } = await publishedRootAndVersion(ctx, subjectId)
  return {
    root,
    version,
    document: await readStoredAuthoredVersionDocument(ctx, version),
    compilation: (await readAuthoredVersionCompilationRow(ctx, version))?.compilation,
    facts: await readStoredSourceFacts(ctx, root)
  }
}

/**
 * Stores a published item as it was before the conversion, with every row bound to its checksum.
 * `compiled` gives the projection the compiler wrote for that document, where it can still read it.
 */
async function storeFormerPublished(
  ctx: MutationCtx,
  subjectId: string,
  former = formerPathShape,
  compiled?: (document: JsonValue) => string
) {
  const { root, version } = await publishedRootAndVersion(ctx, subjectId)
  const original = await readStoredAuthoredVersionDocument(ctx, version)
  const document = former(original)
  expect(document).not.toEqual(original)
  expect(convertPathResults(document)).toEqual(original)
  const checksum = await replaceAuthoredVersionDocument(
    ctx,
    version,
    canonicalizeRuleDocument(document)
  )
  const stored = await readAuthoredVersionCompilationRow(ctx, version)
  if (stored) {
    const projectionJson =
      compiled?.(document) ??
      canonicalizeRuleDocument(former(JSON.parse(stored.compilation.projectionJson)))
    await replaceAuthoredVersionCompilation(
      ctx,
      version,
      authoredStoredCompilationSchema.parse({
        ...stored.compilation,
        authoredChecksum: checksum,
        projectionJson,
        projectionChecksum: checksumCanonicalRuleDocument(projectionJson)
      })
    )
  }
  await ctx.db.patch(root._id, { checksum })
  const facts = await readStoredSourceFacts(ctx, root)
  if (facts) await writeSourceFacts(ctx, root.id, { ...facts, checksum })
  if (root.catalogue)
    await syncCatalogueMetadata(
      ctx,
      root._id,
      authoredCatalogueMetadataSchema.parse({ ...root.catalogue, checksum })
    )
  return checksum
}

/** Stores a draft's payload as it was before the conversion, optionally left unfinished. */
async function storeFormerDraft(
  ctx: MutationCtx,
  subjectId: string,
  change: { basePublishedChecksum?: string; unfinish?: (payload: JsonValue) => JsonValue },
  shape = formerPathShape
) {
  const draft = await readDraftRow(ctx, subjectId)
  const former = shape(JSON.parse(await readDraftPayloadJson(ctx, draft)))
  const payloadJson = canonicalizeRuleDocument(change.unfinish?.(former) ?? former)
  const basePublishedChecksum = change.basePublishedChecksum ?? draft.basePublishedChecksum
  if ('payloadJson' in draft) return ctx.db.patch(draft._id, { payloadJson, basePublishedChecksum })
  const payloadId = await insertDraftPayload(
    ctx,
    draft.subjectId,
    draft.systemId,
    payloadJson,
    draft.importJobId
  )
  await ctx.db.patch(draft._id, { payloadId, basePublishedChecksum })
  await deleteDraftPayload(ctx, draft)
}

type AuthoredPath = Record<string, JsonValue>

/** The first path of a Spell payload's first Effect. */
function firstPath(payload: JsonValue) {
  return (payload as { effects: { paths: AuthoredPath[] }[] }).effects[0]!.paths[0]!
}

/** An author who has added a path and not yet given it any result. */
function withoutFirstPathResults(payload: JsonValue): JsonValue {
  const copy: JsonValue = JSON.parse(JSON.stringify(payload))
  const path = firstPath(copy)
  for (const key of ['resultBlock', 'options', 'rows']) delete path[key]
  return copy
}

/**
 * The fixture as staging holds it: the homebrew Spell, its edit and the unpublished copy in the
 * former shape, and one SRD Spell too. Returns what the product had stored for them.
 */
async function storeFormerContent(
  { t, homebrewId, unfinishedId }: Awaited<ReturnType<typeof fixture>>,
  editBase?: string
) {
  const before = await t.run(async (ctx) => ({
    homebrew: await readPublishedState(ctx, homebrewId),
    edit: await readDraftState(ctx, homebrewId),
    unfinished: await readDraftState(ctx, unfinishedId)
  }))
  const classRows = await readSpellClassRows(t, homebrewId)
  await t.run(async (ctx) => {
    const formerChecksum = await storeFormerPublished(ctx, homebrewId)
    await storeFormerPublished(ctx, prismaticSpray.id)
    await storeFormerDraft(ctx, homebrewId, { basePublishedChecksum: editBase ?? formerChecksum })
    await storeFormerDraft(ctx, unfinishedId, { unfinish: withoutFirstPathResults })
  })
  return { ...before, classRows }
}

function freeJsonColumns(json: ValidatorJSON, path: string): string[] {
  switch (json.type) {
    case 'any':
    case 'bytes':
      return [path]
    case 'string':
      return /json$/i.test(path) ? [path] : []
    case 'object':
      return Object.entries(json.value).flatMap(([field, { fieldType }]) =>
        freeJsonColumns(fieldType, `${path}.${field}`)
      )
    case 'union':
      return json.value.flatMap((member) => freeJsonColumns(member, path))
    case 'array':
      return freeJsonColumns(json.value, path)
    case 'record':
      return freeJsonColumns(json.values.fieldType, path)
    default:
      return []
  }
}

describe('the path-results migration', () => {
  it('accounts for every stored column that can hold free JSON', () => {
    // Free JSON is a column the database does not type: `v.any()`, bytes, or text named as JSON.
    // Every Convex validator serialises itself as `json`; the Zod-derived validator types omit it.
    const tables = schema.tables as unknown as Record<
      string,
      { validator: { json: ValidatorJSON } }
    >
    const columns = Object.entries(tables).flatMap(([table, { validator }]) =>
      freeJsonColumns(validator.json, table)
    )

    expect([...new Set(columns)].sort()).toEqual(Object.keys(pathResultColumns).sort())
  })

  it('reports a dry run without writing, then converts homebrew in place and only once', async () => {
    const base = await fixture()
    const { t, first, homebrewId, unfinishedId, edit } = base
    const before = await storeFormerContent(base)
    const former = await t.run(async (ctx) => ({
      homebrew: await readPublishedState(ctx, homebrewId),
      srd: await readPublishedState(ctx, prismaticSpray.id),
      edit: await readDraftState(ctx, homebrewId),
      unfinished: await readDraftState(ctx, unfinishedId)
    }))
    // The code this migration ships with cannot read the former shape: the item shows as invalid.
    await expect(
      first.caller.query(details, { subjectKind: 'SPELL', id: homebrewId })
    ).resolves.toMatchObject({ item: null })

    const dryRun = await t.action(runPathResultsMigration, { dryRun: true })

    expect(dryRun.written).toBe(false)
    expect(dryRun.refusals).toEqual([])
    expect(convertedCounts(dryRun)).toEqual({ authoredDrafts: 2, authoredVersions: 1 })
    expect(
      await t.run(async (ctx) => ({
        homebrew: await readPublishedState(ctx, homebrewId),
        srd: await readPublishedState(ctx, prismaticSpray.id),
        edit: await readDraftState(ctx, homebrewId),
        unfinished: await readDraftState(ctx, unfinishedId)
      }))
    ).toEqual(former)

    const report = await t.action(runPathResultsMigration, { dryRun: false })

    expect(report).toEqual({ ...dryRun, written: true })
    const after = await t.run(async (ctx) => ({
      homebrew: await readPublishedState(ctx, homebrewId),
      srd: await readPublishedState(ctx, prismaticSpray.id),
      edit: await readDraftState(ctx, homebrewId),
      unfinished: await readDraftState(ctx, unfinishedId)
    }))
    // The version row is the same row: its id, `versionId`, `version` and creation time are kept,
    // and its document, compilation and every row bound to its checksum are what publication wrote.
    expect(after.homebrew).toEqual(before.homebrew)
    const classRows = await readSpellClassRows(t, homebrewId)
    expect(classRows.rows).toEqual(classRows.expected)
    expect(classRows).toEqual(before.classRows)
    // Canonical content is the seed's to replace.
    expect(after.srd).toEqual(former.srd)
    // The edit still starts from the published version, so it publishes.
    expect(after.edit).toEqual(before.edit)
    // An unfinished path is kept as the author left it, and the rest of the draft is converted.
    expect(firstPath(after.unfinished.payload)).toEqual(firstPath(former.unfinished.payload))
    expect(firstPath(after.unfinished.payload)).not.toHaveProperty('results')
    expect(after.unfinished).toEqual({
      ...former.unfinished,
      payload: convertPathResults(former.unfinished.payload)
    })
    expect(after.unfinished.payload).not.toEqual(former.unfinished.payload)
    await expect(
      first.caller.query(api.content.drafts.get, { subjectKind: 'SPELL', subjectId: unfinishedId })
    ).resolves.toMatchObject({ subjectId: unfinishedId })
    await expect(
      first.caller.query(details, { subjectKind: 'SPELL', id: homebrewId })
    ).resolves.toMatchObject({ item: { id: homebrewId } })

    const again = await t.action(runPathResultsMigration, { dryRun: false })

    expect(again.written).toBe(true)
    expect(convertedCounts(again)).toEqual({})
    await first.caller.mutation(
      publish,
      authoredPublishDraftInputSchema.parse({
        subjectKind: 'SPELL',
        subjectId: homebrewId,
        expectedDraftUpdatedAt: edit.updatedAt
      })
    )
  })

  it('resumes a run that stopped part-way, and leaves a draft that was behind its published version behind', async () => {
    const base = await fixture()
    const { t, homebrewId } = base
    const before = await storeFormerContent(base, STALE_CHECKSUM)
    const formerDocument = await t.run(
      async (ctx) => (await readPublishedState(ctx, homebrewId)).document
    )

    // The first store is the drafts: a run that wrote them and then stopped.
    let at: PathResultsPosition | null = PATH_RESULTS_START
    while (at)
      at = (
        await t.mutation(pathResultsMigrationPage, {
          store: 0,
          at,
          write: true,
          defenseTypes: []
        })
      ).next
    const stopped = await t.run(async (ctx) => ({
      document: (await readPublishedState(ctx, homebrewId)).document,
      edit: await readDraftState(ctx, homebrewId)
    }))
    expect(stopped.document).toEqual(formerDocument)
    expect(stopped.edit).toEqual({ ...before.edit, basePublishedChecksum: STALE_CHECKSUM })

    const report = await t.action(runPathResultsMigration, { dryRun: false })

    expect(report.written).toBe(true)
    expect(convertedCounts(report)).toEqual({ authoredVersions: 1 })
    const after = await t.run(async (ctx) => ({
      homebrew: await readPublishedState(ctx, homebrewId),
      edit: await readDraftState(ctx, homebrewId)
    }))
    expect(after.homebrew).toEqual(before.homebrew)
    expect(after.edit).toEqual(stopped.edit)
  })
})

const MOVED_BY_A_MERGE = new Set(['pathGroupId', 'pathOrder', 'entryOrder'])

/** A stored projection without the path id and the orders a merge of repeated paths moves. */
function withoutMergeMoves(value: JsonValue): JsonValue {
  if (Array.isArray(value)) return value.map(withoutMergeMoves)
  if (typeof value !== 'object' || value === null) return value
  return Object.fromEntries(
    Object.entries(value)
      .filter(([key]) => !MOVED_BY_A_MERGE.has(key))
      .map(([key, child]) => [key, withoutMergeMoves(child)])
  )
}

describe('repeated paths in stored homebrew (RULES-4b)', () => {
  it('merges a published version and its draft, and converts nothing the second time', async () => {
    const { t, first, homebrewId, edit } = await fixture()
    const read = () =>
      t.run(async (ctx) => ({
        homebrew: await readPublishedState(ctx, homebrewId),
        edit: await readDraftState(ctx, homebrewId)
      }))
    const before = await read()
    await t.run(async (ctx) => {
      // The projection is the one the compiler wrote for the repeated paths.
      const checksum = await storeFormerPublished(
        ctx,
        homebrewId,
        repeatedPathShape,
        (document) =>
          compilePublicationDocument({
            subjectKind: 'SPELL',
            document
          } as unknown as AuthoredPublicationDocument).projectionJson
      )
      await storeFormerDraft(
        ctx,
        homebrewId,
        { basePublishedChecksum: checksum },
        repeatedPathShape
      )
    })
    const repeated = await read()
    expect(repeated.edit.payload).not.toEqual(before.edit.payload)
    // The code this migration ships with refuses repeated paths: the item shows as invalid.
    await expect(
      first.caller.query(details, { subjectKind: 'SPELL', id: homebrewId })
    ).resolves.toMatchObject({ item: null })

    const dryRun = await t.action(runPathResultsMigration, { dryRun: true })

    expect(dryRun.refusals).toEqual([])
    expect(convertedCounts(dryRun)).toEqual({ authoredDrafts: 1, authoredVersions: 1 })
    expect(await read()).toEqual(repeated)

    const report = await t.action(runPathResultsMigration, { dryRun: false })

    expect(report).toEqual({ ...dryRun, written: true })
    const after = await read()
    expect(after.edit).toEqual(before.edit)
    expect({ ...after.homebrew, compilation: undefined }).toEqual({
      ...before.homebrew,
      compilation: undefined
    })
    // A stored compilation is not recompiled: it keeps the path ids and orders of the compile it was
    // made from, which run the same, and is bound to the merged document.
    const projection = (state: typeof after) =>
      jsonValueSchema.parse(JSON.parse(state.homebrew.compilation!.projectionJson))
    expect(after.homebrew.compilation).toMatchObject({
      authoredChecksum: before.homebrew.compilation!.authoredChecksum
    })
    expect(projection(after)).not.toEqual(projection(before))
    expect(withoutMergeMoves(projection(after))).toEqual(withoutMergeMoves(projection(before)))
    await expect(
      first.caller.query(details, { subjectKind: 'SPELL', id: homebrewId })
    ).resolves.toMatchObject({ item: { id: homebrewId } })

    const again = await t.action(runPathResultsMigration, { dryRun: false })

    expect(convertedCounts(again)).toEqual({})
    await first.caller.mutation(
      publish,
      authoredPublishDraftInputSchema.parse({
        subjectKind: 'SPELL',
        subjectId: homebrewId,
        expectedDraftUpdatedAt: edit.updatedAt
      })
    )
  })

  it('lets a draft holding repeated paths save and open, and refuses to activate it', async () => {
    const { first, homebrewId, edit } = await fixture()
    const draft = { subjectKind: 'SPELL' as const, subjectId: homebrewId }
    const payload = repeatedPathShape(jsonValueSchema.parse(edit.payload)) as Record<
      string,
      JsonValue
    >
    expect(payload).not.toEqual(edit.payload)

    const saved = await first.caller.mutation(api.content.drafts.save, {
      ...draft,
      systemId: edit.systemId,
      label: edit.label,
      payload
    })

    await expect(first.caller.query(api.content.drafts.get, draft)).resolves.toMatchObject({
      payload
    })
    // Import parses a Spell with this same schema.
    expect(spellAuthoredDtoSchema.safeParse(payload).error?.issues).toEqual([
      expect.objectContaining({
        path: ['effects', 0, 'paths', 1],
        message:
          'Outcome path 2 repeats outcome path 1: both apply in the same case. Move its results into outcome path 1 and remove it.'
      }),
      expect.objectContaining({ path: ['effects', 0, 'paths', 3] })
    ])
    await expect(
      first.caller.mutation(
        publish,
        authoredPublishDraftInputSchema.parse({ ...draft, expectedDraftUpdatedAt: saved.updatedAt })
      )
    ).rejects.toThrow('Outcome path 2 repeats outcome path 1')
  })
})

describe('casting times stored in rounds (RULES-8)', () => {
  it('states a homebrew spell and its draft once, reports each, and leaves SRD documents to the seed', async () => {
    // The committed schema rejects a root's catalogue facts in rounds, so they are stored with
    // validation off, as the transitional deploy runs the migration.
    const base = await fixture(defineSchema(schema.tables, { schemaValidation: false }))
    const { t, first, homebrewId, unfinishedId, edit } = base
    const read = () =>
      t.run(async (ctx) => ({
        homebrew: await readPublishedState(ctx, homebrewId),
        srd: await readPublishedState(ctx, prismaticSpray.id),
        edit: await readDraftState(ctx, homebrewId),
        unfinished: await readDraftState(ctx, unfinishedId)
      }))
    const before = await read()
    const classRows = await readSpellClassRows(t, homebrewId)
    await t.run(async (ctx) => {
      const formerChecksum = await storeFormerPublished(ctx, homebrewId, formerCastingTimeShape)
      await storeFormerPublished(ctx, prismaticSpray.id, formerCastingTimeShape)
      await storeFormerDraft(
        ctx,
        homebrewId,
        { basePublishedChecksum: formerChecksum },
        formerCastingTimeShape
      )
      await storeFormerDraft(ctx, unfinishedId, {}, formerCastingTimeShape)
      // The facts and the selector rows derived from a root held its casting time in rounds too.
      for (const id of [homebrewId, prismaticSpray.id]) {
        const { root } = await publishedRootAndVersion(ctx, id)
        await ctx.db.patch(root._id, {
          catalogue: formerCastingTimeShape(
            jsonValueSchema.parse(root.catalogue)
          ) as unknown as typeof root.catalogue
        })
      }
    })
    const former = await read()
    expect(former.homebrew.root.catalogue?.spell?.castingTime).toEqual({ unit: 'ROUND', amount: 1 })
    await expect(
      first.caller.query(details, { subjectKind: 'SPELL', id: homebrewId })
    ).resolves.toMatchObject({ item: null })

    const dryRun = await t.action(runPathResultsMigration, { dryRun: true })

    expect(dryRun.written).toBe(false)
    expect(dryRun.refusals).toEqual([])
    expect(convertedCounts(dryRun)).toEqual({
      authoredDrafts: 2,
      authoredRoots: 2,
      authoredVersions: 1
    })
    const restated = { rounds: 1, castingTime: '1 action', reason: 'CASTING_EFFECT' }
    expect(dryRun.castingTimeCount).toBe(3)
    expect(dryRun.castingTimes).toEqual([
      { ...restated, table: 'authoredDrafts', id: expect.any(String), label: 'Hotter Metal' },
      {
        ...restated,
        table: 'authoredDrafts',
        id: expect.any(String),
        label: 'Prismatic Spray Copy'
      },
      { ...restated, table: 'authoredVersions', id: homebrewId, label: 'Heat Metal Copy' }
    ])
    expect(await read()).toEqual(former)

    const report = await t.action(runPathResultsMigration, { dryRun: false })

    expect(report).toEqual({ ...dryRun, written: true })
    const after = await read()
    // The version, its compilation and every row bound to its checksum are what publication wrote.
    expect(after.homebrew).toEqual(before.homebrew)
    expect(await readSpellClassRows(t, homebrewId)).toEqual(classRows)
    expect(after.edit).toEqual(before.edit)
    expect(after.unfinished).toEqual(before.unfinished)
    // The seed replaces an SRD document, and reads the stored facts of the root it replaces.
    expect(after.srd).toEqual({
      ...former.srd,
      root: {
        ...former.srd.root,
        catalogue: { ...former.srd.root.catalogue, spell: before.srd.root.catalogue?.spell }
      }
    })
    await expect(
      first.caller.query(details, { subjectKind: 'SPELL', id: homebrewId })
    ).resolves.toMatchObject({ item: { id: homebrewId } })

    const again = await t.action(runPathResultsMigration, { dryRun: false })

    expect(convertedCounts(again)).toEqual({})
    expect(again.castingTimes).toEqual([])
    await first.caller.mutation(
      publish,
      authoredPublishDraftInputSchema.parse({
        subjectKind: 'SPELL',
        subjectId: homebrewId,
        expectedDraftUpdatedAt: edit.updatedAt
      })
    )
  })
})

describe('an activation a casting effect states (D243)', () => {
  const isRecord = (value: JsonValue | undefined): value is { [key: string]: JsonValue } =>
    typeof value === 'object' && value !== null && !Array.isArray(value)

  it('keeps and reports one that differs from the casting time, in a draft it leaves as it is', async () => {
    const { t, homebrewId } = await fixture()
    let effect = 0
    await t.run((ctx) =>
      storeFormerDraft(
        ctx,
        homebrewId,
        {
          unfinish: (payload) => {
            if (!isRecord(payload) || !Array.isArray(payload.effects)) return payload
            const effects = payload.effects
            const index = effects.findIndex(
              (entry) =>
                isRecord(entry) && isRecord(entry.invocation) && !entry.invocation.activation
            )
            const casting = effects[index]
            const invocation = isRecord(casting) ? casting.invocation : undefined
            if (!isRecord(casting) || !isRecord(invocation)) return payload
            effect = index + 1
            return {
              ...payload,
              effects: effects.map((entry) =>
                entry === casting
                  ? {
                      ...casting,
                      invocation: {
                        ...invocation,
                        activation: { code: 'BONUS_ACTION', amount: 1 }
                      }
                    }
                  : entry
              )
            }
          }
        },
        (payload) => payload
      )
    )
    const stored = await t.run((ctx) => readDraftState(ctx, homebrewId))

    const report = await t.action(runPathResultsMigration, { dryRun: false })

    expect(effect).toBeGreaterThan(0)
    expect(report.refusals).toEqual([])
    expect(report.keptActivationCount).toBe(1)
    expect(report.keptActivations).toEqual([
      {
        table: 'authoredDrafts',
        id: expect.any(String),
        label: 'Hotter Metal',
        effect,
        activation: 'BONUS_ACTION',
        castingTime: '1 action'
      }
    ])
    expect(convertedCounts(report)).toEqual({})
    expect(await t.run((ctx) => readDraftState(ctx, homebrewId))).toEqual(stored)
  })

  it('says why it refuses a root whose current version states no casting time', async () => {
    const { t, homebrewId } = await fixture(
      defineSchema(schema.tables, { schemaValidation: false })
    )
    await t.run(async (ctx) => {
      const { root, version } = await publishedRootAndVersion(ctx, homebrewId)
      const document = await readStoredAuthoredVersionDocument(ctx, version)
      if (!isRecord(document)) throw new Error('Missing document fixture.')
      await replaceAuthoredVersionDocument(
        ctx,
        version,
        canonicalizeRuleDocument(
          Object.fromEntries(Object.entries(document).filter(([key]) => key !== 'castingTime'))
        )
      )
      await ctx.db.patch(root._id, {
        catalogue: formerCastingTimeShape(
          jsonValueSchema.parse(root.catalogue)
        ) as unknown as typeof root.catalogue
      })
    })

    const report = await t.action(runPathResultsMigration, { dryRun: true })

    expect(report.refusals).toContainEqual({
      table: 'authoredRoots',
      id: homebrewId,
      reason: "The spell's current version states no casting time for its catalogue facts."
    })
  })
})

describe('a creature stored with lists of defenses (D245)', () => {
  const damageTypeId = (code: string) =>
    srdSystemRecord.damageTypes.find((damageType) => damageType.code === code)!.id

  it('converts a homebrew creature and its draft, and reports the text neither can keep', async () => {
    const { t, first } = await publicationFixture(
      import.meta.glob('/apps/apis/convex/**/*.*s'),
      import.meta.glob('../betterAuth/**/*.*s'),
      [[importedSubject({ ...plainWolf, subjectKind: 'CREATURE', document: plainWolf })]]
    )
    const { caller } = first
    const copy = await caller.mutation(api.content.drafts.duplicate, {
      subjectKind: 'CREATURE',
      subjectId: plainWolf.id
    })
    const ashHound = {
      ...copy.payload,
      senses: [],
      features: [
        ...plainWolf.features,
        defensesFeature(
          creatureAuthoredDtoSchema.parse(copy.payload).id,
          Math.max(...plainWolf.features.map(({ order }) => order)) + 1,
          {
            damageDefenses: [
              { kind: 'VULNERABILITY', damageTypeIds: [damageTypeId('COLD')] },
              {
                kind: 'RESISTANCE',
                damageTypeIds: [damageTypeId('SLASHING')],
                bypassedBy: ['SILVERED']
              }
            ],
            conditionTypeIds: [conditionTypeId('CHARMED')]
          }
        )
      ]
    }
    const save = () =>
      caller.mutation(api.content.drafts.save, {
        subjectKind: 'CREATURE',
        subjectId: copy.subjectId,
        systemId: copy.systemId,
        label: 'Ash Hound',
        payload: ashHound
      })
    const saved = await save()
    await caller.mutation(
      publish,
      authoredPublishDraftInputSchema.parse({
        subjectKind: 'CREATURE',
        subjectId: copy.subjectId,
        expectedDraftUpdatedAt: saved.updatedAt
      })
    )
    await save()
    const before = await t.run(async (ctx) => ({
      published: await readPublishedState(ctx, copy.subjectId),
      draft: await readDraftState(ctx, copy.subjectId)
    }))
    await t.run(async (ctx) => {
      const basePublishedChecksum = await storeFormerPublished(
        ctx,
        copy.subjectId,
        formerDefenseShape
      )
      await storeFormerDraft(
        ctx,
        copy.subjectId,
        {
          basePublishedChecksum,
          unfinish: (payload) => ({
            ...(payload as Record<string, JsonValue>),
            damageVulnerabilities: ['cold'],
            damageImmunities: ['poison while in shadow'],
            conditionImmunities: ['Charmed']
          })
        },
        formerDefenseShape
      )
    })

    const dryRun = await t.action(runPathResultsMigration, { dryRun: true })

    expect(dryRun.refusals).toEqual([])
    expect(convertedCounts(dryRun)).toEqual({ authoredDrafts: 1, authoredVersions: 1 })
    expect(dryRun.unmappedDefenseCount).toBe(1)
    expect(dryRun.unmappedDefenses).toEqual([
      {
        table: 'authoredDrafts',
        id: expect.any(String),
        label: 'Ash Hound',
        kind: 'IMMUNITY',
        text: 'poison while in shadow'
      }
    ])

    const report = await t.action(runPathResultsMigration, { dryRun: false })

    expect(report).toEqual({ ...dryRun, written: true })
    expect(
      await t.run(async (ctx) => ({
        published: await readPublishedState(ctx, copy.subjectId),
        draft: await readDraftState(ctx, copy.subjectId)
      }))
    ).toEqual(before)
    expect(convertedCounts(await t.action(runPathResultsMigration, { dryRun: false }))).toEqual({})
  })
})

describe('a field that named an internal rule record (RULES-9.T8, D245)', () => {
  const BREATHING = '00000000-0000-4000-8000-0000000000d6'

  /** A hold as it was stored: its modules also stop its target from breathing. */
  function formerHoldShape(value: JsonValue): JsonValue {
    if (Array.isArray(value)) return value.map(formerHoldShape)
    if (typeof value !== 'object' || value === null) return value
    const record = Object.fromEntries(
      Object.entries(value).map(([key, child]) => [key, formerHoldShape(child)])
    )
    if (!Array.isArray(record.modules)) return record
    const stop = {
      id: '00000000-0000-4000-8000-00000000e801',
      order: 99,
      kind: 'TARGET_CAPABILITY_SUPPRESSION',
      capabilityDefinitionIds: [BREATHING]
    }
    return { ...record, modules: [...record.modules, stop] }
  }

  it('takes Breathing off a homebrew hold and its draft, and lists each removed entry', async () => {
    const { t, first } = await publicationFixture(
      import.meta.glob('/apps/apis/convex/**/*.*s'),
      import.meta.glob('../betterAuth/**/*.*s'),
      [[importedSubject({ ...plainWolf, subjectKind: 'CREATURE', document: plainWolf })]]
    )
    const { caller } = first
    const copy = await caller.mutation(api.content.drafts.duplicate, {
      subjectKind: 'CREATURE',
      subjectId: plainWolf.id
    })
    const save = () =>
      caller.mutation(api.content.drafts.save, {
        subjectKind: 'CREATURE',
        subjectId: copy.subjectId,
        systemId: copy.systemId,
        label: 'Smothering Wolf',
        payload: {
          ...copy.payload,
          senses: [],
          features: [
            ...plainWolf.features,
            creatureFeature(srdByLabel(SRD.creatures, 'Rug of Smothering'), 'Smother')
          ]
        }
      })
    const saved = await save()
    await caller.mutation(
      publish,
      authoredPublishDraftInputSchema.parse({
        subjectKind: 'CREATURE',
        subjectId: copy.subjectId,
        expectedDraftUpdatedAt: saved.updatedAt
      })
    )
    await save()
    const read = () =>
      t.run(async (ctx) => ({
        published: await readPublishedState(ctx, copy.subjectId),
        draft: await readDraftState(ctx, copy.subjectId)
      }))
    const before = await read()
    await t.run(async (ctx) => {
      const basePublishedChecksum = await storeFormerPublished(ctx, copy.subjectId, formerHoldShape)
      await storeFormerDraft(ctx, copy.subjectId, { basePublishedChecksum }, formerHoldShape)
    })

    const dryRun = await t.action(runPathResultsMigration, { dryRun: true })

    expect(dryRun.refusals).toEqual([])
    expect(convertedCounts(dryRun)).toEqual({ authoredDrafts: 1, authoredVersions: 1 })
    expect(dryRun.removedRuleRecordCount).toBe(2)
    expect(dryRun.removedRuleRecords).toEqual(
      ['authoredDrafts', 'authoredVersions'].map((table) => ({
        table,
        id: expect.any(String),
        label: 'Smother',
        kind: 'HELD_CAPABILITY',
        text: 'Breathing'
      }))
    )

    expect(await t.action(runPathResultsMigration, { dryRun: false })).toEqual({
      ...dryRun,
      written: true
    })
    expect(await read()).toEqual(before)
    const again = await t.action(runPathResultsMigration, { dryRun: false })
    expect(convertedCounts(again)).toEqual({})
    expect(again.removedRuleRecords).toEqual([])
  })
})

describe('a System vocabulary snapshot stored before ratings held several XP amounts (RULES-10.T5)', () => {
  /** The snapshot as it was stored: each rating held one `xp` number. `ratingId` renames the first. */
  async function storeFormerSnapshot(ctx: MutationCtx, ratingId?: string) {
    const row = (await ctx.db.query('systemVocabularySnapshots').first())!
    const { _id, _creationTime, checksum: _checksum, ...snapshot } = row
    const document = {
      ...snapshot.document,
      challengeRatings: snapshot.document.challengeRatings.map(
        ({ xpChoices, id, ...rating }, index) => ({
          ...rating,
          id: index === 0 && ratingId ? ratingId : id,
          xp: xpChoices[0]
        })
      )
    }
    const checksum = checksumCanonicalJson({ ...snapshot, document })
    // The committed schema already refuses this row, so the stored value is not of its type.
    await ctx.db.patch(_id, { document: document as unknown as typeof row.document, checksum })
  }
  const snapshots = (ctx: QueryCtx) => ctx.db.query('systemVocabularySnapshots').collect()

  it('takes the amounts of each rating from the System, once, with the checksum', async () => {
    const { t } = await fixture(defineSchema(schema.tables, { schemaValidation: false }))
    const before = await t.run(snapshots)
    await t.run((ctx) => storeFormerSnapshot(ctx))
    const former = await t.run(snapshots)
    expect(former[0]!.document.challengeRatings[0]).not.toHaveProperty('xpChoices')

    const dryRun = await t.action(runPathResultsMigration, { dryRun: true })
    expect(convertedCounts(dryRun)).toEqual({ systemVocabularySnapshots: 1 })
    expect(await t.run(snapshots)).toEqual(former)

    expect((await t.action(runPathResultsMigration, { dryRun: false })).written).toBe(true)
    expect(await t.run(snapshots)).toEqual(before)
    expect(convertedCounts(await t.action(runPathResultsMigration, { dryRun: false }))).toEqual({})
  })

  it('names a rating whose XP is not known, and writes nothing', async () => {
    const { t } = await fixture(defineSchema(schema.tables, { schemaValidation: false }))
    await t.run((ctx) => storeFormerSnapshot(ctx, 'CR_UNKNOWN'))
    const former = await t.run(snapshots)

    const report = await t.action(runPathResultsMigration, { dryRun: false })

    expect(report.written).toBe(false)
    expect(report.refusals).toEqual([
      {
        table: 'systemVocabularySnapshots',
        id: former[0]!._id,
        reason: 'The XP of challenge rating "0" (CR_UNKNOWN) is not known.'
      }
    ])
    expect(await t.run(snapshots)).toEqual(former)
  })
})

describe('a creature stored with typed XP (RULES-10)', () => {
  it('leaves it to the challenge rating, and lists an amount that differed', async () => {
    const { t, first } = await publicationFixture(
      import.meta.glob('/apps/apis/convex/**/*.*s'),
      import.meta.glob('../betterAuth/**/*.*s'),
      [[importedSubject({ ...plainWolf, subjectKind: 'CREATURE', document: plainWolf })]]
    )
    const { caller } = first
    const copy = await caller.mutation(api.content.drafts.duplicate, {
      subjectKind: 'CREATURE',
      subjectId: plainWolf.id
    })
    const save = () =>
      caller.mutation(api.content.drafts.save, {
        subjectKind: 'CREATURE',
        subjectId: copy.subjectId,
        systemId: copy.systemId,
        label: 'Ash Hound',
        payload: { ...copy.payload, senses: [] }
      })
    const saved = await save()
    await caller.mutation(
      publish,
      authoredPublishDraftInputSchema.parse({
        subjectKind: 'CREATURE',
        subjectId: copy.subjectId,
        expectedDraftUpdatedAt: saved.updatedAt
      })
    )
    await save()
    const read = () =>
      t.run(async (ctx) => ({
        published: await readPublishedState(ctx, copy.subjectId),
        draft: await readDraftState(ctx, copy.subjectId)
      }))
    const before = await read()
    const withTypedXp = (value: JsonValue): JsonValue => {
      if (Array.isArray(value)) return value.map(withTypedXp)
      if (typeof value !== 'object' || value === null) return value
      const record = Object.fromEntries(
        Object.entries(value).map(([key, child]) => [key, withTypedXp(child)])
      )
      return record.abilityScores ? { ...record, xp: 50 } : record
    }
    await t.run(async (ctx) => {
      const basePublishedChecksum = await storeFormerPublished(ctx, copy.subjectId, withTypedXp)
      await storeFormerDraft(ctx, copy.subjectId, { basePublishedChecksum }, withTypedXp)
    })

    const dryRun = await t.action(runPathResultsMigration, { dryRun: true })

    expect(dryRun.refusals).toEqual([])
    expect(convertedCounts(dryRun)).toEqual({ authoredDrafts: 1, authoredVersions: 1 })
    // The rating gives 50, so nothing is lost.
    expect(dryRun.removedValues).toEqual([])

    expect(await t.action(runPathResultsMigration, { dryRun: false })).toEqual({
      ...dryRun,
      written: true
    })
    expect(await read()).toEqual(before)
    const again = await t.action(runPathResultsMigration, { dryRun: false })
    expect(convertedCounts(again)).toEqual({})
    expect(again.removedValues).toEqual([])
  })
})

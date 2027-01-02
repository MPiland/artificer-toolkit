import type { TableNamesInDataModel } from 'convex/server'
import { v, type Infer } from 'convex/values'
import type { DataModel, Doc } from '../_generated/dataModel'
import type { QueryCtx } from '../_generated/server'
import { internalMutation } from '../lib/mutations'
import { internalQuery } from '../lib/queries'
import schema from '../schema'

/**
 * The database half of `content/retiredDefinitions:run`: what names a canonical definition, and its
 * removal. References are found as text in every table of the schema, not in a list of the columns
 * known to hold one, so a column added later cannot hide one.
 */

type Table = TableNamesInDataModel<DataModel>
const tables = Object.keys(schema.tables) as Table[]

const seededRecord = v.object({
  kind: v.union(v.literal('SUBJECT'), v.literal('DEFINITION')),
  id: v.string()
})
/** A stored row that names a definition; `seeded` is the canonical record it belongs to, if any. */
export const definitionReference = v.object({
  definitionId: v.string(),
  table: v.string(),
  id: v.string(),
  label: v.union(v.string(), v.null()),
  seeded: v.union(seededRecord, v.null())
})
export const position = v.object({ table: v.number(), cursor: v.union(v.string(), v.null()) })
const referencePage = v.object({
  references: v.array(definitionReference),
  next: v.union(position, v.null())
})

const textOf = (value: unknown) =>
  JSON.stringify(value, (_key, child: unknown) =>
    child instanceof ArrayBuffer ? new TextDecoder().decode(child) : child
  )

/** The payload of a row that stores one part of a document, and of the part after it, if any. */
async function partWithNext(
  ctx: QueryCtx,
  table: Table,
  row: Doc<Table>
): Promise<[string | ArrayBuffer, string | ArrayBuffer | undefined] | undefined> {
  switch (table) {
    case 'authoredDraftPayloadChunks': {
      const part = row as Doc<'authoredDraftPayloadChunks'>
      const next = await ctx.db
        .query(table)
        .withIndex('by_subjectId_payloadId_chunkIndex', (q) =>
          q
            .eq('subjectId', part.subjectId)
            .eq('payloadId', part.payloadId)
            .eq('chunkIndex', part.chunkIndex + 1)
        )
        .unique()
      return [part.bytes, next?.bytes]
    }
    case 'authoredVersionPayloadChunks': {
      const part = row as Doc<'authoredVersionPayloadChunks'>
      const next = await ctx.db
        .query(table)
        .withIndex('by_versionId_chunkIndex', (q) =>
          q.eq('versionId', part.versionId).eq('chunkIndex', part.chunkIndex + 1)
        )
        .unique()
      return [part.bytes, next?.bytes]
    }
    case 'characterDraftPayloadChunks': {
      const part = row as Doc<'characterDraftPayloadChunks'>
      const next = await ctx.db
        .query(table)
        .withIndex('by_characterId_payloadId_chunkIndex', (q) =>
          q
            .eq('characterId', part.characterId)
            .eq('payloadId', part.payloadId)
            .eq('chunkIndex', part.chunkIndex + 1)
        )
        .unique()
      return [part.bytes, next?.bytes]
    }
    case 'encounterPendingSnapshotParts': {
      const part = row as Doc<'encounterPendingSnapshotParts'>
      const next = await ctx.db
        .query(table)
        .withIndex('by_occurrenceId_sequence', (q) =>
          q.eq('occurrenceId', part.occurrenceId).eq('sequence', part.sequence + 1)
        )
        .unique()
      return [part.partJson, next?.partJson]
    }
    case 'receiptLedgerParts': {
      const part = row as Doc<'receiptLedgerParts'>
      const next = await ctx.db
        .query(table)
        .withIndex('by_ledgerId_index', (q) =>
          q.eq('ledgerId', part.ledgerId).eq('index', part.index + 1)
        )
        .unique()
      return [part.bytes, next?.bytes]
    }
    default:
      return undefined
  }
}

/** The text around the end of a part: an id can be cut in two between a part and the next. */
async function seamAfter(ctx: QueryCtx, table: Table, row: Doc<Table>, length: number) {
  const [part, next] = (await partWithNext(ctx, table, row)) ?? []
  if (part === undefined || next === undefined) return ''
  const text = (value: string | ArrayBuffer) =>
    typeof value === 'string' ? value : new TextDecoder().decode(value)
  return text(part).slice(-length) + text(next).slice(0, length)
}

/**
 * The canonical record `row` is stored for, which the seed writes again whole when its corpus
 * record changed, or null for a row the seed leaves alone: everything users made, and a version of
 * canonical content that is not the current one.
 */
async function seededRecordOf(
  ctx: QueryCtx,
  table: Table,
  row: Doc<Table>
): Promise<Infer<typeof seededRecord> | null> {
  if (table === 'reusableDefinitions') {
    const { id, ownerUserId } = row as Doc<'reusableDefinitions'>
    return ownerUserId === undefined ? { kind: 'DEFINITION', id } : null
  }
  const stored =
    table === 'authoredRoots' || table === 'authoredVersions'
      ? (row as Doc<'authoredRoots' | 'authoredVersions'>).id
      : table === 'authoredVersionPayloadChunks' ||
          table === 'authoredVersionCompilations' ||
          table === 'authoredSourceFacts'
        ? (row as Doc<'authoredVersionCompilations' | 'authoredSourceFacts'>).subjectId
        : undefined
  if (stored === undefined) return null
  const root = await ctx.db
    .query('authoredRoots')
    .withIndex('by_publicId', (q) => q.eq('id', stored))
    .unique()
  if (!root || root.ownerUserId !== undefined || root.importJobId !== undefined) return null
  if ('versionId' in row && row.versionId !== root.currentVersionPublicId) return null
  return { kind: 'SUBJECT', id: root.id }
}

/** One page of one table: each row that names one of `definitionIds`, other than that definition. */
export const references = internalQuery({
  args: () => ({ at: position, definitionIds: v.array(v.string()) }),
  returns: () => referencePage,
  handler: async (ctx, { at, definitionIds }): Promise<Infer<typeof referencePage>> => {
    const table = tables[at.table]
    if (!table) throw new Error('Unknown table.')
    const rows = await ctx.db
      .query(table)
      .paginate({ cursor: at.cursor, numItems: 50, maximumBytesRead: 1024 * 1024 })
    if (table === 'campaignLiveAuthorities' && rows.page.length)
      throw new Error(
        'A live table is open, and its room can hold references this cannot read. Close every table and wait for its final checkpoint.'
      )
    const seamLength = Math.max(0, ...definitionIds.map((id) => id.length - 1))
    const found: Infer<typeof definitionReference>[] = []
    for (const row of rows.page) {
      const text = textOf(row) + (await seamAfter(ctx, table, row, seamLength))
      const id = 'id' in row && typeof row.id === 'string' ? row.id : row._id
      const named = definitionIds.filter(
        (definitionId) =>
          text.includes(definitionId) && !(table === 'reusableDefinitions' && id === definitionId)
      )
      if (!named.length) continue
      const label = 'label' in row && typeof row.label === 'string' ? row.label : null
      const seeded = await seededRecordOf(ctx, table, row)
      for (const definitionId of named) found.push({ definitionId, table, id, label, seeded })
    }
    const following = at.table + 1
    return {
      references: found,
      next: !rows.isDone
        ? { table: at.table, cursor: rows.continueCursor }
        : following < tables.length
          ? { table: following, cursor: null }
          : null
    }
  }
})

/** The label of each definition, for the person who confirms its removal. */
export const labels = internalQuery({
  args: () => ({ definitionIds: v.array(v.string()) }),
  returns: () => v.array(v.object({ id: v.string(), label: v.string(), family: v.string() })),
  handler: async (ctx, { definitionIds }) =>
    await Promise.all(
      definitionIds.map(async (id) => {
        const { label, definitionFamilyKey } = await requireCanonical(ctx, id)
        return { id, label, family: definitionFamilyKey }
      })
    )
})

/** Removes canonical definitions together, or none of them when one is not canonical. */
export const remove = internalMutation({
  args: () => ({ definitionIds: v.array(v.string()) }),
  returns: () => v.null(),
  handler: async (ctx, { definitionIds }) => {
    for (const id of definitionIds) await ctx.db.delete((await requireCanonical(ctx, id))._id)
    return null
  }
})

async function requireCanonical(ctx: QueryCtx, id: string) {
  const definition = await ctx.db
    .query('reusableDefinitions')
    .withIndex('by_publicId', (q) => q.eq('id', id))
    .unique()
  if (!definition || definition.ownerUserId !== undefined)
    throw new Error(`Definition ${id} is not a stored canonical definition.`)
  return definition
}

import { Migrations } from '@convex-dev/migrations'
import { characterIntentDtoSchema } from '@artificer-toolkit/schema/subjects/characterIntent'
import { checksumRuleDocument, canonicalizeRuleDocument } from '@artificer-toolkit/shared/rules'
import { CharacterStartingEquipmentChoice } from '@artificer-toolkit/shared/subjects/authored'
import {
  decodeUtf8PayloadChunks,
  encodeUtf8PayloadChunks
} from '@artificer-toolkit/shared/jsonPayloadChunks'
import { components, internal } from '../_generated/api'
import schema from '../schema'
import { eagerInternalMutation } from '../lib/mutations'

/**
 * m913 narrowing: a stored starting-equipment decision loses `tookGold: boolean` for
 * `choice: UNDECIDED | EQUIPMENT | GOLD`. `true` becomes GOLD and `false` becomes EQUIPMENT: the old
 * `false` meant the class package and counted as a finished step. Idempotent: a decision that has
 * `choice` is left alone. Run it in a deploy with `schemaValidation: false`, because the committed
 * schema already rejects the old rows (release runbook, staging promotion).
 *
 * Intent is stored in two places: the build record's typed `intent`, and the Builder draft payload
 * JSON (inline, or chunked into `characterDraftPayloadChunks`, which only the payload head can read).
 */
const migrations = new Migrations(components.migrations, {
  schema,
  internalMutation: eagerInternalMutation
})

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function narrowDecision(decision: unknown) {
  if (!isRecord(decision) || 'choice' in decision || typeof decision.tookGold !== 'boolean')
    return decision
  const { tookGold, ...current } = decision
  return {
    ...current,
    choice: tookGold
      ? CharacterStartingEquipmentChoice.GOLD
      : CharacterStartingEquipmentChoice.EQUIPMENT
  }
}

/** The intent with every old decision narrowed, or the same value when none needs it. */
function narrowIntent(intent: unknown) {
  if (!isRecord(intent) || !isRecord(intent.startingEquipment)) return intent
  const decisions = Object.entries(intent.startingEquipment)
  const narrowed = decisions.map(([key, decision]) => [key, narrowDecision(decision)] as const)
  if (narrowed.every(([, decision], index) => decision === decisions[index]?.[1])) return intent
  return { ...intent, startingEquipment: Object.fromEntries(narrowed) }
}

export const runBuildStates = migrations.define({
  table: 'characterBuildStates',
  migrateOne: async (ctx, row) => {
    const narrowed = narrowIntent(row.intent)
    if (narrowed === row.intent) return
    const { _id, _creationTime, checksum: _checksum, ...fields } = row
    const next = { ...fields, intent: characterIntentDtoSchema.parse(narrowed) }
    await ctx.db.patch(_id, { intent: next.intent, checksum: checksumRuleDocument(next) })
  }
})

export const runDraftPayloads = migrations.define({
  table: 'characterDraftPayloads',
  // A payload approaches the document size limit.
  batchSize: 1,
  migrateOne: async (ctx, row) => {
    const chunks =
      row.chunkCount === undefined
        ? []
        : await ctx.db
            .query('characterDraftPayloadChunks')
            .withIndex('by_characterId_payloadId_chunkIndex', (q) =>
              q.eq('characterId', row.characterId).eq('payloadId', row.id)
            )
            .collect()
    const payloadJson =
      row.payloadJson ??
      decodeUtf8PayloadChunks(
        chunks.map((chunk) => chunk.bytes),
        row.totalByteLength ?? 0
      )
    const stored: unknown = JSON.parse(payloadJson)
    if (!isRecord(stored) || !isRecord(stored.character)) return
    const intent = narrowIntent(stored.character.intent)
    if (intent === stored.character.intent) return
    characterIntentDtoSchema.parse(intent)
    const next = { ...stored, character: { ...stored.character, intent } }
    const nextJson = canonicalizeRuleDocument(next)
    const checksum = checksumRuleDocument(next)
    if (row.payloadJson !== undefined) {
      await ctx.db.patch(row._id, { payloadJson: nextJson, checksum })
    } else {
      const nextChunks = encodeUtf8PayloadChunks(nextJson)
      for (const chunk of chunks) await ctx.db.delete(chunk._id)
      for (const [chunkIndex, bytes] of nextChunks.entries())
        await ctx.db.insert('characterDraftPayloadChunks', {
          characterId: row.characterId,
          payloadId: row.id,
          chunkIndex,
          bytes
        })
      await ctx.db.patch(row._id, {
        chunkCount: nextChunks.length,
        totalByteLength: nextChunks.reduce((total, chunk) => total + chunk.byteLength, 0),
        checksum
      })
    }
    // The draft head repeats the payload checksum and rejects a payload that disagrees.
    const heads = await ctx.db
      .query('characterDrafts')
      .withIndex('by_characterId', (q) => q.eq('characterId', row.characterId))
      .collect()
    for (const head of heads)
      if (head.payloadDocumentId === row._id) await ctx.db.patch(head._id, { checksum })
  }
})

export const run = migrations.runner([
  internal.characters.startingEquipmentChoiceMigration.runBuildStates,
  internal.characters.startingEquipmentChoiceMigration.runDraftPayloads
])

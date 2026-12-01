import migrations from '@convex-dev/migrations/test'
import { defineSchema, makeFunctionReference } from 'convex/server'
import { expect, it, vi } from 'vitest'
import { characterAuthoredDtoSchema } from '@artificer-toolkit/schema/subjects/character'
import { characterDocumentSchema } from '@artificer-toolkit/schema/projections/characterStoredState'
import type { CharacterIntentDto } from '@artificer-toolkit/schema/subjects/characterIntent'
import { canonicalizeRuleDocument, checksumRuleDocument } from '@artificer-toolkit/shared/rules'
import {
  CharacterStartingEquipmentChoice,
  CharacterStartingEquipmentSource
} from '@artificer-toolkit/shared/subjects/authored'
import {
  decodeUtf8PayloadChunks,
  encodeUtf8PayloadChunks
} from '@artificer-toolkit/shared/jsonPayloadChunks'
import { insertActiveCharacterRecord } from '../../tests/fixtures/characterRows'
import { fixture, input } from '../../tests/fixtures/characters'
import { api } from '../_generated/api'
import schema from '../schema'
import { readCharacterRecord, readCharacterRow } from './stateDocuments'

const runMigration = makeFunctionReference<'mutation', Record<string, never>, unknown>(
  'characters/startingEquipmentChoiceMigration:run'
)

const equipmentIntent = {
  class: {
    source: CharacterStartingEquipmentSource.CLASS,
    choice: CharacterStartingEquipmentChoice.GOLD,
    gold: { goldOption: '5d4', totalGold: 100 }
  },
  background: {
    source: CharacterStartingEquipmentSource.BACKGROUND,
    choice: CharacterStartingEquipmentChoice.EQUIPMENT,
    groups: [{ groupId: 'group', optionId: 'option' }]
  }
}

/** The pre-m913 stored form: a decision holds `tookGold` instead of `choice`. */
function legacyIntent(intent: CharacterIntentDto) {
  return {
    ...intent,
    startingEquipment: Object.fromEntries(
      Object.entries(intent.startingEquipment ?? {}).map(([key, { choice, ...decision }]) => [
        key,
        { ...decision, tookGold: choice === CharacterStartingEquipmentChoice.GOLD }
      ])
    )
  }
}

it('narrows stored tookGold decisions in build records and in inline and chunked draft payloads', async ({
  onTestFinished
}) => {
  // The committed schema rejects the old rows, so seed them with validation off, as the transitional
  // deploy runs the migration.
  const { t, owner } = await fixture(defineSchema(schema.tables, { schemaValidation: false }))
  onTestFinished(() => {
    vi.useRealTimers()
  })
  migrations.register(t)

  const draftWith = async (startingEquipment: CharacterIntentDto['startingEquipment']) => {
    const created = await owner.caller.mutation(api.characters.drafts.create, input())
    return owner.caller.mutation(api.characters.drafts.save, {
      characterId: created.characterId,
      expectedDraftId: created.id,
      mode: 'create',
      character: characterAuthoredDtoSchema.parse({
        ...created.payload.character,
        intent: { ...created.payload.character.intent, startingEquipment }
      })
    })
  }
  const inline = await draftWith(equipmentIntent)
  const chunked = await draftWith(equipmentIntent)
  const current = await draftWith({ class: equipmentIntent.class })
  const activeLegacy = characterDocumentSchema.parse({
    ...inline.payload.character,
    id: crypto.randomUUID(),
    status: 'ACTIVE'
  })
  const activeCurrent = characterDocumentSchema.parse({
    ...activeLegacy,
    id: crypto.randomUUID(),
    intent: { ...activeLegacy.intent, startingEquipment: { class: equipmentIntent.class } }
  })
  const createdAt = new Date().toISOString()
  await t.run(async (ctx) => {
    await insertActiveCharacterRecord(ctx, { ...activeLegacy, status: 'ACTIVE' }, { createdAt })
    await insertActiveCharacterRecord(ctx, { ...activeCurrent, status: 'ACTIVE' }, { createdAt })
  })

  const legacyPayload = async (characterId: string) => {
    const head = await t.run((ctx) =>
      ctx.db
        .query('characterDraftPayloads')
        .withIndex('by_characterId_id', (q) => q.eq('characterId', characterId))
        .unique()
    )
    const payload: { character: { intent: CharacterIntentDto } } = JSON.parse(head!.payloadJson!)
    const legacy = {
      ...payload,
      character: { ...payload.character, intent: legacyIntent(payload.character.intent) }
    }
    return {
      head: head!,
      json: canonicalizeRuleDocument(legacy),
      checksum: checksumRuleDocument(legacy)
    }
  }
  await t.run(async (ctx) => {
    for (const build of await ctx.db.query('characterBuildStates').collect()) {
      if (build.characterId !== activeLegacy.id) continue
      const { _id, _creationTime, checksum: _checksum, ...fields } = build
      const intent = legacyIntent(build.intent)
      await ctx.db.patch(
        _id,
        JSON.parse(
          JSON.stringify({ intent, checksum: checksumRuleDocument({ ...fields, intent }) })
        )
      )
    }
  })
  for (const draft of [inline, chunked]) {
    const { head, json, checksum } = await legacyPayload(draft.characterId)
    await t.run(async (ctx) => {
      const patch = { checksum }
      if (draft === inline) await ctx.db.patch(head._id, { ...patch, payloadJson: json })
      else {
        const chunks = encodeUtf8PayloadChunks(json, 256)
        expect(chunks.length).toBeGreaterThan(1)
        for (const [chunkIndex, bytes] of chunks.entries())
          await ctx.db.insert('characterDraftPayloadChunks', {
            characterId: head.characterId,
            payloadId: head.id,
            chunkIndex,
            bytes
          })
        await ctx.db.patch(head._id, {
          ...patch,
          payloadJson: undefined,
          chunkCount: chunks.length,
          totalByteLength: chunks.reduce((total, chunk) => total + chunk.byteLength, 0)
        })
      }
      const record = await ctx.db
        .query('characterDrafts')
        .withIndex('by_characterId', (q) => q.eq('characterId', head.characterId))
        .unique()
      await ctx.db.patch(record!._id, patch)
    })
  }

  const readDraft = (characterId: string) =>
    owner.caller.query(api.characters.drafts.get, { id: characterId })
  const readIntent = (characterId: string) =>
    t.run(async (ctx) => readCharacterRecord((await readCharacterRow(ctx, characterId))!).intent)
  // The product readers refuse the old rows, so the migration is what makes them readable.
  await expect(readDraft(inline.characterId)).rejects.toThrow()
  await expect(readDraft(chunked.characterId)).rejects.toThrow()
  await expect(readIntent(activeLegacy.id)).rejects.toThrow()

  const snapshot = () =>
    t.run(async (ctx) => ({
      builds: await ctx.db.query('characterBuildStates').collect(),
      payloads: await ctx.db.query('characterDraftPayloads').collect(),
      chunks: await ctx.db.query('characterDraftPayloadChunks').collect(),
      drafts: await ctx.db.query('characterDrafts').collect()
    }))
  const before = await snapshot()
  vi.useFakeTimers()
  await t.mutation(runMigration, {})
  await t.finishAllScheduledFunctions(vi.runAllTimers)
  const migrated = await snapshot()
  // A second pass proves the migration is idempotent on migrated rows.
  await t.mutation(runMigration, {})
  await t.finishAllScheduledFunctions(vi.runAllTimers)
  vi.useRealTimers()
  expect(await snapshot()).toEqual(migrated)

  // `false` meant the class package and now reads as EQUIPMENT; `true` reads as GOLD.
  const expectedIntent = { ...equipmentIntent }
  expect((await readIntent(activeLegacy.id)).startingEquipment).toEqual(expectedIntent)
  for (const draft of [inline, chunked])
    expect(
      (await readDraft(draft.characterId))?.payload.character.intent.startingEquipment
    ).toEqual(expectedIntent)
  // The chunked payload stays chunked and is rewritten as one consistent set.
  const chunkedHead = migrated.payloads.find((row) => row.characterId === chunked.characterId)!
  expect(chunkedHead.payloadJson).toBeUndefined()
  const chunkRows = migrated.chunks.filter((row) => row.payloadId === chunkedHead.id)
  expect(chunkRows).toHaveLength(chunkedHead.chunkCount!)
  expect(
    decodeUtf8PayloadChunks(
      chunkRows.map((row) => row.bytes),
      chunkedHead.totalByteLength!
    )
  ).not.toContain('tookGold')
  expect(JSON.stringify([migrated.builds, migrated.payloads])).not.toContain('tookGold')

  // Rows already in the current shape are untouched.
  const unchanged = (rows: typeof before.builds, characterId: string) =>
    rows.find((row) => row.characterId === characterId)
  expect(unchanged(migrated.builds, activeCurrent.id)).toEqual(
    unchanged(before.builds, activeCurrent.id)
  )
  expect(migrated.payloads.find((row) => row.characterId === current.characterId)).toEqual(
    before.payloads.find((row) => row.characterId === current.characterId)
  )
  expect(migrated.drafts.find((row) => row.characterId === current.characterId)).toEqual(
    before.drafts.find((row) => row.characterId === current.characterId)
  )
})

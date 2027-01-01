// @vitest-environment node
import { defensesFeature } from '@artificer-toolkit/source-data/srd/defenseGrants.js'
import { expect, it } from 'vitest'
import { readCharacterEffect } from '@artificer-toolkit/encounter-persistence/effectReads'
import { createActiveRuleEffectStore } from '@artificer-toolkit/encounter-persistence/effectStore'
import {
  aidAtSecondLevel,
  plannedModifierGrant
} from '@artificer-toolkit/rules-runtime/testing/modifierGrantFixture'
import type { JsonValue } from '@artificer-toolkit/schema/projections/identity'
import { checksumCanonicalJson } from '@artificer-toolkit/shared/canonicalJson'
import { canonicalizeRuleDocument } from '@artificer-toolkit/shared/rules/checksum'
import { SRD_CONTENT_SOURCE } from '@artificer-toolkit/source-data/srd/catalogue.js'
import { srdSystemRecord } from '@artificer-toolkit/source-data/srd/vocabulary.js'
import { setupConcentration } from '../../tests/fixtures/concentration'
import { setupCharacterRun } from '../../tests/fixtures/encounterCharacter'
import { insertImportJob } from '../../tests/fixtures/importJobs'
import { insertActiveLiveAuthority } from '../../tests/fixtures/localRoomWorker'
import {
  convertedCounts,
  formerDefenseShape,
  formerPathShape,
  publishedRootAndVersion,
  runPathResultsMigration
} from '../../tests/fixtures/pathResultsMigration'
import { importedSubject, importSeededSubjects } from '../../tests/fixtures/publication'
import { plainWolf } from '../../tests/fixtures/srdCreatures'
import { api } from '../_generated/api'
import type { MutationCtx, QueryCtx } from '../_generated/server'
import { readBlueprint } from '../encounters/blueprints'
import { createConvexEncounterStore } from '../lib/convexEncounterStore'
import { canonicalVersionId, replaceAuthoredVersionDocument } from './documents'
import { convertPathResults } from './pathResultsConversion'

type Snapshot = { [key: string]: JsonValue }

const OUTDATED_PIN = {
  sourceVersionId: '00000000-0000-4000-8000-00000000d0d0',
  sourceChecksum: 'a'.repeat(64)
}

const damageTypeId = (code: string) =>
  srdSystemRecord.damageTypes.find((type) => type.code === code)!.id
/** The SRD Wolf with defenses, so its snapshots hold some as its features' modifiers. */
const wardedWolf = {
  ...plainWolf,
  features: [
    ...plainWolf.features,
    defensesFeature(plainWolf.id, Math.max(...plainWolf.features.map(({ order }) => order)) + 1, {
      damageDefenses: [
        { kind: 'RESISTANCE', damageTypeIds: [damageTypeId('SLASHING')], bypassedBy: ['MAGICAL'] },
        { kind: 'IMMUNITY', damageTypeIds: [damageTypeId('FIRE')] }
      ],
      conditionTypeIds: [srdSystemRecord.conditionTypes[0]!.id]
    })
  ]
}
const wolfSubject = importedSubject({
  ...plainWolf,
  subjectKind: 'CREATURE',
  document: wardedWolf
})
const formerShape = (value: JsonValue) => formerDefenseShape(formerPathShape(value), 'ONE_LIST')

async function readBlueprintRow(ctx: QueryCtx, id: string) {
  const row = (await ctx.db.query('encounterBlueprints').collect()).find(
    (candidate) => candidate.id === id
  )
  if (!row) throw new Error('Missing Blueprint fixture.')
  return row
}

async function readEffectRow(ctx: QueryCtx, characterId: string) {
  const row = await ctx.db
    .query('characterActiveRuleEffects')
    .withIndex('by_characterId_id', (query) => query.eq('characterId', characterId))
    .unique()
  if (!row) throw new Error('Missing Character effect fixture.')
  return row
}

/** A Creature snapshot as it was stored before the conversion, pinned to `pin`. */
function formerSnapshot(snapshot: JsonValue, pin: typeof OUTDATED_PIN): Snapshot {
  const former = formerShape(snapshot) as Snapshot
  const { payload } = snapshot as Snapshot
  expect(former.payload).not.toEqual(payload)
  expect(convertPathResults(former.payload!)).toEqual(payload)
  // Its rule facts folded no defense: the lists were read beside them.
  const ruleFacts = former.ruleFacts as { modifiers: { valueDomainCode: string }[] }
  const modifiers = ruleFacts.modifiers.filter(
    ({ valueDomainCode }) => !/^DAMAGE_|^CONDITION_IMMUNITY$/.test(valueDomainCode)
  )
  expect(modifiers.length).toBe(ruleFacts.modifiers.length - 3)
  return { ...former, ruleFacts: { ...ruleFacts, modifiers }, ...pin }
}

/** Stores a Blueprint's one Creature snapshot in the former shape, pinned to `pin`. */
async function storeFormerBlueprint(ctx: MutationCtx, id: string, pin: typeof OUTDATED_PIN) {
  const row = await readBlueprintRow(ctx, id)
  const stored: { enemies: JsonValue; snapshots: JsonValue[] } = JSON.parse(row.setupJson)
  const setup = { ...stored, snapshots: [formerSnapshot(stored.snapshots[0]!, pin)] }
  await ctx.db.patch(row._id, {
    setupJson: JSON.stringify(setup),
    setupChecksum: checksumCanonicalJson({ name: row.name, ...setup })
  })
}

/**
 * Stores the SRD Wolf as the seed stored it before the conversion: a canonical version's id is
 * derived from its checksum, so the former document had another id. Returns that identity.
 */
async function storeFormerWolf(ctx: MutationCtx) {
  const { root, version } = await publishedRootAndVersion(ctx, plainWolf.id)
  const sourceChecksum = await replaceAuthoredVersionDocument(
    ctx,
    version,
    canonicalizeRuleDocument(formerShape(wolfSubject.document))
  )
  const sourceVersionId = canonicalVersionId({ ...version, checksum: sourceChecksum })
  for (const table of ['authoredVersionPayloadChunks', 'authoredVersionCompilations'] as const)
    for (const row of await ctx.db.query(table).collect())
      if (row.versionId === version.versionId)
        await ctx.db.patch(row._id, { versionId: sourceVersionId })
  await ctx.db.patch(version._id, { versionId: sourceVersionId })
  await ctx.db.patch(root._id, {
    checksum: sourceChecksum,
    currentVersionPublicId: sourceVersionId
  })
  return { sourceVersionId, sourceChecksum }
}

it('refuses while an Encounter is unfinished, then converts what outlives a finished one', async () => {
  const base = await setupCharacterRun()
  const { t, run, actor, character, owner, campaign } = base
  await importSeededSubjects(t, {
    contentSourceId: SRD_CONTENT_SOURCE.id,
    subjects: [wolfSubject]
  })
  const createBlueprint = (name: string) =>
    owner.caller.mutation(api.encounters.blueprints.create, {
      gameSystemId: campaign.gameSystemId,
      name,
      commandId: crypto.randomUUID(),
      enemies: [{ kind: 'CREATURE', sourceId: plainWolf.id }]
    })
  const current = await createBlueprint('Current pin')
  const outdated = await createBlueprint('Outdated pin')
  const wolfSnapshot = await t.run(async (ctx) => {
    const { snapshots }: { snapshots: Snapshot[] } = JSON.parse(
      (await readBlueprintRow(ctx, current.id)).setupJson
    )
    return snapshots[0]!
  })
  // A Character's effect outlives its Encounter, here carrying the Creature form it took.
  await t.run((ctx) =>
    createActiveRuleEffectStore({ db: createConvexEncounterStore(ctx) }).create({
      id: crypto.randomUUID(),
      owner: { kind: 'CHARACTER', characterId: character.id },
      definition: plannedModifierGrant({
        encounterId: run.id,
        sourceActorId: actor.id,
        holderActorId: actor.id,
        lifecycle: {},
        effect: aidAtSecondLevel(),
        rounds: 30,
        lifetimeScope: 'OWNER'
      }).definition,
      lifecycle: {
        schemaVersion: 1,
        remainingTicks: 30,
        carriedCreatureForm: {
          sourceId: plainWolf.id,
          sourceRevision: 1,
          snapshotJson: JSON.stringify(wolfSnapshot),
          currentHitPoints: 5,
          maxHitPoints: 11,
          tempHitPoints: 0
        }
      }
    })
  )
  const readStored = () =>
    t.run(async (ctx) => {
      const effect = await readEffectRow(ctx, character.id)
      return {
        current: readBlueprint(await readBlueprintRow(ctx, current.id)),
        outdated: readBlueprint(await readBlueprintRow(ctx, outdated.id)),
        effect: readCharacterEffect(effect),
        carriedSnapshot: JSON.parse(effect.lifecycle.carriedCreatureForm!.snapshotJson) as Snapshot
      }
    })
  const before = await readStored()

  const importJobId = crypto.randomUUID()
  await t.run(async (ctx) => {
    const formerPin = await storeFormerWolf(ctx)
    await storeFormerBlueprint(ctx, current.id, formerPin)
    await storeFormerBlueprint(ctx, outdated.id, OUTDATED_PIN)
    const effect = await readEffectRow(ctx, character.id)
    const lifecycle = {
      ...effect.lifecycle,
      carriedCreatureForm: {
        ...effect.lifecycle.carriedCreatureForm!,
        snapshotJson: JSON.stringify(formerSnapshot(wolfSnapshot, formerPin))
      }
    }
    await ctx.db.patch(effect._id, {
      lifecycle,
      lifecycleChecksum: checksumCanonicalJson(lifecycle)
    })
    await insertActiveLiveAuthority(ctx, {
      campaignId: campaign.id,
      epoch: crypto.randomUUID(),
      createdAt: new Date().toISOString()
    })
    await insertImportJob(ctx, { id: importJobId, ownerUserId: owner.userId, status: 'RUNNING' })
  })

  const refused = await t.action(runPathResultsMigration, { dryRun: false })

  expect(refused.written).toBe(false)
  expect(refused.refusalCount).toBe(3)
  expect(refused.refusals.map(({ table, reason }) => `${table}: ${reason}`).sort()).toEqual([
    expect.stringMatching(/^campaignLiveAuthorities: .*live table/),
    expect.stringMatching(/^encounterRuns: .*not finished/),
    expect.stringMatching(/^importJobs: .*still open/)
  ])
  expect(refused.refusals.map(({ id }) => id)).toEqual(
    expect.arrayContaining([run.id, importJobId])
  )
  // Nothing was written: every former row is still former.
  expect((await readStored()).carriedSnapshot).not.toEqual(before.carriedSnapshot)

  // The table closes, the import ends and the GM ends the Encounter. The Run's own rows are stored
  // directly here, as the room that ends a Run is not part of this fixture.
  await t.run(async (ctx) => {
    for (const table of ['campaignLiveAuthorities', 'importJobs'] as const)
      for (const row of await ctx.db.query(table).collect()) await ctx.db.delete(row._id)
    const row = await ctx.db
      .query('encounterRuns')
      .withIndex('by_publicId', (query) => query.eq('id', run.id))
      .unique()
    await ctx.db.patch(row!._id, { status: 'COMPLETED' })
  })

  const report = await t.action(runPathResultsMigration, { dryRun: false })

  expect(report.written).toBe(true)
  expect(convertedCounts(report)).toEqual({ encounterBlueprints: 2, characterActiveRuleEffects: 1 })
  // The seed then replaces the canonical Wolf with its converted record.
  await importSeededSubjects(t, { contentSourceId: SRD_CONTENT_SOURCE.id, subjects: [wolfSubject] })
  const after = await readStored()
  const seeded = await t.run(async (ctx) => (await publishedRootAndVersion(ctx, plainWolf.id)).root)
  // A pin that was current is current again: it names the version the seed stored.
  expect(after.current).toEqual(before.current)
  expect(after.carriedSnapshot).toEqual(before.carriedSnapshot)
  expect(after.carriedSnapshot).toMatchObject({
    sourceVersionId: seeded.currentVersionPublicId,
    sourceChecksum: seeded.checksum
  })
  expect(after.effect).toEqual({
    ...before.effect,
    lifecycleChecksum: after.effect.lifecycleChecksum
  })
  expect(after.effect.lifecycleChecksum).toBe(before.effect.lifecycleChecksum)
  // A pin that was outdated stays outdated: its snapshot is converted and keeps the identity it had.
  const outdatedRow = await t.run((ctx) => readBlueprintRow(ctx, outdated.id))
  const outdatedSetup: { snapshots: Snapshot[] } = JSON.parse(outdatedRow.setupJson)
  expect(outdatedSetup.snapshots).toEqual([{ ...wolfSnapshot, ...OUTDATED_PIN }])
  expect(outdatedRow.setupChecksum).toBe(
    checksumCanonicalJson({ name: outdatedRow.name, ...outdatedSetup })
  )
  expect(after.outdated.setupChecksum).not.toBe(before.outdated.setupChecksum)
  await expect(
    base.player.caller.query(api.characters.sheet.get, { id: character.id })
  ).resolves.not.toBeNull()

  const again = await t.action(runPathResultsMigration, { dryRun: false })

  expect(again.written).toBe(true)
  expect(convertedCounts(again)).toEqual({})
})

it('lists the damage defenses a finished Encounter prints once, and reports text it cannot read', async () => {
  const { t } = await setupConcentration('PROMPT')
  const readFacts = () =>
    t.run(async (ctx) => ({
      sources: (await ctx.db.query('encounterSourceProjectionFacts').collect()).map(
        ({ _id, checksum, factsJson }) => ({ _id, checksum, facts: JSON.parse(factsJson) })
      ),
      named: (await ctx.db.query('encounterRunActors').collect()).flatMap(
        ({ sourceFactsChecksum }) => sourceFactsChecksum ?? []
      )
    }))
  const before = await readFacts()
  expect(before.sources.length).toBeGreaterThan(0)
  await t.run(async (ctx) => {
    for (const row of await ctx.db.query('campaignLiveAuthorities').collect())
      await ctx.db.delete(row._id)
    for (const row of await ctx.db.query('encounterRuns').collect())
      await ctx.db.patch(row._id, { status: 'COMPLETED' })
    for (const { _id, checksum, facts } of before.sources) {
      const { damageDefenses: _printed, ...statBlock } = facts.statBlock
      const former = {
        ...facts,
        statBlock: {
          ...statBlock,
          damageVulnerabilities: [],
          damageResistances: ['Piercing', 'weapons of bone'],
          damageImmunities: [],
          qualifiedDamageDefenses: []
        }
      }
      const formerChecksum = checksumCanonicalJson(former)
      await ctx.db.patch(_id, { checksum: formerChecksum, factsJson: JSON.stringify(former) })
      for (const actor of await ctx.db.query('encounterRunActors').collect())
        if (actor.sourceFactsChecksum === checksum)
          await ctx.db.patch(actor._id, { sourceFactsChecksum: formerChecksum })
    }
  })

  const report = await t.action(runPathResultsMigration, { dryRun: false })

  expect(report.refusals).toEqual([])
  expect(convertedCounts(report)).toEqual({
    encounterSourceProjectionFacts: before.sources.length
  })
  expect(report.unmappedDefenseCount).toBe(before.sources.length)
  expect(report.unmappedDefenses[0]).toMatchObject({
    table: 'encounterSourceProjectionFacts',
    kind: 'RESISTANCE',
    text: 'weapons of bone'
  })
  const after = await readFacts()
  const piercing = srdSystemRecord.damageTypes.find(({ code }) => code === 'PIERCING')!.id
  for (const [index, { facts, checksum }] of after.sources.entries()) {
    expect(facts).toEqual({
      ...before.sources[index]!.facts,
      statBlock: {
        ...before.sources[index]!.facts.statBlock,
        damageDefenses: [{ kind: 'RESISTANCE', damageTypeIds: [piercing] }]
      }
    })
    expect(checksum).toBe(checksumCanonicalJson(facts))
  }
  expect([...new Set(after.named)].sort()).toEqual(
    after.sources.map(({ checksum }) => checksum).sort()
  )
  const again = await t.action(runPathResultsMigration, { dryRun: false })
  expect(convertedCounts(again)).toEqual({})
  expect(again.unmappedDefenses).toEqual([])
})

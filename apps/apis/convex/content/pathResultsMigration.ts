import { makeFunctionReference, type TableNamesInDataModel } from 'convex/server'
import { v, type Infer } from 'convex/values'
import { readRunState } from '@artificer-toolkit/encounter-persistence/documents'
import { readCharacterEffect } from '@artificer-toolkit/encounter-persistence/effectReads'
import { modifierScopeCapabilityRegistry } from '@artificer-toolkit/rules-runtime/platformEncounterPolicy'
import { authoredCatalogueMetadataSchema } from '@artificer-toolkit/schema/api/authoredCatalogue'
import { authoredStoredCompilationSchema } from '@artificer-toolkit/schema/api/authoredPublication'
import { acquiredEquipmentRulesSchema } from '@artificer-toolkit/schema/projections/acquiredEquipmentRules'
import { characterCollectionRecord } from '@artificer-toolkit/schema/projections/characterOperationalState'
import {
  encounterRunStateSchema,
  encounterSourceProjectionFactsSchema
} from '@artificer-toolkit/schema/projections/encounterRunState'
import { jsonValueSchema, type JsonValue } from '@artificer-toolkit/schema/projections/identity'
import { systemVocabularySnapshotSchema } from '@artificer-toolkit/schema/projections/systemVocabulary'
import { activeRuleEffectLifecycleDtoSchema } from '@artificer-toolkit/schema/shared/activeRuleEffectLifecycle'
import { activeRuleEffectDefinitionDtoSchema } from '@artificer-toolkit/schema/shared/activeRuleEffects'
import { reusableDefinitionDocumentDtoSchema } from '@artificer-toolkit/schema/shared/reusableDefinitions'
import { creatureAuthoredDtoSchema } from '@artificer-toolkit/schema/subjects/creature'
import { castingTimeDtoSchema } from '@artificer-toolkit/schema/subjects/castingTime'
import { canonicalizeJson, checksumCanonicalJson } from '@artificer-toolkit/shared/canonicalJson'
import { formatCastingTime } from '@artificer-toolkit/shared/subjects/core'
import {
  canonicalizeRuleDocument,
  checksumRuleDocument
} from '@artificer-toolkit/shared/rules/checksum'
import type { DataModel, Doc } from '../_generated/dataModel'
import { internalAction, type ActionCtx, type MutationCtx } from '../_generated/server'
import { readCharacterDraftPayload, replaceCharacterDraftPayload } from '../characters/documents'
import { readBlueprint } from '../encounters/blueprints'
import { isImportJobSettled } from '../imports/jobs'
import { internalMutation } from '../lib/mutations'
import { internalQuery } from '../lib/queries'
import { syncCatalogueMetadata } from './catalogueMetadata'
import { encodeDefinitionDocument } from './definitionDocumentJson'
import {
  canonicalVersionId,
  deleteDraftPayload,
  insertDraftPayload,
  readAuthoredVersionCompilationRow,
  readDraftPayloadJson,
  readStoredAuthoredVersionDocument,
  replaceAuthoredVersionCompilation,
  replaceAuthoredVersionDocument
} from './documents'
import {
  convertPathResults,
  convertPrintedStatBlock,
  convertStoredPathResults,
  isRecord,
  keptCastingActivations,
  restatedCastingTimes,
  removedRuleRecords,
  removedValues,
  unmappedDefenses,
  withRatingXpChoices,
  type DefenseText
} from './pathResultsConversion'
import { parsePublicationDocument } from './publicationDocumentRead'
import { readStoredSourceFacts, writeSourceFacts } from './sourceFacts'
import { readSystem } from './systemDocuments'

/**
 * RULES-4a and 4b (ADR 0043): rewrites every stored effect path to the `results` shape, and merges
 * repeated FIXED paths into one, with the one conversion in `pathResultsConversion`. The same
 * conversion states a spell's casting time as the book prints it (RULES-8, ADR 0044), and the report
 * lists each spell it restated. It also makes a stat block's defenses
 * modifiers (RULES-9, D245), and the report lists each one stored as text that names no type. No
 * field names an internal rule record after it, and the report lists each record it removed. A
 * creature states no XP its challenge rating decides (RULES-10), and the report lists each amount
 * that differed. A modifier of a domain or kind nothing applied goes the same way, and a row with a
 * condition nothing checked is refused. An earlier System vocabulary snapshot states the XP amounts of
 * its challenge ratings (RULES-10.T5): the seed replaces a System and appends a snapshot, and keeps
 * the ones before it.
 *
 * `run` first reads every store and writes nothing; it then writes only when that pass refused no row. Each row is either already in the new shape, converted
 * with its checksums, counted as unconverted (a row nothing parses again) or refused by table, id
 * and reason. A second run converts nothing, and a run that stopped part-way is resumed by running
 * it again. Deleted, with the conversion, once staging has migrated.
 *
 * Canonical (SRD) versions and definitions are left to the seed, which replaces them: run this
 * before the seed, so a pin on canonical content can be matched to the version it was taken from.
 */

type Table = TableNamesInDataModel<DataModel>

/** The mutation's context with every System's damage and condition types, which a defense stored as text names. */
type MigrationCtx = MutationCtx & Pick<DefenseText, 'defenseTypes'>

/** A row's outcome: nothing to do, a row nothing parses again, or the write that converts it. */
type Plan = undefined | 'UNCONVERTED' | (() => Promise<unknown>)

/** Every stored column that can hold free JSON, and how this migration accounts for it. */
export const pathResultColumns: Record<string, string> = {
  'authoredVersions.documentJson': 'converted (user-owned); the seed replaces canonical versions',
  'authoredVersionPayloadChunks.bytes': 'the chunks of authoredVersions.documentJson',
  'authoredVersionCompilations.compilation.projectionJson': 'converted with its version',
  'authoredDrafts.payloadJson': 'converted, unfinished paths included',
  'authoredDraftPayloads.payloadJson': 'the payload of authoredDrafts',
  'authoredDraftPayloadChunks.bytes': 'the chunks of authoredDrafts payloads',
  'reusableDefinitions.documentJson': 'converted (user-owned); the seed replaces canonical ones',
  'reusableDefinitionDrafts.documentJson': 'converted',
  'encounterBlueprints.setupJson': 'converted, with the pins of its Creature snapshots',
  'characterInventoryItems.value.retainedRulesJson': 'converted, with its pins',
  'characterDraftPayloads.payloadJson': 'converted through characterDrafts (held items)',
  'characterDraftPayloadChunks.bytes': 'the chunks of characterDraftPayloads',
  'campaignPartyItems.retainedRulesJson': 'converted, with its pins',
  'characterActiveRuleEffects.definitionJson': 'converted: an effect outlives its Encounter',
  'characterActiveRuleEffects.lifecycle.carriedCreatureForm.snapshotJson':
    'converted with its effect',
  'encounterRuns.stateJson': 'converted when the Run is finished; an unfinished Run is refused',
  'systems.document': 'scanned: a System holds no effect path',
  'authoredRoots.catalogue.class.proficiencies': 'catalogue facts, no effect path',
  'authoredRoots.catalogue.background.proficiencies': 'catalogue facts, no effect path',
  'campaignEvents.payloadJson': 'scanned: an event holds no effect path',
  'campaignCharacterStates.documentJson': 'scanned: Campaign play state holds no effect path',
  'encounterRunActors.stateJson': 'scanned: typed actor state holds no effect path',
  'encounterSourceProjectionFacts.factsJson':
    'converted: a finished Encounter prints its stat blocks',
  'encounterBlueprintUpdates.resultJson': 'scanned: a command receipt holds no effect path',
  'importJobStages.targetJson': 'scanned: an open import job is refused, a settled one has none',
  'importJobStages.outputJson': 'scanned, as targetJson',
  'importJobStages.expectedStateJson': 'scanned, as targetJson',
  'importJobResults.resultJson': 'scanned: a result report holds no effect path',
  'characterSheetSections.json':
    'counted: derived, and rewritten by the Sheet store a converted input queues',
  'encounterActorSnapshots.snapshotJson': 'counted: only an unfinished Run reads it',
  'encounterSpellPins.compilationJson': 'counted: only an unfinished Run reads it',
  'encounterPendingSnapshotParts.partJson': 'counted: only an unfinished Run reads it',
  'encounterActiveRuleEffects.definitionJson': 'counted: only an unfinished Run reads it',
  'encounterActiveRuleEffects.lifecycle.carriedCreatureForm.snapshotJson':
    'counted: only an unfinished Run reads it',
  'encounterSpatialRuleEffects.definitionJson': 'counted: only an unfinished Run reads it',
  'encounterSpatialRuleEffects.lifecycle.carriedCreatureForm.snapshotJson':
    'counted: only an unfinished Run reads it',
  'encounterMaintainedEffectStates.descriptorJson': 'counted: only an unfinished Run reads it',
  'receiptLedgers.payload':
    'not read: only an unfinished Run reads its Encounter receipts, and a Sheet command receipt holds a rest result',
  'receiptLedgerParts.bytes': 'the parts of receiptLedgers.payload'
}

const same = (left: JsonValue, right: JsonValue) => JSON.stringify(left) === JSON.stringify(right)

/** Whether any of the stored JSON texts holds a path in the former shape. */
function holdsFormerPaths(...stored: (string | null | undefined)[]) {
  return stored.some((text) => {
    if (text === null || text === undefined) return false
    const value: JsonValue = JSON.parse(text)
    return !same(convertStoredPathResults(value), value)
  })
}

/** A store no reader parses once every Run is finished: its former-shape rows are only counted. */
const counted = (...stored: (string | null | undefined)[]): Plan =>
  holdsFormerPaths(...stored) ? 'UNCONVERTED' : undefined

/** A store that never holds an effect path: one that does is refused, so nothing is skipped. */
function scanned(...stored: (string | null | undefined)[]): Plan {
  if (holdsFormerPaths(...stored))
    throw new Error('Holds an effect path in the former shape, and nothing converts this store.')
  return undefined
}

/**
 * The identity a pin of `versionId` at `checksum` has after the conversion, or undefined when it
 * keeps its own. A pin that was current stays current: a user-owned version keeps its id under the
 * converted checksum, and a canonical one gets the id the seed derives from that checksum. A pin
 * that was outdated matches no stored version and stays outdated.
 */
async function convertedIdentity(ctx: MigrationCtx, versionId: string, checksum: string) {
  const version = await ctx.db
    .query('authoredVersions')
    .withIndex('by_versionId', (query) => query.eq('versionId', versionId))
    .unique()
  if (!version || version.checksum !== checksum) return undefined
  const converted = checksumRuleDocument(
    convertPathResults(await readStoredAuthoredVersionDocument(ctx, version), {
      defenseTypes: ctx.defenseTypes,
      systemId: version.systemId
    })
  )
  if (converted === checksum) return undefined
  const root = await ctx.db
    .query('authoredRoots')
    .withIndex('by_publicId', (query) => query.eq('id', version.id))
    .unique()
  if (!root) throw new Error('A pinned authored version has no root.')
  return {
    checksum: converted,
    versionId:
      root.ownerUserId === undefined
        ? canonicalVersionId({ ...version, checksum: converted })
        : versionId
  }
}

/** `pin` with its converted identity; a compilation it carries of that version follows. */
async function repinned(
  ctx: MigrationCtx,
  pin: JsonValue,
  versionKey: string,
  checksumKey: string
): Promise<JsonValue> {
  if (!isRecord(pin)) return pin
  const versionId = pin[versionKey]
  const checksum = pin[checksumKey]
  if (typeof versionId !== 'string' || typeof checksum !== 'string') return pin
  const identity = await convertedIdentity(ctx, versionId, checksum)
  if (!identity) return pin
  return {
    ...pin,
    [versionKey]: identity.versionId,
    [checksumKey]: identity.checksum,
    ...(isRecord(pin.compilation) && pin.compilation.authoredChecksum === checksum
      ? { compilation: { ...pin.compilation, authoredChecksum: identity.checksum } }
      : {})
  }
}

/** A converted Creature snapshot whose rule facts fold the modifiers its features have now. */
function withRefoldedModifiers(snapshot: JsonValue, stored: JsonValue): JsonValue {
  if (!isRecord(snapshot) || !isRecord(snapshot.ruleFacts) || same(snapshot, stored))
    return snapshot
  const creature = creatureAuthoredDtoSchema.parse(snapshot.payload)
  const modifiers = modifierScopeCapabilityRegistry
    .require(creature.systemId)
    .creatureFeatureModifiers(creature)
  // A stored snapshot is canonical JSON, which a carried form's lifecycle checksum reads as text.
  return JSON.parse(
    canonicalizeJson({ ...snapshot, ruleFacts: { ...snapshot.ruleFacts, modifiers } })
  )
}

/** A stored Creature snapshot in the new shape: its own source pin and its Equipment pins. */
async function convertedSnapshot(ctx: MigrationCtx, stored: JsonValue): Promise<JsonValue> {
  const snapshot = await repinned(
    ctx,
    withRefoldedModifiers(convertStoredPathResults(stored, ctx), stored),
    'sourceVersionId',
    'sourceChecksum'
  )
  if (!isRecord(snapshot) || !Array.isArray(snapshot.equipmentSources)) return snapshot
  const equipmentSources = []
  for (const source of snapshot.equipmentSources)
    equipmentSources.push(await repinned(ctx, source, 'sourceVersionId', 'sourceChecksum'))
  return { ...snapshot, equipmentSources }
}

/** A held item's retained rules in the new shape, or undefined when they already are. */
async function convertedRetainedRules(
  ctx: MigrationCtx,
  retainedRulesJson: string | undefined,
  report: Report
) {
  if (!retainedRulesJson) return undefined
  const stored: JsonValue = JSON.parse(retainedRulesJson)
  report.removals(stored)
  const rules = convertStoredPathResults(stored, ctx)
  if (!isRecord(rules) || !Array.isArray(rules.sources))
    throw new Error('Stored retained rules are not readable.')
  const sources = []
  for (const source of rules.sources)
    sources.push(await repinned(ctx, source, 'versionId', 'checksum'))
  const converted = { ...rules, sources }
  return same(converted, stored)
    ? undefined
    : JSON.stringify(acquiredEquipmentRulesSchema.parse(converted))
}

/** A reusable definition's stored document and checksum in the new shape, or undefined when they already are. */
function convertedDefinition(ctx: MigrationCtx, documentJson: string) {
  const stored: JsonValue = JSON.parse(documentJson)
  const converted = convertPathResults(stored, ctx)
  if (same(converted, stored)) return undefined
  const document = reusableDefinitionDocumentDtoSchema.parse(converted)
  return {
    documentJson: encodeDefinitionDocument(document),
    checksum: checksumRuleDocument(document)
  }
}

const blueprintSetup = (row: Doc<'encounterBlueprints'>) =>
  JSON.parse(row.setupJson) as { enemies: JsonValue; snapshots: JsonValue[] }

/** What a store hands the run's report from a row, before its conversion. */
type Report = {
  /** Takes the document or draft of a row an author wrote. */
  castingTimes: (stored: JsonValue) => void
  /** Takes any value that can hold a stat block or a rule record, with the System it does not name. */
  removals: (stored: JsonValue, systemId?: string) => void
}

/**
 * `stepsOf` splits a row whose conversion does not fit one mutation: `plan` is then called once a
 * transaction for each step, each of which leaves the row readable, so a run that stops between two
 * is resumed like any other. Such a store reads one row a page.
 */
function store<Name extends Table>(
  table: Name,
  pageSize: number,
  plan: (ctx: MigrationCtx, row: Doc<Name>, report: Report, step: number) => Plan | Promise<Plan>,
  stepsOf: (row: Doc<Name>) => number = () => 1
) {
  return {
    table,
    async page(ctx: MigrationCtx, at: Infer<typeof pagePosition>, write: boolean) {
      const rows = await ctx.db.query(table).paginate({ cursor: at.cursor, numItems: pageSize })
      const result: Infer<typeof pageResult> = {
        current: 0,
        converted: 0,
        unconverted: 0,
        refusals: [],
        castingTimes: [],
        keptActivations: [],
        unmappedDefenses: [],
        removedRuleRecords: [],
        removedValues: [],
        next: rows.isDone ? null : { cursor: rows.continueCursor, step: 0, converted: false }
      }
      for (const row of rows.page) {
        const id = 'id' in row && typeof row.id === 'string' ? row.id : row._id
        try {
          const castingTimes = (stored: JsonValue) => {
            result.castingTimes.push(
              ...restatedCastingTimes(stored).map(({ label, rounds, castingTime, reason }) => ({
                table,
                id,
                label,
                rounds,
                castingTime: formatCastingTime(castingTimeDtoSchema.parse(castingTime)),
                reason
              }))
            )
            result.keptActivations.push(
              ...keptCastingActivations(convertPathResults(stored, ctx)).map(
                ({ label, effect, activation, castingTime }) => ({
                  table,
                  id,
                  label,
                  effect,
                  activation,
                  castingTime: formatCastingTime(castingTime)
                })
              )
            )
          }
          const reported: Report = {
            castingTimes,
            removals: (stored, systemId) => {
              result.unmappedDefenses.push(
                ...unmappedDefenses(stored, { defenseTypes: ctx.defenseTypes, systemId }).map(
                  (defense) => ({ table, id, ...defense })
                )
              )
              result.removedRuleRecords.push(
                ...removedRuleRecords(stored).map((removed) => ({ table, id, ...removed }))
              )
              result.removedValues.push(
                ...removedValues(stored).map((removed) => ({ table, id, ...removed }))
              )
            }
          }
          const planned = await plan(ctx, row, reported, at.step)
          const converts = typeof planned === 'function'
          if (converts && write) await planned()
          const converted = at.converted || converts
          if (at.step + 1 < stepsOf(row))
            result.next = { cursor: at.cursor, step: at.step + 1, converted }
          else if (converted) result.converted += 1
          else if (planned === 'UNCONVERTED') result.unconverted += 1
          else result.current += 1
        } catch (error) {
          const reason = error instanceof Error ? error.message : String(error)
          if (write) throw new Error(`${table} ${id}: ${reason}`, { cause: error })
          result.refusals.push({ table, id, reason: reason.slice(0, 400) })
        }
      }
      return result
    }
  }
}

// Pins are matched to the version they were taken from, so every store that holds one comes before
// `authoredVersions`. A store whose rows can approach the document size limit reads one at a time.
const stores = [
  store('authoredDrafts', 1, async (ctx, row, report) => {
    const stored: JsonValue = JSON.parse(await readDraftPayloadJson(ctx, row))
    report.castingTimes(stored)
    report.removals(stored, row.systemId)
    // No schema: a working draft may hold unfinished paths, and they are kept as they are.
    const payload = convertPathResults(stored, {
      defenseTypes: ctx.defenseTypes,
      systemId: row.systemId
    })
    const root = await ctx.db
      .query('authoredRoots')
      .withIndex('by_publicId', (query) => query.eq('id', row.subjectId))
      .unique()
    // Publish compares this with the root's checksum: it follows only when it matched before.
    const base =
      root && row.basePublishedChecksum !== null
        ? await convertedIdentity(ctx, root.currentVersionPublicId, row.basePublishedChecksum)
        : undefined
    const basePublishedChecksum = base?.checksum ?? row.basePublishedChecksum
    if (same(payload, stored))
      return base && (() => ctx.db.patch(row._id, { basePublishedChecksum }))
    return async () => {
      const payloadJson = canonicalizeRuleDocument(payload)
      if ('payloadJson' in row) return ctx.db.patch(row._id, { payloadJson, basePublishedChecksum })
      const payloadId = await insertDraftPayload(
        ctx,
        row.subjectId,
        row.systemId,
        payloadJson,
        row.importJobId
      )
      await ctx.db.patch(row._id, { payloadId, basePublishedChecksum })
      await deleteDraftPayload(ctx, row)
    }
  }),
  store('reusableDefinitions', 1, (ctx, row, report) => {
    // The seed replaces canonical definitions; a root with no published version holds no document.
    if (row.ownerUserId === undefined || row.documentJson === undefined) return undefined
    report.removals(JSON.parse(row.documentJson))
    const patch = convertedDefinition(ctx, row.documentJson)
    return patch && (() => ctx.db.patch(row._id, patch))
  }),
  store('reusableDefinitionDrafts', 1, (ctx, row, report) => {
    report.removals(JSON.parse(row.documentJson))
    const patch = convertedDefinition(ctx, row.documentJson)
    return patch && (() => ctx.db.patch(row._id, patch))
  }),
  // A Blueprint holds up to 100 Creatures. Converting 42 of them at once took longer than the 1 s one
  // mutation has, so each is a step, after one that reads the row as the product does.
  store(
    'encounterBlueprints',
    1,
    async (ctx, row, report, step) => {
      if (step === 0) {
        readBlueprint(row)
        return undefined
      }
      const { enemies, snapshots } = blueprintSetup(row)
      const index = step - 1
      const stored = snapshots[index]!
      report.removals(stored)
      const snapshot = await convertedSnapshot(ctx, stored)
      if (same(snapshot, stored)) return undefined
      const setup = { enemies, snapshots: snapshots.with(index, snapshot) }
      return () =>
        ctx.db.patch(row._id, {
          setupJson: JSON.stringify(setup),
          setupChecksum: checksumCanonicalJson({ name: row.name, ...setup })
        })
    },
    (row) => 1 + blueprintSetup(row).snapshots.length
  ),
  store('characterInventoryItems', 1, async (ctx, row, report) => {
    const retainedRulesJson = await convertedRetainedRules(ctx, row.value.retainedRulesJson, report)
    if (!retainedRulesJson) return undefined
    const { checksum, value } = characterCollectionRecord(row.characterId, row.id, row.position, {
      ...row.value,
      retainedRulesJson
    })
    return () => ctx.db.patch(row._id, { checksum, value })
  }),
  // A draft keeps its own copy of held items; its payload is rewritten whole, as a save does.
  store('characterDrafts', 1, async (ctx, row, report) => {
    const payload = await readCharacterDraftPayload(ctx, row)
    const { character } = payload
    let changed = false
    const inventory: typeof character.state.equipment.inventory = []
    for (const item of character.state.equipment.inventory) {
      const retainedRulesJson = await convertedRetainedRules(ctx, item.retainedRulesJson, report)
      changed ||= retainedRulesJson !== undefined
      inventory.push(retainedRulesJson ? { ...item, retainedRulesJson } : item)
    }
    if (!changed) return undefined
    return async () => {
      const written = await replaceCharacterDraftPayload(
        ctx,
        row,
        {
          ...payload,
          character: {
            ...character,
            state: {
              ...character.state,
              equipment: { ...character.state.equipment, inventory }
            }
          }
        },
        row.updatedAt
      )
      await ctx.db.patch(row._id, { payloadId: written.payloadId, checksum: written.checksum })
    }
  }),
  store('campaignPartyItems', 1, async (ctx, row, report) => {
    const retainedRulesJson = await convertedRetainedRules(ctx, row.retainedRulesJson, report)
    return retainedRulesJson ? () => ctx.db.patch(row._id, { retainedRulesJson }) : undefined
  }),
  // A Character's effect outlives the Encounter that made it, so it is live data.
  store('characterActiveRuleEffects', 1, async (ctx, row, report) => {
    const stored: JsonValue = JSON.parse(row.definitionJson)
    const converted = convertStoredPathResults(stored, ctx)
    const form = row.lifecycle.carriedCreatureForm
    const storedSnapshot: JsonValue = form ? JSON.parse(form.snapshotJson) : null
    const snapshot = form ? await convertedSnapshot(ctx, storedSnapshot) : null
    report.removals([stored, storedSnapshot])
    if (same(converted, stored) && same(snapshot, storedSnapshot)) return undefined
    const definition = activeRuleEffectDefinitionDtoSchema.parse(converted)
    const lifecycle = activeRuleEffectLifecycleDtoSchema.parse(
      form
        ? {
            ...row.lifecycle,
            carriedCreatureForm: { ...form, snapshotJson: JSON.stringify(snapshot) }
          }
        : row.lifecycle
    )
    const patch = {
      definitionJson: JSON.stringify(definition),
      definitionChecksum: checksumCanonicalJson(definition),
      lifecycle,
      lifecycleChecksum: checksumCanonicalJson(lifecycle)
    }
    readCharacterEffect({ ...row, ...patch })
    return () => ctx.db.patch(row._id, patch)
  }),
  // A finished Run keeps its state for the Encounter history. An unfinished one holds rows this
  // migration does not convert (its actors' snapshots, effects, pending actions and receipts).
  store('encounterRuns', 1, (ctx, row) => {
    if (row.status !== 'COMPLETED')
      throw new Error('This Encounter is not finished. Its GM ends it in the app.')
    const stored: JsonValue = JSON.parse(row.stateJson)
    const converted = convertStoredPathResults(stored, ctx)
    if (same(converted, stored)) return undefined
    const parsed = encounterRunStateSchema.parse(converted)
    const state = {
      ...parsed,
      optionalCombatSnapshotChecksum: checksumCanonicalJson(parsed.optionalCombatSnapshot),
      initiativePolicySnapshotChecksum:
        parsed.initiativePolicySnapshot === null
          ? null
          : checksumCanonicalJson(parsed.initiativePolicySnapshot)
    }
    const patch = { stateJson: JSON.stringify(state), stateChecksum: checksumCanonicalJson(state) }
    readRunState({ ...row, ...patch })
    return () => ctx.db.patch(row._id, patch)
  }),
  store('campaignLiveAuthorities', 20, () => {
    throw new Error(
      'This Campaign has a live table whose state is not checkpointed. Close the table and wait for its final checkpoint.'
    )
  }),
  store('importJobs', 20, (_ctx, row) => {
    if (!isImportJobSettled(row))
      throw new Error('This import job is still open. Its owner finishes or cancels it.')
    return undefined
  }),
  store('systems', 1, (_ctx, row) => scanned(JSON.stringify(row.document))),
  store('systemVocabularySnapshots', 1, (ctx, row) => {
    const { _id, _creationTime, checksum: _checksum, ...snapshot } = row
    const stored = jsonValueSchema.parse(snapshot.document)
    const document = withRatingXpChoices(stored)
    if (same(document, stored)) return undefined
    const converted = { ...snapshot, document }
    const patch = systemVocabularySnapshotSchema.parse({
      ...converted,
      checksum: checksumCanonicalJson(converted)
    })
    return () => ctx.db.patch(_id, patch)
  }),
  store('campaignEvents', 20, (_ctx, row) => scanned(row.payloadJson)),
  store('campaignCharacterStates', 1, (_ctx, row) => scanned(row.documentJson)),
  store('encounterRunActors', 1, (_ctx, row) => scanned(row.stateJson)),
  // A finished Encounter prints its Creatures from these. Their actors name them by checksum.
  store('encounterSourceProjectionFacts', 1, async (ctx, row, report) => {
    const actors = await ctx.db
      .query('encounterRunActors')
      .withIndex('by_encounterId_sourceFactsChecksum', (query) =>
        query.eq('encounterId', row.encounterId).eq('sourceFactsChecksum', row.checksum)
      )
      .collect()
    const actor: JsonValue = actors[0] ? JSON.parse(actors[0].stateJson) : null
    const systemId =
      isRecord(actor) && typeof actor.systemId === 'string' ? actor.systemId : undefined
    const stored: JsonValue = JSON.parse(row.factsJson)
    report.removals(stored, systemId)
    if (!isRecord(stored)) throw new Error('Stored Encounter source facts are not readable.')
    const text = { defenseTypes: ctx.defenseTypes, systemId }
    // Its stat block is what was printed, not one that grants: it keeps its defense lines.
    const { statBlock = null, ...rest } = stored
    const others = convertStoredPathResults(rest, text)
    if (!isRecord(others)) throw new Error('Stored Encounter source facts are not readable.')
    const converted = { ...others, statBlock: convertPrintedStatBlock(statBlock, text) }
    if (checksumCanonicalJson(converted) === checksumCanonicalJson({ statBlock: null, ...stored }))
      return undefined
    const facts = encounterSourceProjectionFactsSchema.parse(converted)
    const checksum = checksumCanonicalJson(facts)
    return async () => {
      await ctx.db.patch(row._id, { checksum, factsJson: JSON.stringify(facts) })
      for (const { _id } of actors) await ctx.db.patch(_id, { sourceFactsChecksum: checksum })
    }
  }),
  store('encounterBlueprintUpdates', 1, (_ctx, row) => scanned(row.resultJson)),
  store('importJobStages', 1, (_ctx, row) =>
    scanned(row.targetJson, row.outputJson, row.expectedStateJson)
  ),
  store('importJobResults', 20, (_ctx, row) => scanned(row.resultJson)),
  store('characterSheetSections', 1, (_ctx, row) => counted(row.json)),
  store('encounterActorSnapshots', 1, (_ctx, row) => counted(row.snapshotJson)),
  store('encounterSpellPins', 1, (_ctx, row) => counted(row.compilationJson)),
  store('encounterPendingSnapshotParts', 1, (_ctx, row) => counted(row.partJson)),
  store('encounterActiveRuleEffects', 1, (_ctx, row) =>
    counted(row.definitionJson, row.lifecycle.carriedCreatureForm?.snapshotJson)
  ),
  store('encounterSpatialRuleEffects', 1, (_ctx, row) =>
    counted(row.definitionJson, row.lifecycle.carriedCreatureForm?.snapshotJson)
  ),
  store('encounterMaintainedEffectStates', 1, (_ctx, row) => counted(row.descriptorJson)),
  // A root's catalogue facts hold its spell's casting time without the Effects that decide it, so
  // they take it from the converted document. Canonical roots too: the seed reads the stored facts
  // of the root it replaces. The version's own conversion then rewrites the rows bound to it.
  store('authoredRoots', 1, async (ctx, row) => {
    const { catalogue } = row
    if (!catalogue?.spell || castingTimeDtoSchema.safeParse(catalogue.spell.castingTime).success)
      return undefined
    const version = await ctx.db.get(row.currentVersionId)
    if (!version) throw new Error('Stored authored root has no current version.')
    const document = convertPathResults(await readStoredAuthoredVersionDocument(ctx, version), ctx)
    if (!isRecord(document) || !isRecord(document.castingTime))
      throw new Error("The spell's current version states no casting time for its catalogue facts.")
    const restated = authoredCatalogueMetadataSchema.parse({
      ...catalogue,
      spell: { ...catalogue.spell, castingTime: document.castingTime }
    })
    return () => ctx.db.patch(row._id, { catalogue: restated })
  }),
  store('authoredVersions', 1, async (ctx, row, report) => {
    const root = await ctx.db
      .query('authoredRoots')
      .withIndex('by_publicId', (query) => query.eq('id', row.id))
      .unique()
    if (!root) throw new Error('Stored authored version has no root.')
    if (root.ownerUserId === undefined) return undefined
    const stored = await readStoredAuthoredVersionDocument(ctx, row)
    const text = { defenseTypes: ctx.defenseTypes, systemId: row.systemId }
    report.castingTimes(stored)
    report.removals(stored, row.systemId)
    const document = convertPathResults(stored, text)
    const documentJson = canonicalizeRuleDocument(document)
    const checksum = checksumRuleDocument(document)
    const compilationRow = await readAuthoredVersionCompilationRow(ctx, row)
    const convertedCompilation =
      compilationRow && convertStoredPathResults(compilationRow.compilation, text)
    // The compilation is bound to the document it was compiled from, so it follows the checksum.
    const compilation =
      compilationRow &&
      isRecord(convertedCompilation) &&
      (checksum !== row.checksum || !same(convertedCompilation, compilationRow.compilation))
        ? authoredStoredCompilationSchema.parse({
            ...convertedCompilation,
            authoredChecksum:
              convertedCompilation.authoredChecksum === row.checksum
                ? checksum
                : convertedCompilation.authoredChecksum
          })
        : undefined
    if (checksum === row.checksum)
      return compilation && (() => replaceAuthoredVersionCompilation(ctx, row, compilation))
    parsePublicationDocument(row.subjectKind, document)
    return async () => {
      await replaceAuthoredVersionDocument(ctx, row, documentJson)
      if (compilation) await replaceAuthoredVersionCompilation(ctx, row, compilation)
      if (root.currentVersionId !== row._id) return
      // Every row derived from the root is bound to its checksum.
      await ctx.db.patch(root._id, {
        checksum,
        ...(root.equipmentOptions
          ? { equipmentOptions: { ...root.equipmentOptions, checksum } }
          : {})
      })
      // Facts of an older derivation are left to `content/sourceMigrations`, which re-derives them.
      const facts = await readStoredSourceFacts(ctx, root)
      if (facts) await writeSourceFacts(ctx, root.id, { ...facts, checksum })
      if (root.catalogue)
        await syncCatalogueMetadata(
          ctx,
          root._id,
          authoredCatalogueMetadataSchema.parse({ ...root.catalogue, checksum })
        )
    }
  })
]

const refusal = v.object({ table: v.string(), id: v.string(), reason: v.string() })
/**
 * A spell whose casting time was stored in rounds: what it states now, and why. `CASTING_EFFECT` is
 * the activation its casting effect had, `NO_CASTING_EFFECT` an action because nothing is cast,
 * `FREE_CASTING_EFFECT` an action whose casting effect keeps its Free activation, and
 * `SEVERAL_ROUNDS` 1 minute.
 */
const restatedCastingTime = v.object({
  table: v.string(),
  id: v.string(),
  label: v.string(),
  rounds: v.number(),
  castingTime: v.string(),
  reason: v.union(
    v.literal('CASTING_EFFECT'),
    v.literal('NO_CASTING_EFFECT'),
    v.literal('FREE_CASTING_EFFECT'),
    v.literal('SEVERAL_ROUNDS')
  )
})
/**
 * A casting effect that still states an activation, because it differs from the casting time of
 * its spell (D243): the `effect`-th Effect of the spell `label`. The spell stays readable and
 * usable, and publishing it again asks its author to settle the two.
 */
const keptActivation = v.object({
  table: v.string(),
  id: v.string(),
  label: v.string(),
  effect: v.number(),
  activation: v.string(),
  castingTime: v.string()
})
/**
 * A defense stored as text that names no damage or condition type of its System, on the stat block
 * `label`. The conversion leaves it out, and its author adds what it meant.
 */
const unmappedDefense = v.object({
  table: v.string(),
  id: v.string(),
  label: v.string(),
  kind: v.union(
    v.literal('VULNERABILITY'),
    v.literal('RESISTANCE'),
    v.literal('IMMUNITY'),
    v.literal('CONDITION_IMMUNITY'),
    /** An unfinished defense whose kind its author had not chosen. */
    v.literal('NOT_CHOSEN')
  ),
  text: v.string()
})
/**
 * A rule record the conversion removes with no field that states it (D245), on the record `label`: a
 * capability a hold stopped, which the runtime never read, or a movement reaction's rule that was
 * not the one the System uses.
 */
const removedRuleRecord = v.object({
  table: v.string(),
  id: v.string(),
  label: v.string(),
  kind: v.union(v.literal('HELD_CAPABILITY'), v.literal('MOVEMENT_REACTION_RULE')),
  text: v.string()
})
/** An authored value the conversion removes because the format no longer holds it (RULES-10). */
const removedValue = v.object({
  table: v.string(),
  id: v.string(),
  label: v.string(),
  kind: v.union(
    v.literal('TYPED_XP'),
    v.literal('RETIRED_MODIFIER'),
    v.literal('UNREAD_RESTRICTIONS'),
    v.literal('UNREAD_GRANTS')
  ),
  text: v.string()
})
const defenseType = v.object({
  systemId: v.string(),
  kind: v.union(v.literal('DAMAGE_TYPE'), v.literal('CONDITION_TYPE')),
  id: v.string(),
  code: v.string(),
  label: v.string()
})
/** Where a page starts: `step` within the row at `cursor`, and whether an earlier step converted it. */
const pagePosition = v.object({
  cursor: v.union(v.string(), v.null()),
  step: v.number(),
  converted: v.boolean()
})
const pageResult = v.object({
  current: v.number(),
  converted: v.number(),
  unconverted: v.number(),
  refusals: v.array(refusal),
  castingTimes: v.array(restatedCastingTime),
  keptActivations: v.array(keptActivation),
  unmappedDefenses: v.array(unmappedDefense),
  removedRuleRecords: v.array(removedRuleRecord),
  removedValues: v.array(removedValue),
  next: v.union(pagePosition, v.null())
})
const report = v.object({
  /** Whether this run wrote: false for a dry run and whenever a row was refused. */
  written: v.boolean(),
  stores: v.array(
    v.object({
      table: v.string(),
      current: v.number(),
      converted: v.number(),
      unconverted: v.number()
    })
  ),
  refusalCount: v.number(),
  /** The first refusals; `refusalCount` counts them all. */
  refusals: v.array(refusal),
  castingTimeCount: v.number(),
  /** The first restated casting times; `castingTimeCount` counts them all. */
  castingTimes: v.array(restatedCastingTime),
  keptActivationCount: v.number(),
  /** The first kept activations; `keptActivationCount` counts them all. */
  keptActivations: v.array(keptActivation),
  unmappedDefenseCount: v.number(),
  /** The first unmapped defenses; `unmappedDefenseCount` counts them all. */
  unmappedDefenses: v.array(unmappedDefense),
  removedRuleRecordCount: v.number(),
  /** The first removed rule records; `removedRuleRecordCount` counts them all. */
  removedRuleRecords: v.array(removedRuleRecord),
  removedValueCount: v.number(),
  /** The first removed values; `removedValueCount` counts them all. */
  removedValues: v.array(removedValue)
})

const MAX_REPORTED_REFUSALS = 100
const MAX_REPORTED_CHANGES = 1000

/** One page of one store, or one step of a row: plans each row, and writes its conversion when `write` is set. */
export const page = internalMutation({
  args: () => ({
    store: v.number(),
    at: pagePosition,
    write: v.boolean(),
    defenseTypes: v.array(defenseType)
  }),
  returns: () => pageResult,
  handler: async (ctx, args): Promise<Infer<typeof pageResult>> => {
    const target = stores[args.store]
    if (!target) throw new Error('Unknown path-results store.')
    return target.page({ ...ctx, defenseTypes: args.defenseTypes }, args.at, args.write)
  }
})

/** The damage and condition types of one System at a time: a System document can be large. */
export const defenseTypes = internalQuery({
  args: () => ({ cursor: v.union(v.string(), v.null()) }),
  returns: () =>
    v.object({
      defenseTypes: v.array(defenseType),
      cursor: v.union(v.string(), v.null())
    }),
  handler: async (ctx, { cursor }) => {
    const systems = await ctx.db.query('systems').paginate({ cursor, numItems: 1 })
    return {
      defenseTypes: systems.page.flatMap((system) => {
        const { damageTypes, conditionTypes } = readSystem(system)
        const stored =
          (kind: Infer<typeof defenseType>['kind']) =>
          ({ id, code, label }: { id: string; code: string; label: string }) => ({
            systemId: system.id,
            kind,
            id,
            code,
            label
          })
        return [
          ...damageTypes.map(stored('DAMAGE_TYPE')),
          ...conditionTypes.map(stored('CONDITION_TYPE'))
        ]
      }),
      cursor: systems.isDone ? null : systems.continueCursor
    }
  }
})

const defenseTypesReference = makeFunctionReference<
  'query',
  { cursor: string | null },
  { defenseTypes: Infer<typeof defenseType>[]; cursor: string | null }
>('content/pathResultsMigration:defenseTypes')

async function readDefenseTypes(ctx: ActionCtx) {
  const found: Infer<typeof defenseType>[] = []
  let cursor: string | null = null
  do {
    const page: { defenseTypes: Infer<typeof defenseType>[]; cursor: string | null } =
      await ctx.runQuery(defenseTypesReference, { cursor })
    found.push(...page.defenseTypes)
    cursor = page.cursor
  } while (cursor !== null)
  return found
}

const pageReference = makeFunctionReference<
  'mutation',
  {
    store: number
    at: Infer<typeof pagePosition>
    write: boolean
    defenseTypes: Infer<typeof defenseType>[]
  },
  Infer<typeof pageResult>
>('content/pathResultsMigration:page')

async function pass(ctx: ActionCtx, write: boolean, defenseTypes: Infer<typeof defenseType>[]) {
  const result: Omit<Infer<typeof report>, 'written'> = {
    stores: [],
    refusalCount: 0,
    refusals: [],
    castingTimeCount: 0,
    castingTimes: [],
    keptActivationCount: 0,
    keptActivations: [],
    unmappedDefenseCount: 0,
    unmappedDefenses: [],
    removedRuleRecordCount: 0,
    removedRuleRecords: [],
    removedValueCount: 0,
    removedValues: []
  }
  for (const [index, { table }] of stores.entries()) {
    const count = { table, current: 0, converted: 0, unconverted: 0 }
    let at: Infer<typeof pagePosition> | null = { cursor: null, step: 0, converted: false }
    while (at) {
      const rows: Infer<typeof pageResult> = await ctx.runMutation(pageReference, {
        store: index,
        at,
        write,
        defenseTypes
      })
      count.current += rows.current
      count.converted += rows.converted
      count.unconverted += rows.unconverted
      result.refusalCount += rows.refusals.length
      result.refusals.push(
        ...rows.refusals.slice(0, MAX_REPORTED_REFUSALS - result.refusals.length)
      )
      result.castingTimeCount += rows.castingTimes.length
      result.castingTimes.push(
        ...rows.castingTimes.slice(0, MAX_REPORTED_CHANGES - result.castingTimes.length)
      )
      result.keptActivationCount += rows.keptActivations.length
      result.keptActivations.push(
        ...rows.keptActivations.slice(0, MAX_REPORTED_CHANGES - result.keptActivations.length)
      )
      result.unmappedDefenseCount += rows.unmappedDefenses.length
      result.unmappedDefenses.push(
        ...rows.unmappedDefenses.slice(0, MAX_REPORTED_CHANGES - result.unmappedDefenses.length)
      )
      result.removedRuleRecordCount += rows.removedRuleRecords.length
      result.removedRuleRecords.push(
        ...rows.removedRuleRecords.slice(0, MAX_REPORTED_CHANGES - result.removedRuleRecords.length)
      )
      result.removedValueCount += rows.removedValues.length
      result.removedValues.push(
        ...rows.removedValues.slice(0, MAX_REPORTED_CHANGES - result.removedValues.length)
      )
      at = rows.next
    }
    result.stores.push(count)
  }
  return result
}

/**
 * CLI-only. `dryRun` reports what a run would do and writes nothing. A real run makes the same
 * pass first and stops there when any row is refused, so it writes nothing while a row is refused.
 * The counts are those of the reading pass: what was converted when `written` is true.
 */
export const run = internalAction({
  args: { dryRun: v.boolean() },
  returns: report,
  handler: async (ctx, { dryRun }): Promise<Infer<typeof report>> => {
    const defenseTypes = await readDefenseTypes(ctx)
    const planned = await pass(ctx, false, defenseTypes)
    if (dryRun || planned.refusalCount > 0) return { ...planned, written: false }
    await pass(ctx, true, defenseTypes)
    return { ...planned, written: true }
  }
})

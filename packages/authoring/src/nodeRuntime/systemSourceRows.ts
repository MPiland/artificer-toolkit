import type { AuthoredSourceRoots } from '@artificer-toolkit/schema/api/nodeRuntimeSources'
import {
  isTurnBasicActionEffect,
  type BasicActionTimingDto
} from '@artificer-toolkit/schema/shared/basicActions'
import type { SystemAuthoredDto } from '@artificer-toolkit/schema/vocabulary/system'
import { SPELLCASTING_ABILITY_REFERENCE } from '@artificer-toolkit/shared/core'
import type { NodeRuntimeQueryRow, NodeRuntimeSourceReader } from './nodeRuntimeSourceContract.js'
import type { NodeRuntimeSourceTable } from './nodeRuntimeSourceManifest.js'
import { authoredSourceRootsForRead } from './authoredSourceFacts.js'

/**
 * The code-owned policy vocabulary of the System (rules-runtime `systemCoreCodeRegistry`). The
 * caller supplies it, so this package never depends on rules-runtime.
 */
export type NodeRuntimePolicyVocabulary = Readonly<
  Record<
    | 'rollInfluence'
    | 'rollMode'
    | 'spellSlotPool'
    | 'effectConsumeEvent'
    | 'effectEndEvent'
    | 'actionTrait'
    | 'size',
    readonly { code: string; label: string; description?: string }[]
  >
>

/**
 * The resolver tables whose row ids are System core codes. Authored data names these codes directly,
 * so ingress refuses an unknown one rather than letting node-map normalization clear it.
 */
export const systemCoreCodeTables = [
  'abilities',
  'ability_modifier_references',
  'roll_influences',
  'roll_modes',
  'spell_slot_pools',
  'effect_consume_events',
  'effect_end_events',
  'action_traits',
  'sizes'
] as const satisfies readonly NodeRuntimeSourceTable[]

const policyRows = (entries: NodeRuntimePolicyVocabulary['rollMode']) =>
  entries.map(({ code, label, description }) => ({
    id: code,
    label,
    description: description ?? null
  }))

/** The System vocabulary behind each resolver source table that the System, not a root, owns. */
export function systemCoreCodeRows(
  system: SystemAuthoredDto,
  coreCodes: NodeRuntimePolicyVocabulary
): Readonly<Record<string, readonly NodeRuntimeQueryRow[]>> {
  // Ability codes key authored ability scores and references; the System record owns their labels.
  const abilities = system.abilities.map(({ code, label, description, short }) => ({
    id: code,
    label,
    description: description ?? null,
    short: short ?? null
  }))
  return {
    abilities,
    ability_modifier_references: [
      ...abilities,
      {
        id: SPELLCASTING_ABILITY_REFERENCE,
        label: 'Spellcasting',
        description: 'The spellcasting ability of the effect source.'
      }
    ],
    roll_influences: policyRows(coreCodes.rollInfluence),
    roll_modes: policyRows(coreCodes.rollMode),
    spell_slot_pools: policyRows(coreCodes.spellSlotPool),
    effect_consume_events: policyRows(coreCodes.effectConsumeEvent),
    effect_end_events: policyRows(coreCodes.effectEndEvent),
    action_traits: policyRows(coreCodes.actionTrait),
    sizes: policyRows(coreCodes.size),
    ability_definitions: system.abilities,
    alignments: system.alignments,
    challenge_rating_xp: system.challengeRatings.flatMap(({ id, xpChoices }) =>
      xpChoices.map((xp) => ({
        challenge_rating_id: id,
        id: String(xp),
        label: xp.toLocaleString('en-US')
      }))
    ),
    challenge_ratings: system.challengeRatings,
    condition_types: system.conditionTypes,
    creature_types: system.creatureTypes,
    currencies: system.currencies,
    damage_types: system.damageTypes,
    heritages: system.heritages,
    languages: system.languages,
    magic_schools: system.magicSchools,
    passives: system.passives,
    rarities: system.rarities,
    senses: system.senses,
    skills: system.skills,
    speeds: system.speeds
  }
}

/** Authored-root rows in the order every option list shows them. */
export function sortAuthoredSourceRows(rows: NodeRuntimeQueryRow[]): NodeRuntimeQueryRow[] {
  return rows.sort(
    (left, right) =>
      String(left.label ?? '').localeCompare(String(right.label ?? '')) ||
      String(left.id ?? '').localeCompare(String(right.id ?? '')) ||
      JSON.stringify(left).localeCompare(JSON.stringify(right))
  )
}

/**
 * The one resolver source reader: System vocabulary and the System's basic actions come from the
 * System, every other table from the authored roots. Callers (the Convex reader, the web test
 * harness) supply only where those rows are stored.
 */
export function createNodeRuntimeSourceReader({
  readAuthoredRows,
  readBasicActions,
  system,
  coreCodes
}: {
  /**
   * Rows of `table` from at least the `roots` named, holding at least `columns`; the executor
   * applies the exact predicate.
   */
  readAuthoredRows: (
    table: NodeRuntimeSourceTable,
    roots: AuthoredSourceRoots,
    columns: readonly string[]
  ) => readonly NodeRuntimeQueryRow[] | Promise<readonly NodeRuntimeQueryRow[]>
  /** The published basic actions; an author may name those taken on a turn (Dash, Hide). */
  readBasicActions: () => Promise<
    readonly { id: string; label: string; document: BasicActionTimingDto }[]
  >
  system: SystemAuthoredDto
  coreCodes: NodeRuntimePolicyVocabulary
}): NodeRuntimeSourceReader {
  const systemId = system.id.toLowerCase()
  const vocabulary = systemCoreCodeRows(system, coreCodes)
  // Nested feature maps share this read for the life of one reader.
  let basicActions: Promise<NodeRuntimeQueryRow[]> | undefined

  return async (table, columns, where, scopeSystemId) => {
    if (scopeSystemId?.toLowerCase() !== systemId) throw new Error('Authoring System mismatch.')
    const rows =
      table === 'basic_actions'
        ? await (basicActions ??= readBasicActions().then((rows) =>
            sortAuthoredSourceRows(
              rows
                .filter(({ document }) => document.effects.some(isTurnBasicActionEffect))
                .map(({ id, label }) => ({ id, label }))
            )
          ))
        : (vocabulary[table] ??
          (await readAuthoredRows(table, authoredSourceRootsForRead(table, where), columns)))
    // The shared executor applies the validated predicate; this reader only supplies trusted facts.
    return rows.map((row) =>
      Object.fromEntries(columns.map((column) => [column, row[column] ?? null]))
    )
  }
}

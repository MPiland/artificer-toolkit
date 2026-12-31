import { makeFunctionReference } from 'convex/server'
import type { JsonValue } from '@artificer-toolkit/schema/projections/identity'
import { castingTimeDtoSchema } from '@artificer-toolkit/schema/subjects/castingTime'
import { castingActivation } from '@artificer-toolkit/shared/compilers'
import type { MutationCtx, QueryCtx } from '../../convex/_generated/server'

const FORMER_LIST_KEY: Record<string, string> = {
  FIXED: 'resultBlock',
  CHOICE: 'options',
  ROLL_TABLE: 'rows',
  HIT_POINT_TIERS: 'rows'
}

type JsonRecord = { [key: string]: JsonValue }

const isRecord = (value: JsonValue): value is JsonRecord =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** `value` with every repeat offer that names a split path naming each of its pieces. */
function withPieceIds(value: JsonValue, pieceIds: Map<JsonValue, JsonValue[]>): JsonValue {
  if (Array.isArray(value)) return value.map((child) => withPieceIds(child, pieceIds))
  if (!isRecord(value)) return value
  return Object.fromEntries(
    Object.entries(value).map(([key, child]) => [
      key,
      key === 'pathIds' && Array.isArray(child)
        ? child.flatMap((id) => pieceIds.get(id) ?? [id])
        : withPieceIds(child, pieceIds)
    ])
  )
}

/**
 * A stored value with every FIXED path of several blocks written as one path per block, which is
 * how an author wrote such a path before repeated paths were merged (ADR 0043, slice 4b). A later
 * block's path takes that block's id, and a repeat offer that named the path names every piece. A
 * test proves its fixture by converting it back.
 */
export function repeatedPathShape(value: JsonValue): JsonValue {
  if (Array.isArray(value)) return value.map(repeatedPathShape)
  if (!isRecord(value)) return value
  const record = Object.fromEntries(
    Object.entries(value).map(([key, child]) => [key, repeatedPathShape(child)])
  )
  if (!isRecord(record.invocation ?? null) || !Array.isArray(record.paths)) return record
  const pieceIds = new Map<JsonValue, JsonValue[]>()
  const paths = record.paths.flatMap((path) => {
    if (!isRecord(path) || path.selectionKind !== 'FIXED' || !Array.isArray(path.results))
      return [path]
    const blocks = path.results.filter(isRecord)
    if (blocks.length < 2) return [path]
    const ids = blocks.map((block, index) => (index === 0 ? path.id! : block.id!))
    pieceIds.set(path.id!, ids)
    return blocks.map((block, index) => ({ ...path, id: ids[index]!, results: [block] }))
  })
  return { ...record, paths: withPieceIds(paths, pieceIds) }
}

/**
 * A stored value put back in the path shape it had before ADR 0043, which the product can no longer
 * write. Every result list held one block then, so a FIXED path of several blocks was that many
 * paths. A test proves its fixture by converting it back.
 */
export function formerPathShape(value: JsonValue): JsonValue {
  return formerResultLists(repeatedPathShape(value))
}

function formerResultLists(value: JsonValue): JsonValue {
  if (Array.isArray(value)) return value.map(formerResultLists)
  if (typeof value !== 'object' || value === null) return value
  const listKey =
    typeof value.selectionKind === 'string' ? FORMER_LIST_KEY[value.selectionKind] : undefined
  return Object.fromEntries(
    Object.entries(value).map(([key, child]) => {
      if (key === 'resultBlocks' && Array.isArray(child))
        return ['resultBlock', formerResultLists(child[0]!)]
      if (key === 'results' && listKey && Array.isArray(child))
        return [
          listKey,
          listKey === 'resultBlock' ? formerResultLists(child[0]!) : formerResultLists(child)
        ]
      return [key, formerResultLists(child)]
    })
  )
}

const STATED_IN_ROUNDS = new Set<JsonValue>(['ACTION', 'BONUS_ACTION', 'REACTION'])

/**
 * A stored value with every spell as it was stored before a spell stated its casting time once
 * (ADR 0044): a casting time of an action, bonus action or reaction is one round, and every casting
 * effect states the activation it now inherits. A test proves its fixture by converting it back.
 */
export function formerCastingTimeShape(value: JsonValue): JsonValue {
  if (Array.isArray(value)) return value.map(formerCastingTimeShape)
  if (!isRecord(value)) return value
  const record = Object.fromEntries(
    Object.entries(value).map(([key, child]) => [key, formerCastingTimeShape(child)])
  )
  const castingTime = castingTimeDtoSchema.safeParse(record.castingTime)
  if (!castingTime.success) return record
  const activation = { ...castingActivation(castingTime.data) }
  return {
    ...record,
    ...(Array.isArray(record.effects) && {
      effects: record.effects.map((effect) =>
        isRecord(effect) &&
        isRecord(effect.invocation) &&
        typeof effect.invocation.kind === 'string' &&
        effect.invocation.kind !== 'PASSIVE' &&
        effect.invocation.activation === undefined
          ? { ...effect, invocation: { ...effect.invocation, activation } }
          : effect
      )
    }),
    ...(STATED_IN_ROUNDS.has(castingTime.data.unit) && {
      castingTime: { unit: 'ROUND', amount: 1 }
    })
  }
}

/**
 * `value` with each stat block's damage defenses in the four lists it had before D245: plain ones by
 * kind, and those limited to some attacks in `qualifiedDamageDefenses`.
 */
export function formerDamageDefenseShape(value: JsonValue): JsonValue {
  if (Array.isArray(value)) return value.map(formerDamageDefenseShape)
  if (!isRecord(value)) return value
  const { damageDefenses, ...rest } = Object.fromEntries(
    Object.entries(value).map(([key, child]) => [key, formerDamageDefenseShape(child)])
  )
  if (!Array.isArray(damageDefenses)) return rest
  const isLimited = (defense: JsonValue) => isRecord(defense) && defense.bypassedBy !== undefined
  const plain = (kind: string) =>
    damageDefenses.flatMap((defense) =>
      isRecord(defense) && defense.kind === kind && !isLimited(defense)
        ? (defense.damageTypeIds as string[])
        : []
    )
  return {
    ...rest,
    damageVulnerabilities: plain('VULNERABILITY'),
    damageResistances: plain('RESISTANCE'),
    damageImmunities: plain('IMMUNITY'),
    qualifiedDamageDefenses: damageDefenses.filter(isLimited)
  }
}

interface PathResultsPage {
  current: number
  converted: number
  unconverted: number
  refusals: { table: string; id: string; reason: string }[]
  castingTimes: {
    table: string
    id: string
    label: string
    rounds: number
    castingTime: string
    reason: string
  }[]
  keptActivations: {
    table: string
    id: string
    label: string
    effect: number
    activation: string
    castingTime: string
  }[]
  unmappedDefenses: { table: string; id: string; label: string; kind: string; text: string }[]
  cursor: string | null
}

interface PathResultsReport {
  written: boolean
  stores: { table: string; current: number; converted: number; unconverted: number }[]
  refusalCount: number
  refusals: PathResultsPage['refusals']
  castingTimeCount: number
  castingTimes: PathResultsPage['castingTimes']
  keptActivationCount: number
  keptActivations: PathResultsPage['keptActivations']
  unmappedDefenseCount: number
  unmappedDefenses: PathResultsPage['unmappedDefenses']
}

export const runPathResultsMigration = makeFunctionReference<
  'action',
  { dryRun: boolean },
  PathResultsReport
>('content/pathResultsMigration:run')

export const pathResultsMigrationPage = makeFunctionReference<
  'mutation',
  {
    store: number
    cursor: string | null
    write: boolean
    damageTypes: { systemId: string; id: string; code: string; label: string }[]
  },
  PathResultsPage
>('content/pathResultsMigration:page')

/** The stores a report converted rows in, with how many. */
export function convertedCounts(report: PathResultsReport) {
  return Object.fromEntries(
    report.stores
      .filter((store) => store.converted > 0)
      .map((store) => [store.table, store.converted])
  )
}

export async function publishedRootAndVersion(ctx: QueryCtx | MutationCtx, subjectId: string) {
  const root = await ctx.db
    .query('authoredRoots')
    .withIndex('by_publicId', (query) => query.eq('id', subjectId))
    .unique()
  const version = root && (await ctx.db.get(root.currentVersionId))
  if (!root || !version) throw new Error('Missing published fixture.')
  return { root, version }
}

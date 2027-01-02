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

const DEFENSE_KINDS: Record<string, string> = {
  DAMAGE_VULNERABILITY: 'VULNERABILITY',
  DAMAGE_RESISTANCE: 'RESISTANCE',
  DAMAGE_IMMUNITY: 'IMMUNITY'
}

/** The list entries the modifiers of a stat block's defenses were, or null when one is another. */
function listedDefenses(grants: JsonValue | undefined) {
  const modifiers = isRecord(grants ?? null) ? (grants as JsonRecord).modifiers : undefined
  if (!Array.isArray(modifiers) || modifiers.length === 0) return null
  const damageDefenses: JsonRecord[] = []
  const conditionImmunities: JsonValue[] = []
  for (const modifier of modifiers) {
    if (!isRecord(modifier) || !isRecord(modifier.payload ?? null)) return null
    const payload = modifier.payload as JsonRecord
    const kind = DEFENSE_KINDS[String(modifier.valueDomainCode)]
    // The one restriction a list could hold: the attack traits that bypass the defense.
    const traits = /"traits":(\[[^\]]*\])/.exec(JSON.stringify(modifier.restrictions ?? null))?.[1]
    if (kind)
      damageDefenses.push({
        kind,
        damageTypeIds: payload.damageTypeIds!,
        ...(traits && { bypassedBy: JSON.parse(traits) as JsonValue })
      })
    else if (modifier.valueDomainCode === 'CONDITION_IMMUNITY' && !modifier.restrictions)
      conditionImmunities.push(...(payload.conditionTypeIds as JsonValue[]))
    else return null
  }
  return { damageDefenses, conditionImmunities }
}

/**
 * `value` with each stat block's defenses in the lists it had before they were modifiers (D245): a
 * Creature's from its undescribed feature that grants nothing else, a conjured creature's from its
 * `grants`. `FOUR_LISTS` is the older shape: plain damage defenses by kind, and those limited to
 * some attacks in `qualifiedDamageDefenses`.
 */
export function formerDefenseShape(
  value: JsonValue,
  shape: 'ONE_LIST' | 'FOUR_LISTS' = 'FOUR_LISTS'
): JsonValue {
  if (Array.isArray(value)) return value.map((item) => formerDefenseShape(item, shape))
  if (!isRecord(value)) return value
  const record = Object.fromEntries(
    Object.entries(value).map(([key, child]) => [key, formerDefenseShape(child, shape)])
  )
  const { statBlock, ...rest } = record
  if (isRecord(statBlock ?? null)) {
    const { grants, ...block } = statBlock as JsonRecord
    const listed = listedDefenses(grants)
    return listed ? { ...rest, statBlock: { ...block, ...formerLists(listed, shape) } } : record
  }
  if (!Array.isArray(record.features) || !isRecord(record.abilityScores ?? null)) return record
  const isDefenses = (feature: JsonValue) =>
    isRecord(feature) && feature.description === '' && listedDefenses(feature.grants) !== null
  const held = record.features.find(isDefenses)
  return {
    ...record,
    features: record.features.filter((feature) => !isDefenses(feature)),
    ...formerLists(
      listedDefenses(isRecord(held ?? null) ? (held as JsonRecord).grants : undefined) ?? {
        damageDefenses: [],
        conditionImmunities: []
      },
      shape
    )
  }
}

function formerLists(
  { damageDefenses, conditionImmunities }: NonNullable<ReturnType<typeof listedDefenses>>,
  shape: 'ONE_LIST' | 'FOUR_LISTS'
): JsonRecord {
  if (shape === 'ONE_LIST') return { damageDefenses, conditionImmunities }
  const plain = (kind: string) =>
    damageDefenses.flatMap((defense) =>
      defense.kind === kind && !defense.bypassedBy ? (defense.damageTypeIds as string[]) : []
    )
  return {
    damageVulnerabilities: plain('VULNERABILITY'),
    damageResistances: plain('RESISTANCE'),
    damageImmunities: plain('IMMUNITY'),
    qualifiedDamageDefenses: damageDefenses.filter((defense) => defense.bypassedBy),
    conditionImmunities
  }
}

export interface PathResultsPosition {
  cursor: string | null
  step: number
  converted: boolean
}

export const PATH_RESULTS_START: PathResultsPosition = { cursor: null, step: 0, converted: false }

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
  removedRuleRecords: { table: string; id: string; label: string; kind: string; text: string }[]
  removedValues: { table: string; id: string; label: string; kind: string; text: string }[]
  next: PathResultsPosition | null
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
  removedRuleRecordCount: number
  removedRuleRecords: PathResultsPage['removedRuleRecords']
  removedValueCount: number
  removedValues: PathResultsPage['removedValues']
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
    at: PathResultsPosition
    write: boolean
    defenseTypes: {
      systemId: string
      kind: 'DAMAGE_TYPE' | 'CONDITION_TYPE'
      id: string
      code: string
      label: string
    }[]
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

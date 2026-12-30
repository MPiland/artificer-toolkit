import { makeFunctionReference } from 'convex/server'
import type { JsonValue } from '@artificer-toolkit/schema/projections/identity'
import type { MutationCtx, QueryCtx } from '../../convex/_generated/server'

const FORMER_LIST_KEY: Record<string, string> = {
  FIXED: 'resultBlock',
  CHOICE: 'options',
  ROLL_TABLE: 'rows',
  HIT_POINT_TIERS: 'rows'
}

/**
 * A stored value put back in the path shape it had before ADR 0043, which the product can no longer
 * write. Every result list held one block then. A test proves its fixture by converting it back.
 */
export function formerPathShape(value: JsonValue): JsonValue {
  if (Array.isArray(value)) return value.map(formerPathShape)
  if (typeof value !== 'object' || value === null) return value
  const listKey =
    typeof value.selectionKind === 'string' ? FORMER_LIST_KEY[value.selectionKind] : undefined
  return Object.fromEntries(
    Object.entries(value).map(([key, child]) => {
      if (key === 'resultBlocks' && Array.isArray(child))
        return ['resultBlock', formerPathShape(child[0]!)]
      if (key === 'results' && listKey && Array.isArray(child))
        return [
          listKey,
          listKey === 'resultBlock' ? formerPathShape(child[0]!) : formerPathShape(child)
        ]
      return [key, formerPathShape(child)]
    })
  )
}

interface PathResultsPage {
  current: number
  converted: number
  unconverted: number
  refusals: { table: string; id: string; reason: string }[]
  cursor: string | null
}

interface PathResultsReport {
  written: boolean
  stores: { table: string; current: number; converted: number; unconverted: number }[]
  refusalCount: number
  refusals: PathResultsPage['refusals']
}

export const runPathResultsMigration = makeFunctionReference<
  'action',
  { dryRun: boolean },
  PathResultsReport
>('content/pathResultsMigration:run')

export const pathResultsMigrationPage = makeFunctionReference<
  'mutation',
  { store: number; cursor: string | null; write: boolean },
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

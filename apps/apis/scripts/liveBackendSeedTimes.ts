// Prints the slowest calls of each function the last seed made, in the backend's own user time: what
// Convex counts against the 1 s limit of a query or mutation. Recorded, not gated (D210): host load
// moves it. The corpus budgets in apps/apis/convex/content/importCost.test.ts are the gate.
//   yarn exec tsx apps/apis/scripts/liveBackendSeedTimes.ts [--container=<name>]
import {
  assertConvexInstance,
  generateAdminKey,
  localConvex
} from '../../../scripts/convexSelfHosted.mjs'

type LogEntry = {
  kind: string
  identifier: string
  udfType: string
  executionId: string
  parentExecutionId: string | null
  userExecutionTime: number
}

const SLOWEST = 5
const container = process.argv.find((argument) => argument.startsWith('--container='))?.slice(12)
await assertConvexInstance(localConvex.url, localConvex.instance)
const adminKey = generateAdminKey(container ?? localConvex.container)

/** One page of the function log, or undefined once it holds nothing newer: the request then waits. */
async function readPage(cursor: number) {
  try {
    const response = await fetch(
      new URL(`/api/stream_function_logs?cursor=${cursor}`, localConvex.url),
      { headers: { Authorization: `Convex ${adminKey}` }, signal: AbortSignal.timeout(5_000) }
    )
    if (!response.ok) throw new Error(`The function log answered ${response.status}.`)
    return (await response.json()) as { entries: LogEntry[]; newCursor: number }
  } catch (error) {
    if (error instanceof DOMException && error.name === 'TimeoutError') return undefined
    throw error
  }
}

const entries: LogEntry[] = []
for (let page = await readPage(0); page?.entries.length; page = await readPage(page.newCursor))
  entries.push(...page.entries.filter(({ kind }) => kind === 'Completion'))

const seed = entries.findLast(({ identifier }) => identifier === 'content/seed:seed')
if (!seed) throw new Error('The function log holds no finished seed.')
const times = new Map<string, number[]>()
for (const entry of entries) {
  if (entry.parentExecutionId !== seed.executionId) continue
  const name = `${entry.udfType} ${entry.identifier}`
  times.set(name, [...(times.get(name) ?? []), Math.round(entry.userExecutionTime * 1000)])
}
// The log keeps only its latest entries, so a long seed's first calls may be missing.
for (const [name, calls] of times)
  console.log(
    `${name}: ${calls.length} logged calls, slowest ${calls
      .toSorted((a, b) => b - a)
      .slice(0, SLOWEST)
      .join(', ')} ms user time`
  )

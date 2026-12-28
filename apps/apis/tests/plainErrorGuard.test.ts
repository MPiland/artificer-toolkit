// @vitest-environment node
import { readFileSync, readdirSync } from 'node:fs'
import { join, posix } from 'node:path'
import { describe, expect, it } from 'vitest'

const convexRoot = join(import.meta.dirname, '../convex')

/**
 * Deployed Convex redacts a plain `Error` thrown from a public function to "Server Error", so a
 * refusal a user can act on must be a `rejectDomain(...)` (a `ConvexError` with a reason and message).
 * This guard scans every module that exports a public function, and the modules they import, for
 * plain `throw new Error(...)` and fails on any not listed below. Each entry says why it stays plain.
 */

/** Whole modules whose plain errors are never a user-facing refusal. */
const PLAIN_MODULES: readonly (readonly [RegExp, string])[] = [
  [/(^|\/)development[^/]*\.ts$/, 'Development fixtures: operator tooling, not a product surface.'],
  [
    /^lib\/operatorAccountLookup\.ts$/,
    'Operator-only lookup for internal mutations: the refusal is read in the dashboard, never by a user.'
  ],
  [/^lib\/receipt[^/]*\.ts$/, 'Receipt ledger storage invariants.'],
  [/^lib\/convexEncounterStore\.ts$/, 'Encounter store adapter invariants.'],
  [/^lib\/accountUsage\.ts$/, 'Account usage counter invariants.'],
  [/^lib\/authUserReads\.ts$/, 'Auth user read bounds.'],
  [/^media\/storage\.ts$/, 'Media storage configuration: an operator fault.'],
  [/^media\/byteTransfer\.ts$/, 'Storage transport fault, retried by the caller.'],
  [/^characters\/receiptCleanup\.ts$/, 'Receipt cleanup integrity.'],
  [
    /^(scenes\/(recipient|live|fog|vision)[^/]*|liveSessions\/room[^/]*|liveSessions\/characterHolds)\.ts$/,
    'Worker hydration and Worker-secret routes: reached by the room, not a user (live-sessions.md).'
  ],
  [/^liveSessions\/tickets\.ts$/, 'Ticket secret configuration and sign-in guard.'],
  [/^contentSnapshots\/access\.ts$/, 'Snapshot token secret configuration.'],
  [
    /^scenes\/definitions\.ts$/,
    'Scene definition batch protocol invariants, driven by the client batcher.'
  ],
  [
    /^campaigns\/playSettings\.ts$/,
    'Re-throws the cause of a compile failure inside a rejection wrapper.'
  ],
  [
    /^encounters\/turnResponseAuthority\.ts$/,
    'Anti-oracle: the response must not reveal why it refused.'
  ],
  [
    /^liveSessions\/authorityGuard\.ts$/,
    'Authority fences read by Worker-secret routes, which answer a generic 409 (the chat and play guards there use rejectDomain).'
  ],
  [/^social\/[^/]*Invalidation\.ts$/, 'Social invalidation scheduler invariants.']
]

/** Message wording that only names a broken stored state or a violated bound. */
const PLAIN_MESSAGES: readonly (readonly [RegExp, string])[] = [
  [/^Unauthenticated$/, 'Sign-in guard: the client routes to sign-in, not a message.'],
  [/^Forbidden$/, 'Superadmin gate; the response must not describe the boundary.'],
  [/^Authenticated user /, 'Auth profile invariant.'],
  [
    /mismatch|do(es)? not match|inconsistent|integrity|invalid\.$|not canonical|orphan|duplicated|out of order/i,
    'A stored-state invariant, not a user action.'
  ],
  [
    /backfill|paginated|pagination|cursor|cannot advance|did not advance|must split/i,
    'Paging and backfill invariants.'
  ],
  [
    /missing or stale|is stale|not materialized|is not migrated/i,
    'A derived or stored record that should exist: an internal fault.'
  ],
  [
    /exceeds? (its|the|safe)|exceeded its|underflow|bounds?\.$|retention limit/i,
    'A system bound, not a user limit.'
  ],
  [/^Stored /, 'Stored-state invariant.'],
  [/^Fixture /, 'Fixture tooling.'],
  [
    /^Published |^Reusable definition|^Canonical |^Catalogue |^Spell catalogue|^Class (parent|family|dependent)|^Race (parent|dependent)|^Equipment (parent|dependent|compilation|authoring)/,
    'Published and catalogue projection invariants.'
  ],
  [/^Only canonical content/, 'Seeding path invariant.'],
  [/^Authoring (System|source)|^Authoring options/, 'Authoring publication invariant.'],
  [
    /^(Processed|Unexpected|Image processing|Map processing|Invalid upload)/,
    'Media pipeline invariants.'
  ],
  [
    /^Sheet command .* is not available yet|after (applying|clamping)/,
    'Sheet command pipeline invariants.'
  ],
  [/^\$\{/, 'Interpolated internal detail.'],
  [
    /^(Retained Equipment Vehicle scope|Departing Character|Reconciled Character|Campaign member (profile|account)|Campaign Vehicle inventory owner|Inventory cleanup metadata|Written Character|Authored image slot|User profile|Account) (is unavailable|is missing|not found)/,
    'A record a workflow just read through its own reference is gone: an internal fault in a background or write path.'
  ],
  [
    /^(Account deletion job has no next step|Running Campaign clock has no open segment|Campaign departure membership identity is required|Campaign content-removal event identity is required|Campaign Vehicle item containers contain a cycle|Draft-only Character has active rule effects|Referenced Character Spell root is missing|Encounter initiative Campaign authority does not match the Run)/,
    'Background step and cleanup invariants.'
  ],
  [
    /^(Acquired (Campaign|Character) Equipment (is|has) |Acquired Equipment compilation has|Assigned Character \$\{)/,
    'Retained Equipment and compilation invariants.'
  ],
  [/^Scene recipient authority changed/, 'Worker hydration race, retried by the room.']
]

function modules(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = posix.join(directory.replaceAll('\\', '/'), entry.name)
    if (entry.isDirectory()) return entry.name === '_generated' ? [] : modules(path)
    return /\.ts$/.test(entry.name) && !/\.(test|generated)\.ts$/.test(entry.name) ? [path] : []
  })
}

function reachableFromPublicFunctions(): string[] {
  const all = new Set(modules(convexRoot))
  const queue = [...all].filter((file) =>
    /^export const \w+ = (query|mutation|action)\(/m.test(readFileSync(file, 'utf8'))
  )
  const seen = new Set(queue)
  for (let file = queue.pop(); file; file = queue.pop()) {
    for (const [, specifier] of readFileSync(file, 'utf8').matchAll(/from '(\.[^']*)'/g)) {
      const base = posix.join(posix.dirname(file), (specifier ?? '').replace(/\.js$/, ''))
      for (const candidate of [`${base}.ts`, `${base}/index.ts`]) {
        if (all.has(candidate) && !seen.has(candidate)) {
          seen.add(candidate)
          queue.push(candidate)
        }
      }
    }
  }
  return [...seen].sort()
}

const PLAIN_THROW =
  /throw new Error\(\s*(?:`((?:[^`\\]|\\.)*)`|'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)")?/g

function plainThrows(file: string): string[] {
  const root = convexRoot.replaceAll('\\', '/')
  const relative = file.slice(root.length + 1)
  if (PLAIN_MODULES.some(([pattern]) => pattern.test(relative))) return []
  return [...readFileSync(file, 'utf8').matchAll(PLAIN_THROW)]
    .map((match) => match[1] ?? match[2] ?? match[3] ?? '<expression>')
    .filter((message) => !PLAIN_MESSAGES.some(([pattern]) => pattern.test(message)))
    .map((message) => `${relative}: ${message}`)
}

describe('plain errors in public Convex function modules', () => {
  it('are limited to the documented internal invariants', () => {
    const files = reachableFromPublicFunctions()
    expect(files.length).toBeGreaterThan(100)
    const offenders = files.flatMap(plainThrows)
    expect(
      offenders,
      'Convert user-facing refusals to rejectDomain(reason, message); add an internal invariant to the allowlist in plainErrorGuard.test.ts with its reason.'
    ).toStrictEqual([])
  })

  it('lists every allowlist entry with a reason', () => {
    for (const [, reason] of [...PLAIN_MODULES, ...PLAIN_MESSAGES])
      expect(reason.length).toBeGreaterThan(10)
  })
})

import { readFile, stat, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

// D85 / ADR 0035 Decision 9 and Amendment 9: live-play cost measured from the V15 run. Inputs are
// what the `v15-workload` proof leaves behind: the native Convex execution log and metadata written
// by scripts/runLocalConvexProof.ps1, and `v15-room-evidence.json` from the driver, which holds the
// room meter's totals around each measured window (the meter is read from the Worker's
// development-only route) and the per-document sizes of what a checkpoint wrote.
// Convex's document limit is binary (1 MiB); the I/O budget is decimal (D209).
const MIB = 1024 * 1024

// Q16 (docs/releases/v0.1.0-decisions.md): 100 Free users, 20 of them hosting four 4-hour
// sessions a month, with 50% headroom against the free allowances.
const SESSIONS_PER_MONTH = 20 * 4
const DAYS_PER_MONTH = 30
const HEADROOM = 1.5
const sessionsPerDay = SESSIONS_PER_MONTH / DAYS_PER_MONTH
// The product owner's session model (2026-10-03, adr-0035-implementation-plan.md, REL-5): a weekly
// 5-hour session, 4 fights of 8 rounds with 5 players and 6 enemies, about 3 hours of combat and so
// about 2 hours out of it. The command count is the plan's estimate for those fights.
const SESSION_MODEL = {
  fights: 4,
  combatCommands: 2_000,
  outOfCombatMinutes: 120,
  sessionHours: 5,
  // The GM and the 5 players of that table; each signed-in client refreshes its own token.
  members: 6
}
// A client's Convex token lasts about 15 minutes (docs/architecture/live-sessions.md, ADR 0035
// Decision 14: each socket re-authenticates every 15 minutes), and a real client refreshes it once
// per lifetime, not per command. The driver refreshes on its own cadence, so its refreshes are
// measured per refresh and charged at this one.
export const TOKEN_LIFETIME_MINUTES = 15
// Save points replace the interval (ADR 0035 Amendment 25): the room saves at a Run's START and
// COMPLETE, so a fight costs one START save and one COMPLETE save, and nothing saves while it is
// played. The driver measures each as its own window (a START per aggregate in its preparation, the
// COMPLETE of every aggregate in the save window), and the saves between a START and the combat
// window (the preparation after START) are read from the log's gap, so a fight's save cost is those
// three per-save costs added. A mid-fight BACKLOG save publishes chat only and lands in the combat
// window with the chat it carries. The save at close follows the last COMPLETE and holds only what
// changed since; it is not measured.
const perSessionFromDaily = (limit) => limit / HEADROOM / sessionsPerDay
const perSessionFromMonthly = (limit) => limit / HEADROOM / SESSIONS_PER_MONTH

export const budgets = {
  // docs/roadmap/tier-research-2026-09-27.md:137-143: 1 GB/month of Convex database I/O, about
  // 683 MB usable with headroom, half to live play: about 341 MB / 80 sessions = 4.3 MB per session.
  // D209: 4.3 MB decimal, strict.
  convexIoBytesPerSession: 4_300_000,
  // Same table: 1M function calls a month, about 667k usable, over 80 sessions.
  convexCallsPerSession: perSessionFromMonthly(1_000_000),
  // ADR 0035 Amendment 9 (Decision 9), Workers Free Durable Objects, per day: 100,000 requests,
  // 13,000 GB-s, 5M rows read and 100,000 rows written; WebSocket messages count 20:1. Divided by
  // the Q16 session rate (80 sessions a month, about 2.7 a day) with the same 50% headroom.
  durableObjectRequestsPerSession: perSessionFromDaily(100_000),
  durableObjectGbSecondsPerSession: perSessionFromDaily(13_000),
  durableObjectRowsReadPerSession: perSessionFromDaily(5_000_000),
  durableObjectRowsWrittenPerSession: perSessionFromDaily(100_000),
  // Convex stores a document of at most 1 MiB; a checkpoint document keeps the same headroom.
  convexDocumentBytes: MIB / HEADROOM
}
const WEBSOCKET_MESSAGES_PER_REQUEST = 20
// A Durable Object bills duration at its 128 MB memory limit.
const DURABLE_OBJECT_GB = 128 / 1024

const root = fileURLToPath(new URL('..', import.meta.url))
const proofDirectory = 'local-validation/local-convex-proofs'

// The dev-only no-op mutations the driver calls to open and close each measured window.
const windowMarkers = {
  open: 'liveSessions/developmentMeasurement:openWindow',
  close: 'liveSessions/developmentMeasurement:closeWindow'
}
// The windows in the order the driver measures them; `start` is one marker pair per aggregate.
// `postStart` is not bracketed: it is what ran between a START window's close and the next marker
// (the GM's turn advances, actor edits and token bindings before combat), whose saves are real cost.
const windowNames = ['start', 'postStart', 'combat', 'save', 'outOfCombat']

// Convex functions the room and its Worker routes call, by what they are for. The Worker reaches
// Convex through private HTTP routes (packages/schema/src/api/liveSessionRoutePaths.ts), which log as
// their own HttpAction calls: each route is classed with the function it runs, which carries the I/O.
const classes = {
  checkpointIngestion: new Set([
    'POST /live-sessions/checkpoint',
    'POST /live-sessions/chat-checkpoint',
    'liveSessions/checkpoint:publish',
    'liveSessions/checkpoint:publishChat'
  ]),
  authRefresh: new Set([
    'POST /live-sessions/room-authorization',
    'POST /live-sessions/room-scene-capture',
    'POST /live-sessions/capture',
    'liveSessions/roomAuthorization:read',
    'liveSessions/transientCapture:capture',
    'liveSessions/transientCapture:roomScene'
  ]),
  lifecycle: new Set([
    'POST /live-sessions/bootstrap',
    'POST /live-sessions/activate',
    'POST /live-sessions/recover-storage',
    'POST /live-sessions/begin-drain',
    'POST /live-sessions/release',
    'POST /live-sessions/present',
    'POST /live-sessions/room-inputs',
    'liveSessions/bootstrap:bootstrap',
    'liveSessions/state:activate',
    'liveSessions/authority:recoverStorage',
    'liveSessions/authority:beginDrain',
    'liveSessions/authority:release',
    'liveSessions/roomInputs:read',
    'scenes/presentations:setFromRoom'
  ])
}
const livePlayClasses = Object.keys(classes)
// Better Auth's HTTP routes and the component adapter functions they call (each adapter call in the
// log has its `/api/auth/*` route as parent).
const authHttp = /^((GET|POST) \/api\/auth\/|adapter:)/
// Jobs that run whether or not anyone plays: the crons in apps/apis/convex/crons.ts, and the
// scheduler chains that reschedule themselves (campaigns/deletionJobs.ts watchdog every 60 s) or run
// after an upload or deletion (media/assets.ts). They are not play cost, so no per-session total
// counts them.
const background = new Set([
  'notifications/delivery:dispatch',
  'contentSnapshots/actions:deleteSupersededObjects',
  'contentSnapshots/heads:recoverExpiredBuilds',
  'campaigns/deletionJobs:watchdog',
  'media/assets:deleteObjects',
  'media/assets:expireOperation',
  'media/assets:cleanup',
  'media/assets:cleanupRaw',
  'media/avatarActions:deleteObjectBytes',
  'lib:deleteR2Object',
  'lib:deleteMetadata'
])
// What may reach Convex while a window is measured: the room's checkpoints and authorization
// refresh, the sign-in token refresh the driver and the browsers make, and background jobs. No
// command does.
const toleratedClasses = new Set(['checkpointIngestion', 'authRefresh', 'authHttp', 'background'])
export const classOf = (identifier) =>
  authHttp.test(identifier)
    ? 'authHttp'
    : background.has(identifier)
      ? 'background'
      : (livePlayClasses.find((name) => classes[name].has(identifier)) ?? 'other')

const isMarker = (execution) => Object.values(windowMarkers).includes(execution.identifier)
const isSuccessful = (execution, identifier) =>
  execution.identifier === identifier && execution.error == null
const databaseIo = (execution) =>
  execution.usageStats.databaseIoReadBytes + execution.usageStats.databaseIoWriteBytes

const sum = (rows, pick) => rows.reduce((total, row) => total + pick(row), 0)
const billedRequests = (requests) =>
  requests.HTTP +
  requests.ALARM +
  Math.ceil(requests.WEBSOCKET_MESSAGE / WEBSOCKET_MESSAGES_PER_REQUEST)

function tally(executions) {
  const byFunction = {}
  const byClass = {}
  for (const execution of executions) {
    for (const [table, key] of [
      [byFunction, execution.identifier],
      [byClass, classOf(execution.identifier)]
    ]) {
      const row = (table[key] ??= { calls: 0, ioBytes: 0 })
      row.calls += 1
      row.ioBytes += databaseIo(execution)
    }
  }
  return { byFunction, byClass }
}

/**
 * The executions between each pair of window markers, by log order alone: the container's clock is
 * not the host's. The driver opens and closes one start window around each aggregate's START (the
 * aggregates prepare one after the other), then the combat window, the save window (every Run's
 * COMPLETE, the save that holds what combat left) and the out-of-combat window. The start windows
 * are returned as one. The post-START window is what the log holds from each start window's close to
 * the next marker, which is where the aggregate's preparation after START saves.
 */
export function measuredWindows(executions, starts, failures) {
  const marks = executions.flatMap((execution, index) =>
    isMarker(execution) && execution.error == null ? [{ index, marker: execution.identifier }] : []
  )
  const order = [...Array.from({ length: starts }, () => 'start'), 'combat', 'save', 'outOfCombat']
  const expected = order.flatMap(() => [windowMarkers.open, windowMarkers.close])
  if (marks.length !== expected.length || marks.some(({ marker }, i) => marker !== expected[i])) {
    failures.push(
      `Expected ${expected.length} window markers (open, close for each of ${order.join(', ')}); the native log holds ${marks.length}.`
    )
    return null
  }
  const windows = order.map((name, i) => ({
    name,
    executions: executions.slice(marks[2 * i].index + 1, marks[2 * i + 1].index)
  }))
  // Each START window's close to the next marker's open: no marker brackets it.
  const postStart = Array.from({ length: starts }, (_, i) =>
    executions.slice(marks[2 * i + 1].index + 1, marks[2 * i + 2].index)
  ).flat()
  return windowNames.map((name) => ({
    name,
    executions:
      name === 'postStart'
        ? postStart
        : windows.filter((window) => window.name === name).flatMap(({ executions }) => executions)
  }))
}

/**
 * What reached Convex inside one window, and whether anything but tolerated traffic did. The window's
 * `calls` and `ioBytes` leave out background jobs, which `byClass` still lists.
 */
export function auditWindow({ name, executions }, strict, failures) {
  const { byFunction, byClass } = tally(executions)
  const untolerated = executions.filter(
    (execution) => !toleratedClasses.has(classOf(execution.identifier))
  )
  const failed = executions.filter((execution) => execution.error != null)
  if (strict && untolerated.length > 0)
    failures.push(
      `${name}: ${untolerated.length} Convex calls reached Convex during the window besides checkpoints, authorization refresh, sign-in and background jobs: ${[...new Set(untolerated.map((execution) => execution.identifier))].join(', ')}.`
    )
  if (failed.length > 0)
    failures.push(
      `${name}: ${failed.length} failed executions inside the window: ${[...new Set(failed.map((execution) => execution.identifier))].join(', ')}.`
    )
  // Sign-in token refreshes follow the driver's cadence, not the window's commands or minutes, so a
  // window's cost leaves them out; the estimate charges them per member (`tokenRefreshCost`).
  const play = executions.filter(
    (execution) => !['background', 'authHttp'].includes(classOf(execution.identifier))
  )
  return {
    name,
    calls: play.length,
    ioBytes: sum(play, databaseIo),
    byClass,
    byFunction,
    unToleratedCalls: untolerated.length
  }
}

/**
 * The measured cost of one sign-in token refresh: the Better Auth route calls in the executions
 * (each a refresh round trip) and the route plus adapter calls under them, averaged per route call.
 */
export function tokenRefreshCost(executions) {
  const auth = executions.filter((execution) => classOf(execution.identifier) === 'authHttp')
  const refreshes = auth.filter((execution) => /^(GET|POST) /.test(execution.identifier)).length
  return {
    refreshes,
    convexCalls: refreshes === 0 ? 0 : auth.length / refreshes,
    convexIoBytes: refreshes === 0 ? 0 : sum(auth, databaseIo) / refreshes
  }
}

const ioBytes = (counters) => (counters?.bytesRead ?? 0) + (counters?.bytesWritten ?? 0)

/** One room's totals between two meter reads, as the Worker's cumulative counters differ. */
function diffTotals(before, after) {
  const checkpoints = {}
  for (const [reason, row] of Object.entries(after.checkpoints)) {
    const prior = before.checkpoints[reason]
    checkpoints[reason] = {
      count: row.count - (prior?.count ?? 0),
      requests: row.requests - (prior?.requests ?? 0),
      payloadBytes: row.payloadBytes - (prior?.payloadBytes ?? 0),
      wallMs: row.wallMs - (prior?.wallMs ?? 0),
      convexIoBytes: ioBytes(row.convex) - ioBytes(prior?.convex),
      // Read plus written bytes by checkpoint section (A35-S10a).
      sectionIoBytes: Object.fromEntries(
        Object.entries(row.convex.sections).map(([section, counters]) => [
          section,
          ioBytes(counters) - ioBytes(prior?.convex.sections[section])
        ])
      )
    }
  }
  return {
    requests: Object.fromEntries(
      Object.entries(after.requests).map(([kind, count]) => [kind, count - before.requests[kind]])
    ),
    rowsRead: after.sql.rowsRead - before.sql.rowsRead,
    rowsWritten: after.sql.rowsWritten - before.sql.rowsWritten,
    commands: after.commands.count - before.commands.count,
    commandWallMs: after.commands.wallMs - before.commands.wallMs,
    frames:
      sum(Object.values(after.framesByType), (n) => n) -
      sum(Object.values(before.framesByType), (n) => n),
    checkpoints
  }
}

/** The meter's change over one window, summed over the rooms the driver read. */
function windowMeter(meters, label, failures) {
  const deltas = Object.entries(meters.before).map(([aggregate, { meter: before }]) => {
    const after = meters.after[aggregate].meter
    if (after.released.length !== before.released.length)
      failures.push(`${label}: the ${aggregate} room released its epoch inside the window.`)
    return diffTotals(before.current, after.current)
  })
  const checkpoints = {}
  for (const delta of deltas)
    for (const [reason, row] of Object.entries(delta.checkpoints)) {
      const total = (checkpoints[reason] ??= {
        count: 0,
        requests: 0,
        payloadBytes: 0,
        wallMs: 0,
        convexIoBytes: 0,
        sectionIoBytes: {}
      })
      for (const key of ['count', 'requests', 'payloadBytes', 'wallMs', 'convexIoBytes'])
        total[key] += row[key]
      for (const [section, bytes] of Object.entries(row.sectionIoBytes))
        total.sectionIoBytes[section] = (total.sectionIoBytes[section] ?? 0) + bytes
    }
  const requests = { HTTP: 0, ALARM: 0, WEBSOCKET_MESSAGE: 0 }
  for (const delta of deltas)
    for (const kind of Object.keys(requests)) requests[kind] += delta.requests[kind]
  const total = {
    requests,
    requestsBilled: billedRequests(requests),
    rowsRead: sum(deltas, (delta) => delta.rowsRead),
    rowsWritten: sum(deltas, (delta) => delta.rowsWritten),
    commands: sum(deltas, (delta) => delta.commands),
    commandWallMs: sum(deltas, (delta) => delta.commandWallMs),
    frames: sum(deltas, (delta) => delta.frames),
    checkpoints
  }
  total.activeSeconds =
    (total.commandWallMs + sum(Object.values(checkpoints), (row) => row.wallMs)) / 1000
  return total
}

/** Convex documents a checkpoint writes: the largest must fit the document limit with headroom. */
function documentSizes(documents, failures) {
  const largest = { table: null, maxBytes: 0 }
  for (const [aggregate, tables] of Object.entries(documents))
    for (const [table, row] of Object.entries(tables))
      if (row.maxBytes > largest.maxBytes) {
        largest.table = `${aggregate}.${table}`
        largest.maxBytes = row.maxBytes
      }
  if (largest.maxBytes > budgets.convexDocumentBytes)
    failures.push(
      `Checkpoint document ${largest.table}: ${largest.maxBytes} B exceeds ${Math.round(budgets.convexDocumentBytes)} B.`
    )
  return { largest, byAggregate: documents }
}

/**
 * A session is one room's bootstrap; the proof's two aggregates are two sessions, so the live-play
 * classes (checkpoint ingestion, authorization refresh, lifecycle) are averaged over them.
 */
function convexPerSession(executions, failures) {
  const sessions = executions.filter((execution) =>
    isSuccessful(execution, 'liveSessions/bootstrap:bootstrap')
  ).length
  if (sessions === 0) {
    failures.push('The native log holds no live session bootstrap.')
    return null
  }
  const { byClass } = tally(executions)
  const live = livePlayClasses.map((name) => byClass[name] ?? { calls: 0, ioBytes: 0 })
  const perSession = {
    sessions,
    calls: sum(live, (row) => row.calls) / sessions,
    ioBytes: sum(live, (row) => row.ioBytes) / sessions,
    lifecycle: {
      calls: (byClass.lifecycle?.calls ?? 0) / sessions,
      ioBytes: (byClass.lifecycle?.ioBytes ?? 0) / sessions
    },
    byClass
  }
  if (perSession.ioBytes > budgets.convexIoBytesPerSession)
    failures.push(
      `Convex: ${Math.round(perSession.ioBytes)} B of live-play I/O per session exceeds ${Math.round(budgets.convexIoBytesPerSession)} B.`
    )
  if (perSession.calls > budgets.convexCallsPerSession)
    failures.push(
      `Convex: ${Math.round(perSession.calls)} live-play calls per session exceed ${Math.round(budgets.convexCallsPerSession)}.`
    )
  return perSession
}

const perUnit = (total, units) => ({
  convexCalls: total.convexCalls / units,
  convexIoBytes: total.convexIoBytes / units,
  requestsBilled: total.meter.requestsBilled / units,
  rowsRead: total.meter.rowsRead / units,
  rowsWritten: total.meter.rowsWritten / units,
  activeSeconds: total.meter.activeSeconds / units
})

const assumption = (name) => {
  const raw = process.env[name]
  if (raw === undefined || raw === '') return null
  const value = Number(raw)
  if (!Number.isFinite(value) || value < 0)
    throw new Error(`${name} must be a non-negative number.`)
  return value
}

/**
 * A session estimate from the measured unit costs, for Convex I/O and calls:
 *
 *   lifecycle + fights * (START save + post-START saves + COMPLETE save) + commands * combat
 *     + minutes * out-of-combat + members * (hours * 60 / token lifetime) * token refresh
 *
 * where lifecycle is the measured bootstrap cost per session, each save is the measured checkpoint
 * ingestion of one Run's START, post-START gap or COMPLETE, and combat and out-of-combat are the
 * measured cost per room command and per paced minute. Combat holds the chat checkpoints
 * (`checkpoint:publishChat`), which grow with commands, so they scale with them. A COMPLETE save
 * writes the Run's actors and Scene rows, which a fight holds however long it runs, plus the chat
 * not yet pushed, which the push window bounds (`LIVE_SESSION_PUSHED_CHAT_ENTRY_LIMIT`), so it does
 * not scale with commands. The quantities (fights, commands, paced out-of-combat minutes, hours) are
 * assumptions about how a table plays, not measurements: they default to SESSION_MODEL, and
 * V15_ESTIMATE_FIGHTS, V15_ESTIMATE_COMBAT_COMMANDS, V15_ESTIMATE_OOC_MINUTES and
 * V15_ESTIMATE_SESSION_HOURS override them.
 */
export function sessionEstimate(unitCosts, perSession, failures) {
  const fights = assumption('V15_ESTIMATE_FIGHTS') ?? SESSION_MODEL.fights
  const commands = assumption('V15_ESTIMATE_COMBAT_COMMANDS') ?? SESSION_MODEL.combatCommands
  const minutes = assumption('V15_ESTIMATE_OOC_MINUTES') ?? SESSION_MODEL.outOfCombatMinutes
  const hours = assumption('V15_ESTIMATE_SESSION_HOURS') ?? SESSION_MODEL.sessionHours
  if (perSession === null)
    return {
      status: 'NOT_ASSESSED',
      reason: 'The native log holds no live session bootstrap.'
    }
  const { combat, fightSaves, outOfCombatPerMinute, tokenRefresh } = unitCosts
  const refreshes = (SESSION_MODEL.members * hours * 60) / TOKEN_LIFETIME_MINUTES
  const estimate = {
    convexCalls:
      perSession.lifecycle.calls +
      fights * fightSaves.convexCalls +
      commands * combat.convexCalls +
      minutes * outOfCombatPerMinute.convexCalls +
      refreshes * tokenRefresh.convexCalls,
    convexIoBytes:
      perSession.lifecycle.ioBytes +
      fights * fightSaves.convexIoBytes +
      commands * combat.convexIoBytes +
      minutes * outOfCombatPerMinute.convexIoBytes +
      refreshes * tokenRefresh.convexIoBytes,
    durableObjectRequests:
      commands * combat.requestsBilled + minutes * outOfCombatPerMinute.requestsBilled,
    durableObjectRowsRead: commands * combat.rowsRead + minutes * outOfCombatPerMinute.rowsRead,
    durableObjectRowsWritten:
      commands * combat.rowsWritten + minutes * outOfCombatPerMinute.rowsWritten,
    durableObjectGbSecondsResident: hours * 3600 * DURABLE_OBJECT_GB
  }
  for (const [label, value, limit] of [
    ['Convex calls', estimate.convexCalls, budgets.convexCallsPerSession],
    ['Convex I/O bytes', estimate.convexIoBytes, budgets.convexIoBytesPerSession],
    [
      'Durable Object requests',
      estimate.durableObjectRequests,
      budgets.durableObjectRequestsPerSession
    ],
    [
      'Durable Object rows read',
      estimate.durableObjectRowsRead,
      budgets.durableObjectRowsReadPerSession
    ],
    [
      'Durable Object rows written',
      estimate.durableObjectRowsWritten,
      budgets.durableObjectRowsWrittenPerSession
    ],
    [
      'Durable Object GB-s (resident)',
      estimate.durableObjectGbSecondsResident,
      budgets.durableObjectGbSecondsPerSession
    ]
  ])
    if (value > limit)
      failures.push(`Session estimate: ${label} ${Math.round(value)} exceed ${Math.round(limit)}.`)
  // The product owner's model is one session a week per group (adr-0035-implementation-plan.md,
  // REL-5). Monthly allowances spread a group's sessions over the month; daily allowances assume
  // every group plays the same day. Both keep the 50% headroom.
  const monthly = (budget, cost) =>
    Math.floor((budget * SESSIONS_PER_MONTH) / (cost * (DAYS_PER_MONTH / 7)))
  const sameDay = (budget, cost) => Math.floor((budget * sessionsPerDay) / cost)
  const weeklyGroupsThatFit = {
    convexCalls: monthly(budgets.convexCallsPerSession, estimate.convexCalls),
    convexIoBytes: monthly(budgets.convexIoBytesPerSession, estimate.convexIoBytes),
    durableObjectRequests: sameDay(
      budgets.durableObjectRequestsPerSession,
      estimate.durableObjectRequests
    ),
    durableObjectRowsRead: sameDay(
      budgets.durableObjectRowsReadPerSession,
      estimate.durableObjectRowsRead
    ),
    durableObjectRowsWritten: sameDay(
      budgets.durableObjectRowsWrittenPerSession,
      estimate.durableObjectRowsWritten
    ),
    durableObjectGbSecondsResident: sameDay(
      budgets.durableObjectGbSecondsPerSession,
      estimate.durableObjectGbSecondsResident
    )
  }
  return {
    status: 'ASSESSED',
    weeklyGroupsThatFit,
    assumptions: {
      fightsPerSession: fights,
      combatCommandsPerSession: commands,
      outOfCombatMinutesPerSession: minutes,
      sessionHours: hours
    },
    estimate
  }
}

export async function verifyV15Budgets(proofName) {
  const stem = `${proofDirectory}/${proofName}`
  const evidencePath = `${stem}.evidence/v15-room-evidence.json`
  const [metadata, evidence, evidenceFile, log] = await Promise.all([
    readFile(resolve(root, `${stem}.metadata.json`), 'utf8').then(JSON.parse),
    readFile(resolve(root, evidencePath), 'utf8').then(JSON.parse),
    stat(resolve(root, evidencePath)),
    readFile(resolve(root, `${stem}.native-executions.jsonl`), 'utf8')
  ])
  const startedAt = Date.parse(metadata.startedAtUtc)
  const completedAt = Date.parse(metadata.completedAtUtc)
  if (evidenceFile.mtimeMs < startedAt || evidenceFile.mtimeMs > completedAt)
    throw new Error(`${evidencePath} was not written during proof ${proofName}.`)

  const executions = log
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line))
    .filter((execution) => execution.kind === 'Completion')
    .sort((a, b) => a.timestamp - b.timestamp)
  const failures = []
  const { combat, outOfCombat } = evidence
  // The driver records one START meter pair and one COMPLETE per measured aggregate; those are the
  // saves each window holds.
  const starts = Object.keys(combat.startMeters.before).length
  const completions = Object.keys(combat.completions).length
  const windows = measuredWindows(executions, starts, failures)
  const audits = windows
    ? windows.map((window) =>
        auditWindow(
          window,
          // A START also opens the room's socket and activates it, which reach Convex beside its
          // checkpoint, and the gap after it holds the next aggregate's preparation, so only their
          // checkpoint ingestion is costed. The out-of-combat browsers are real clients with Convex
          // queries of their own; only a run without them can promise that nothing but the room
          // reached Convex.
          window.name === 'start' || window.name === 'postStart'
            ? false
            : window.name !== 'outOfCombat' || outOfCombat.browser === null,
          failures
        )
      )
    : []
  const startMeter = windowMeter(combat.startMeters, 'start', failures)
  const combatMeter = windowMeter(combat.meters, 'combat', failures)
  const saveMeter = windowMeter(combat.saveMeters, 'save', failures)
  const outOfCombatMeter = windowMeter(outOfCombat.meters, 'outOfCombat', failures)
  const [startAudit, postStartAudit, combatAudit, saveAudit, outOfCombatAudit] = audits
  if (combatMeter.commands === 0) failures.push('combat: the room counted no commands.')
  const startCheckpoints = sum(Object.values(startMeter.checkpoints), (row) => row.count)
  if (starts === 0 || startCheckpoints === 0)
    failures.push('start: the Run START made no checkpoint.')
  const saveCheckpoints = sum(Object.values(saveMeter.checkpoints), (row) => row.count)
  if (completions === 0 || saveCheckpoints === 0)
    failures.push('save: completing the Runs made no checkpoint.')
  const outOfCombatMinutes = outOfCombat.durationMs / 60_000
  // Amendment 25: nothing in a paced window is a save point, so the room makes no checkpoint, and
  // what reaches Convex is authorization lease renewals and background jobs.
  const outOfCombatCheckpoints = sum(
    Object.values(outOfCombatMeter.checkpoints),
    (row) => row.count
  )
  const outOfCombatCheckpointCalls = outOfCombatAudit?.byClass.checkpointIngestion?.calls ?? 0
  if (outOfCombatCheckpoints > 0 || outOfCombatCheckpointCalls > 0)
    failures.push(
      `outOfCombat: a ${Math.round(outOfCombat.durationMs / 1000)} s paced window with no save point made ${outOfCombatCheckpoints} checkpoints and ${outOfCombatCheckpointCalls} checkpoint calls reached Convex.`
    )

  // One save is one Run's START, post-START or COMPLETE: the checkpoint ingestion of its window per
  // measured Run, however many pages a checkpoint splits into.
  const costOfSave = (audit, saves) => {
    const { calls, ioBytes: bytes } = audit.byClass.checkpointIngestion ?? { calls: 0, ioBytes: 0 }
    return { saves, convexCalls: calls / saves, convexIoBytes: bytes / saves }
  }
  const startSave = startAudit && starts > 0 ? costOfSave(startAudit, starts) : null
  const postStartSave = postStartAudit && starts > 0 ? costOfSave(postStartAudit, starts) : null
  const completeSave = saveAudit && completions > 0 ? costOfSave(saveAudit, completions) : null
  // The refreshes the driver and browsers made while commands and minutes were measured.
  const tokenRefresh = tokenRefreshCost(
    (windows ?? [])
      .filter(({ name }) => name === 'combat' || name === 'outOfCombat')
      .flatMap(({ executions }) => executions)
  )
  if (windows && tokenRefresh.refreshes === 0)
    failures.push('combat and outOfCombat: no sign-in token refresh reached Convex to price.')
  const unitCosts =
    startSave &&
    postStartSave &&
    completeSave &&
    combatAudit &&
    outOfCombatAudit &&
    combatMeter.commands > 0 &&
    startCheckpoints > 0 &&
    saveCheckpoints > 0
      ? {
          fightSaves: {
            start: startSave,
            postStart: postStartSave,
            complete: completeSave,
            convexCalls:
              startSave.convexCalls + postStartSave.convexCalls + completeSave.convexCalls,
            convexIoBytes:
              startSave.convexIoBytes + postStartSave.convexIoBytes + completeSave.convexIoBytes
          },
          combat: perUnit(
            {
              convexCalls: combatAudit.calls,
              convexIoBytes: combatAudit.ioBytes,
              meter: combatMeter
            },
            combatMeter.commands
          ),
          outOfCombatPerMinute: perUnit(
            {
              convexCalls: outOfCombatAudit.calls,
              convexIoBytes: outOfCombatAudit.ioBytes,
              meter: outOfCombatMeter
            },
            outOfCombatMinutes
          ),
          tokenRefresh,
          checkpointsByReason: Object.fromEntries(
            Object.keys({
              ...startMeter.checkpoints,
              ...combatMeter.checkpoints,
              ...saveMeter.checkpoints,
              ...outOfCombatMeter.checkpoints
            }).map((reason) => {
              const rows = [startMeter, combatMeter, saveMeter, outOfCombatMeter].flatMap(
                ({ checkpoints }) => checkpoints[reason] ?? []
              )
              const count = sum(rows, (row) => row.count)
              return [
                reason,
                {
                  count,
                  payloadBytesEach: count === 0 ? 0 : sum(rows, (row) => row.payloadBytes) / count,
                  convexIoBytesEach:
                    count === 0 ? 0 : sum(rows, (row) => row.convexIoBytes) / count,
                  sectionIoBytesEach: Object.fromEntries(
                    [...new Set(rows.flatMap((row) => Object.keys(row.sectionIoBytes)))].map(
                      (section) => [
                        section,
                        count === 0
                          ? 0
                          : sum(rows, (row) => row.sectionIoBytes[section] ?? 0) / count
                      ]
                    )
                  )
                }
              ]
            })
          )
        }
      : null
  const perSession = convexPerSession(executions, failures)
  const summary = {
    proofName,
    unit: 'bytes of Convex database I/O (read + write); 1 MB = 1,000,000 bytes',
    budgets,
    windows: {
      start: { ...startAudit, meter: startMeter },
      postStart: postStartAudit,
      combat: { ...combatAudit, meter: combatMeter },
      save: { ...saveAudit, meter: saveMeter },
      outOfCombat: { ...outOfCombatAudit, meter: outOfCombatMeter }
    },
    unitCosts,
    convexPerSession: perSession,
    documents: documentSizes(combat.documents, failures),
    sessionEstimate: unitCosts
      ? sessionEstimate(unitCosts, perSession, failures)
      : {
          status: 'NOT_ASSESSED',
          reason: 'The measured windows were incomplete.'
        },
    completions: combat.completions,
    verdict: 'passed',
    failures
  }
  if (failures.length > 0) summary.verdict = 'failed'
  const outputPath = `${stem}.v15-budgets.json`
  await writeFile(resolve(root, outputPath), JSON.stringify(summary, null, 2))
  if (failures.length > 0)
    throw new Error(`V15 budgets failed for ${proofName}:\n${failures.join('\n')}`)
  return summary
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const proofName = process.argv[2]
  if (!proofName) {
    console.error('Usage: node scripts/v15Budgets.mjs <proofName>')
    process.exit(2)
  }
  try {
    const summary = await verifyV15Budgets(proofName)
    for (const name of windowNames) {
      const window = summary.windows[name]
      // The post-START gap is read from the log alone; no room meter brackets it.
      const meter = window.meter
        ? `, ${window.meter.commands} room commands, ${window.meter.requestsBilled} billed Durable Object requests, ${window.meter.rowsRead} rows read, ${window.meter.rowsWritten} written`
        : ''
      console.log(
        `${name}: ${window.calls} Convex calls (${window.unToleratedCalls} outside checkpoints, authorization and sign-in)${meter}.`
      )
    }
    const { unitCosts } = summary
    if (unitCosts)
      console.log(
        `Unit costs: lifecycle ${Math.round(summary.convexPerSession.lifecycle.ioBytes)} B; START ${Math.round(unitCosts.fightSaves.start.convexIoBytes)} B; post-START ${Math.round(unitCosts.fightSaves.postStart.convexIoBytes)} B; COMPLETE ${Math.round(unitCosts.fightSaves.complete.convexIoBytes)} B; combat ${unitCosts.combat.convexIoBytes.toFixed(1)} B per command; out-of-combat ${unitCosts.outOfCombatPerMinute.convexIoBytes.toFixed(1)} B per minute; token refresh ${Math.round(unitCosts.tokenRefresh.convexIoBytes)} B each (${unitCosts.tokenRefresh.refreshes} measured).`
      )
    console.log(
      `Session estimate: ${Math.round(summary.sessionEstimate.estimate?.convexIoBytes ?? 0)} B of Convex I/O against ${budgets.convexIoBytesPerSession} B.`
    )
    console.log(
      `Largest checkpoint document: ${summary.documents.largest.maxBytes} B (${summary.documents.largest.table}). Session estimate: ${summary.sessionEstimate.status}; weekly groups that fit: ${JSON.stringify(summary.sessionEstimate.weeklyGroupsThatFit ?? null)}.`
    )
    console.log('V15 budgets passed.')
  } catch (error) {
    console.error(error.message)
    process.exit(1)
  }
}

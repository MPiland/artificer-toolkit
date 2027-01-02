import { setTimeout as sleep } from 'node:timers/promises'
import { vi } from 'vitest'
import { CAMPAIGN_BACKGROUND_SETTLE_MS } from '../../convex/characters/sheetSectionStores'
import type { RoomCaller } from './localRoomWorker'

/** Read at import, before a test fakes timers: a different `setTimeout` later is a faked one. */
const realSetTimeout = globalThis.setTimeout

/** A departure's reconcile step runs after `CAMPAIGN_BACKGROUND_SETTLE_MS` (D216), not at once. */
function isReconcileRun(row: { name: string }) {
  return row.name.includes('characterReconcileSteps') && row.name.endsWith(':run')
}

/**
 * Runs the work committed mutations scheduled for now (a removal's per-Character reconcile steps,
 * which wait out the settle delay), as a deployment does before a client's next call. Later work
 * (retry watchdogs) stays queued.
 *
 * A faked clock moves once for each job found queued, never per poll, so how far time moves does
 * not depend on how fast the runner is (sessions expire on that clock). A faked `Date` alone
 * schedules nothing, so it stays frozen.
 */
export async function runDueScheduledWork(caller: Pick<RoomCaller, 'run'>) {
  let due: { _id: string; name: string; state: { kind: string } }[] = []
  const fired = new Set<string>()
  for (let attempt = 0; attempt < 1_000; attempt++) {
    due = (await caller.run((ctx) => ctx.db.system.query('_scheduled_functions').collect())).filter(
      (row) =>
        row.state.kind === 'inProgress' ||
        // Scheduled for now when queued (`runAfter(0)`), on either clock; delayed work stays queued.
        (row.state.kind === 'pending' &&
          (row.scheduledTime <= row._creationTime || isReconcileRun(row)))
    )
    if (!due.length) return
    if (globalThis.setTimeout !== realSetTimeout) {
      const unfired = due.filter((row) => row.state.kind === 'pending' && !fired.has(row._id))
      for (const row of unfired) fired.add(row._id)
      // Advancing by zero still runs the timers a running job has just queued for now.
      vi.advanceTimersByTime(unfired.length ? CAMPAIGN_BACKGROUND_SETTLE_MS : 0)
    }
    // Real time: a job runs as long as the runner takes.
    await sleep(20)
  }
  throw new Error(
    `Scheduled work due now did not finish: ${due.map((row) => `${row.name} (${row.state.kind})`).join(', ')}.`
  )
}

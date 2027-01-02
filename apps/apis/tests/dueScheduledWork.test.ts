// @vitest-environment edge-runtime
import { setTimeout as sleep } from 'node:timers/promises'
import { actionGeneric, makeFunctionReference } from 'convex/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CAMPAIGN_BACKGROUND_SETTLE_MS } from '../convex/characters/sheetSectionStores'
import schema from '../convex/schema'
import { convexTest } from './convexTest'
import { runDueScheduledWork } from './fixtures/dueScheduledWork'

afterEach(() => vi.useRealTimers())

/** A job that outlasts many polls, as a cold or loaded runner makes any job do. */
const slowJob = makeFunctionReference<'action'>('slowJob:run')

async function queueSlowJob() {
  const t = convexTest(schema, {
    './convex/_generated/server.js': async () => ({}),
    './convex/slowJob.js': async () => ({
      run: actionGeneric(async () => {
        await sleep(200)
        return null
      })
    })
  })
  const caller = t.withIdentity({})
  await caller.run((ctx) => ctx.scheduler.runAfter(0, slowJob))
  return caller
}

const jobStates = (caller: Awaited<ReturnType<typeof queueSlowJob>>) =>
  caller.run(async (ctx) =>
    (await ctx.db.system.query('_scheduled_functions').collect()).map((row) => row.state.kind)
  )

describe('running due scheduled work under a fake clock', () => {
  it('leaves a frozen Date where it is while a job is slow', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    const caller = await queueSlowJob()
    const started = Date.now()
    await runDueScheduledWork(caller)
    expect(await jobStates(caller)).toEqual(['success'])
    expect(Date.now()).toBe(started)
  })

  it('moves a faked clock once for the queued job, however long it runs', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] })
    const caller = await queueSlowJob()
    const started = Date.now()
    await runDueScheduledWork(caller)
    expect(await jobStates(caller)).toEqual(['success'])
    expect(Date.now() - started).toBe(CAMPAIGN_BACKGROUND_SETTLE_MS)
  })
})

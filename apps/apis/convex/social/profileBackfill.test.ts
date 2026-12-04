import migrations from '@convex-dev/migrations/test'
import { describe, expect, it, vi } from 'vitest'
import { fixture } from '../../tests/fixtures/characters'
import { internal } from '../_generated/api'

describe('Social profile backfill', () => {
  it('creates the missing profile of an account made before SOCIAL-1.14 and is idempotent', async ({
    onTestFinished
  }) => {
    vi.useFakeTimers()
    onTestFinished(() => {
      vi.useRealTimers()
    })
    const { t, owner, other } = await fixture()
    migrations.register(t)
    const profiles = () =>
      t.run((ctx) =>
        ctx.db
          .query('socialProfiles')
          .collect()
          .then((rows) => rows.sort((a, b) => a.userId.localeCompare(b.userId)))
      )
    const kept = await t.run(async (ctx) => {
      const row = await ctx.db
        .query('socialProfiles')
        .withIndex('by_userId', (q) => q.eq('userId', owner.userId))
        .unique()
      if (!row) throw new Error('Missing Social profile.')
      await ctx.db.delete(row._id)
      return ctx.db
        .query('socialProfiles')
        .withIndex('by_userId', (q) => q.eq('userId', other.userId))
        .unique()
    })
    expect(await profiles()).toEqual([kept])

    await t.mutation(internal.social.profileBackfill.run, {})
    await t.finishAllScheduledFunctions(vi.runAllTimers)
    const backfilled = await profiles()
    expect(backfilled).toHaveLength(2)
    expect(backfilled).toContainEqual(kept)
    expect(backfilled.find((row) => row.userId === owner.userId)).toMatchObject({
      contentPreference: 'STANDARD',
      status: 'ACTIVE',
      adultAttestedAt: null,
      version: 0
    })

    await t.mutation(internal.social.profileBackfill.run, { reset: true })
    await t.finishAllScheduledFunctions(vi.runAllTimers)
    expect(await profiles()).toEqual(backfilled)
  }, 30000)
})

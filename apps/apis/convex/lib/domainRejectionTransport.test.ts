import { ConvexError, v } from 'convex/values'
import { describe, expect, it } from 'vitest'
import { DOMAIN_REJECTION_MESSAGES } from '@artificer-toolkit/schema/api/domainRejections'
import { domainRejection, playerControlFixture } from '../../tests/fixtures/playerControl'
import { executeInRoom, useLocalRoomWorker } from '../../tests/fixtures/localRoomWorker'
import { rejectDomain } from '@artificer-toolkit/encounter-persistence/domainRejections'
import { CharacterSheetCommandError } from '@artificer-toolkit/rules-runtime/character/sheetCommandError'
import { api } from '../_generated/api'
import type { ActionCtx } from '../_generated/server'
import { reportSheetCommandRefusals } from '../characters/sheetCommandRejection'
import { translateDomainRejections } from './domainRejectionTransport'
import { action } from './actions'
import { mutation } from './mutations'
import { query } from './queries'

useLocalRoomWorker()

/** Exactly the data a Convex domain rejection has always carried to clients. */
const expected = (reason: keyof typeof DOMAIN_REJECTION_MESSAGES) => ({
  code: 'DOMAIN_REJECTED',
  reason,
  message: DOMAIN_REJECTION_MESSAGES[reason]
})

describe('Encounter domain rejections at the Convex boundary', () => {
  it('reach a query caller as the same ConvexError', async () => {
    const base = await playerControlFixture()
    // The companion acts first and only the GM controls it.
    const rejection = await domainRejection(
      base.player.caller.query(api.encounters.actionChoices.get, {
        encounterId: base.run.id,
        expectedVersion: await base.version(),
        actorId: base.companion.id
      })
    )
    expect(rejection).toStrictEqual(expected('NOT_ACTOR_CONTROLLER'))
  })

  it('reach a mutation caller as the same ConvexError', async () => {
    const base = await playerControlFixture()
    const rejection = await domainRejection(
      base.owner.caller.mutation(api.encounters.runs.deletePrepared, {
        campaignId: base.campaign.id,
        encounterId: base.run.id,
        commandId: crypto.randomUUID(),
        expectedVersion: (await base.version()) + 1
      })
    )
    expect(rejection).toStrictEqual(expected('VERSION_STALE'))
  })

  it('reach the room through the live internal mutation route unchanged', async () => {
    const base = await playerControlFixture()
    // A player cannot use a GM tool; the internal route returns the rejection to the room.
    await expect(
      executeInRoom(base.player.caller, {
        command: {
          type: 'SET_ROUND',
          encounterId: base.run.id,
          commandId: crypto.randomUUID(),
          expectedVersion: await base.version(),
          round: 2
        }
      })
    ).rejects.toMatchObject({ data: expected('GM_ONLY') })
  })

  it('reach an action caller as the same ConvexError', async () => {
    const refusing = action({
      args: {},
      handler: () => rejectDomain('INVALID_INPUT', 'That upload is not an image.')
    }) as unknown as { _handler: (ctx: ActionCtx, args: object) => Promise<never> }
    const rejection = await domainRejection(refusing._handler({} as ActionCtx, {}))
    expect(rejection).toStrictEqual({
      code: 'DOMAIN_REJECTED',
      reason: 'INVALID_INPUT',
      message: 'That upload is not an image.'
    })
  })

  it('report a refused Sheet command with its message as an invalid-state rejection', async () => {
    const translated = translateDomainRejections(() =>
      reportSheetCommandRefusals(async () => {
        throw new CharacterSheetCommandError('"Quiver" has no room for "Arrows".')
      })
    )
    expect(await domainRejection(translated({}))).toStrictEqual({
      code: 'DOMAIN_REJECTED',
      reason: 'INVALID_STATE',
      message: '"Quiver" has no room for "Arrows".'
    })
  })

  it('leave other failures untouched', async () => {
    const base = await playerControlFixture()
    // Signed out: the sign-in guard stays a plain Error, which is not a user-facing refusal.
    const failure = await base.t
      .query(api.encounters.actionChoices.get, {
        encounterId: base.run.id,
        expectedVersion: await base.version(),
        actorId: base.companion.id
      })
      .then(
        () => null,
        (caught: unknown) => caught
      )
    expect(failure).toBeInstanceOf(Error)
    expect(failure).not.toBeInstanceOf(ConvexError)
  })

  it.each([
    ['query', query],
    ['mutation', mutation]
  ] as const)('builds %s validators only when Convex exports them, once each', (_, builder) => {
    const reads: string[] = []
    const registered = builder({
      args: () => {
        reads.push('args')
        return { id: v.string() }
      },
      returns: () => {
        reads.push('returns')
        return v.null()
      },
      handler: () => null
    })
    // Convex re-evaluates a module on every call, so a validator built at registration is rebuilt
    // by every call.
    expect(reads).toStrictEqual([])
    const exported = registered as unknown as {
      exportArgs: () => string
      exportReturns: () => string
    }
    expect(JSON.parse(exported.exportReturns())).toStrictEqual({ type: 'null' })
    expect(JSON.parse(exported.exportArgs())).toStrictEqual({
      type: 'object',
      value: { id: { fieldType: { type: 'string' }, optional: false } }
    })
    expect(JSON.parse(exported.exportArgs())).toStrictEqual(JSON.parse(exported.exportArgs()))
    expect(reads).toStrictEqual(['returns', 'args'])
  })
})

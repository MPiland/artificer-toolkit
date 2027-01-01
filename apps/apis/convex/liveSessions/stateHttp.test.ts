import { ConvexError } from 'convex/values'
import { afterEach, expect, it, vi } from 'vitest'
import { fixture } from '../../tests/fixtures/characters'
import { checkpointHttp, isStoppedByConvex } from './stateHttp'
import { captureHttp } from './transientHttp'

const secret = 'private-state-http-test-secret-at-least-32-bytes'

afterEach(() => {
  vi.unstubAllEnvs()
})

it('serves room inputs only with the Worker secret and redacts a refused epoch', async () => {
  const base = await fixture()
  vi.stubEnv('LIVE_SESSION_WORKER_SECRET', secret)
  const request = (headers: Record<string, string>) =>
    base.owner.caller.fetch('/live-sessions/room-inputs', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        campaignId: crypto.randomUUID(),
        epoch: crypto.randomUUID(),
        scope: { kind: 'CAMPAIGN_PLAY' }
      })
    })

  expect((await request({})).status).toBe(401)
  expect((await request({ 'x-artificer-live-session-secret': `${secret}x` })).status).toBe(401)
  const refused = await request({ 'x-artificer-live-session-secret': secret })
  expect(refused.status).toBe(409)
  expect(await refused.text()).toBe('Live Session room inputs unavailable.')
})

it.each([
  ['checkpoint', checkpointHttp, 'runMutation', {}],
  [
    'capture',
    captureHttp,
    'runQuery',
    { campaignId: crypto.randomUUID(), expectedRole: 'OWNER', expectedUserId: crypto.randomUUID() }
  ]
] as const)(
  'answers 503 on the %s route when Convex refused its nested call before it ran',
  async (_route, route, call, body) => {
    vi.stubEnv('LIVE_SESSION_WORKER_SECRET', secret)
    const handler: unknown = Reflect.get(route, '_handler')
    if (typeof handler !== 'function') throw new Error('The HTTP action has no handler.')
    const answer = async (message: string) => {
      const response: Response = await handler(
        {
          auth: { getUserIdentity: async () => ({}) },
          [call]: async () => {
            throw new Error(message)
          }
        },
        new Request('https://example.convex.site/live-sessions', {
          method: 'POST',
          headers: { 'x-artificer-live-session-secret': secret },
          body: JSON.stringify(body)
        })
      )
      return response.status
    }

    // The message the backend gave the refused checkpoint of run 52690895530.
    expect(await answer('Selected isolate was not clean')).toBe(503)
    expect(await answer('Live Session authority sequence is stale.')).toBe(409)
  }
)

it('reports only a call Convex stopped or refused as retryable, never a stale-state or domain failure (D47)', () => {
  expect(isStoppedByConvex(new Error('Selected isolate was not clean'))).toBe(true)
  expect(isStoppedByConvex(new ConvexError('Selected isolate was not clean'))).toBe(false)
  expect(isStoppedByConvex(new Error('Function execution timed out (maximum duration: 1s)'))).toBe(
    true
  )
  expect(isStoppedByConvex(new Error('Live Session authority sequence is stale.'))).toBe(false)
  expect(isStoppedByConvex(new ConvexError('Function execution timed out'))).toBe(false)
  expect(isStoppedByConvex('Function execution timed out')).toBe(false)
})

// @vitest-environment node
import { api } from '@artificer-toolkit/apis/convex/api'
import { afterEach, expect, it, vi } from 'vitest'

vi.mock('@artificer-toolkit/apis/auth-proxy-context', () => ({
  AUTH_PROXY_CONTEXT_HEADER: 'x-artificer-auth-proxy-context',
  signAuthProxyContext: async () => 'server-signed-context'
}))

import { createAuthenticatedConvexClient } from './convex.server'

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

it('repeats a server-rendered read Convex refused before running and logs it without user data', async () => {
  vi.stubEnv('VITE_CONVEX_URL', 'https://example.convex.cloud')
  vi.stubEnv('CONVEX_SITE_URL', 'https://example.convex.site')
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
  const transport = vi
    .fn<typeof globalThis.fetch>()
    .mockResolvedValueOnce(Response.json({ ts: 'AAAAAAAAAAA=' }))
    .mockResolvedValueOnce(
      Response.json(
        { code: 'IsolateNotClean', message: 'Selected isolate was not clean' },
        { status: 503 }
      )
    )
    .mockResolvedValueOnce(Response.json({ status: 'success', value: null, logLines: [] }))
  vi.stubGlobal('fetch', transport)

  const client = await createAuthenticatedConvexClient(
    new Request('https://app.example/backgrounds', {
      headers: { 'cf-connecting-ip': '198.51.100.10' }
    })
  )

  expect(
    await client.consistentQuery(api.content.details.get, {
      subjectKind: 'BACKGROUND',
      id: 'private-record'
    })
  ).toBeNull()
  expect(transport).toHaveBeenCalledTimes(3)
  expect(warn.mock.calls).toEqual([
    ['Convex refused a server-rendered query (IsolateNotClean); repeating it.']
  ])
})

import { ConvexHttpClient } from 'convex/browser'
import { makeFunctionReference } from 'convex/server'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { retryRefusedQueries } from './refusedQueryRetry.js'

const query = makeFunctionReference<'query', Record<string, never>, string>('example:read')
const mutation = makeFunctionReference<'mutation', Record<string, never>, string>('example:write')
const action = makeFunctionReference<'action', Record<string, never>, string>('example:run')

// The body and status the self-hosted backend answered in run 53092294411.
const refusal = { code: 'IsolateNotClean', message: 'Selected isolate was not clean' }
const refused = () => Response.json(refusal, { status: 503 })
const succeeded = () => Response.json({ status: 'success', value: 'done', logLines: [] })

const transport = vi.fn<typeof globalThis.fetch>()
const onRetry = vi.fn()
const client = new ConvexHttpClient('https://example.convex.cloud', {
  fetch: retryRefusedQueries(onRetry),
  logger: false
})

beforeEach(() => {
  vi.stubGlobal('fetch', transport)
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.resetAllMocks()
})

it('repeats a query refused once and reports the retry', async () => {
  transport.mockResolvedValueOnce(refused()).mockResolvedValueOnce(succeeded())

  expect(await client.query(query, {})).toBe('done')
  expect(transport).toHaveBeenCalledTimes(2)
  expect(transport.mock.calls[1]).toEqual(transport.mock.calls[0])
  expect(onRetry).toHaveBeenCalledOnce()
})

it('repeats the consistent read that server rendering uses', async () => {
  transport
    .mockResolvedValueOnce(Response.json({ ts: 'AAAAAAAAAAA=' }))
    .mockResolvedValueOnce(refused())
    .mockResolvedValueOnce(succeeded())

  expect(await client.consistentQuery(query, {})).toBe('done')
  expect(onRetry).toHaveBeenCalledOnce()
})

it('surfaces the refusal after two retries', async () => {
  transport.mockImplementation(async () => refused())

  await expect(client.query(query, {})).rejects.toThrow('IsolateNotClean')
  expect(transport).toHaveBeenCalledTimes(3)
  expect(onRetry).toHaveBeenCalledTimes(2)
})

it.each([
  ['another 503', () => Response.json({ code: 'Overloaded', message: 'Busy' }, { status: 503 })],
  [
    'a message that only names the code',
    () => Response.json({ code: 'Other', message: 'IsolateNotClean' }, { status: 503 })
  ],
  ['a 503 without JSON', () => new Response('IsolateNotClean', { status: 503 })],
  [
    'an error the function threw',
    () =>
      Response.json(
        { status: 'error', errorMessage: 'IsolateNotClean', logLines: [] },
        { status: 560 }
      )
  ]
])('does not repeat a query that failed with %s', async (_case, response) => {
  transport.mockImplementation(async () => response())

  await expect(client.query(query, {})).rejects.toThrow()
  expect(transport).toHaveBeenCalledOnce()
  expect(onRetry).not.toHaveBeenCalled()
})

it('never repeats a refused mutation or action', async () => {
  transport.mockImplementation(async () => refused())

  await expect(client.mutation(mutation, {})).rejects.toThrow('IsolateNotClean')
  await expect(client.action(action, {})).rejects.toThrow('IsolateNotClean')
  expect(transport).toHaveBeenCalledTimes(2)
  expect(onRetry).not.toHaveBeenCalled()
})

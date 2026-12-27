import { createElement, type PropsWithChildren } from 'react'
import { renderHook } from '@testing-library/react'
import { ConvexError } from 'convex/values'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ConvexQueryClient } from '@convex-dev/react-query'
import { QueryClient, QueryClientProvider, QueryObserver } from '@tanstack/react-query'
import { ConvexReactClient } from 'convex/react'
import { createAppQueryClient } from '#app/query/createAppQueryClient'
import { getCampaignDetail, removeCampaignQueries, useCampaignDetailOrNull } from './queries'

afterEach(() => vi.restoreAllMocks())

describe('useCampaignDetailOrNull', () => {
  it('reads a Campaign the server no longer finds as gone when Convex redacts the message', () => {
    const gone = new ConvexError({
      code: 'DOMAIN_REJECTED',
      reason: 'CAMPAIGN_NOT_FOUND',
      message: 'Campaign not found.'
    })
    gone.message = '[CONVEX Q(campaigns/queries:get)] Server Error Called by client'
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retryOnMount: false, staleTime: Infinity } }
    })
    const { queryKey } = getCampaignDetail('campaign-a')
    queryClient.setQueryData<unknown>(queryKey, { id: 'campaign-a' })
    queryClient.getQueryCache().find({ queryKey })?.setState({ status: 'error', error: gone })

    const { result } = renderHook(() => useCampaignDetailOrNull('campaign-a'), {
      wrapper: ({ children }: PropsWithChildren) =>
        createElement(QueryClientProvider, { client: queryClient }, children)
    })
    expect(result.current).toBeNull()
  })
})

describe('removeCampaignQueries', () => {
  it('ends the Convex subscription of each unobserved query of the Campaign and no other', async () => {
    const client = new ConvexReactClient('https://example.convex.cloud')
    const active = new Set<string>()
    vi.spyOn(client, 'watchQuery').mockImplementation((...call) => {
      const id = JSON.stringify(call[1])
      return {
        localQueryResult: () => ({ id }),
        journal: () => undefined,
        onUpdate: () => {
          active.add(id)
          return () => {
            active.delete(id)
          }
        }
      }
    })
    vi.spyOn(client, 'query').mockImplementation(async () => ({}))
    const convex = new ConvexQueryClient(client)
    const queryClient = createAppQueryClient(convex)
    const leaving = getCampaignDetail('CAMPAIGN-A')
    const staying = getCampaignDetail('campaign-b')
    try {
      await queryClient.fetchQuery(leaving)
      await queryClient.fetchQuery(staying)
      expect(active.size).toBe(2)

      removeCampaignQueries(queryClient, 'campaign-a')

      expect(queryClient.getQueryData(leaving.queryKey)).toBeUndefined()
      expect([...active]).toEqual([JSON.stringify({ id: 'campaign-b' })])
    } finally {
      queryClient.clear()
      convex.unsubscribe?.()
      await client.close()
    }
  })

  it('keeps a query a mounted observer still reads', async () => {
    const client = new ConvexReactClient('https://example.convex.cloud')
    const active = new Set<string>()
    vi.spyOn(client, 'watchQuery').mockImplementation((...call) => ({
      localQueryResult: () => ({}),
      journal: () => undefined,
      onUpdate: () => {
        active.add(JSON.stringify(call[1]))
        return () => {
          active.delete(JSON.stringify(call[1]))
        }
      }
    }))
    vi.spyOn(client, 'query').mockImplementation(async () => ({}))
    const convex = new ConvexQueryClient(client)
    const queryClient = createAppQueryClient(convex)
    const observed = getCampaignDetail('campaign-a')
    const observer = new QueryObserver(queryClient, observed)
    const stop = observer.subscribe(() => undefined)
    try {
      await queryClient.fetchQuery(observed)
      removeCampaignQueries(queryClient, 'campaign-a')
      expect(active.size).toBe(1)
      stop()
      removeCampaignQueries(queryClient, 'campaign-a')
      expect(active.size).toBe(0)
    } finally {
      stop()
      queryClient.clear()
      convex.unsubscribe?.()
      await client.close()
    }
  })
})

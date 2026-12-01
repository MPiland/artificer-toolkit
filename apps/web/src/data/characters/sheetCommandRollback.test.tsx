import { projectCharacterSheetSlice } from '@artificer-toolkit/rules-runtime/character/sheetSlices'
import { api as convexApi } from '@artificer-toolkit/apis/convex/api'
import { act, renderHook, waitFor } from '@testing-library/react'
import { ConvexProvider, ConvexReactClient, useQuery } from 'convex/react'
import { getFunctionName } from 'convex/server'
import type { ReactNode } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { describe, expect, it } from 'vitest'
import { createSheet } from '#domains/characters/sheet/tests/sheetTestHarness'
import { useCharacterSheetCommandMutation } from './mutations'

type ClientMessage = {
  type: string
  baseVersion?: number
  newVersion?: number
  requestId?: number
  udfPath?: string
  modifications?: { type: string; queryId: number }[]
}

/** Convex encodes a sync timestamp as a base64 little-endian u64. */
function timestamp(value: number) {
  const bytes = new Uint8Array(8)
  new DataView(bytes.buffer).setBigUint64(0, BigInt(value), true)
  return btoa(String.fromCharCode(...bytes))
}

/**
 * The server end of the Convex sync protocol, which is the transport the real client talks over. It
 * serves the one Sheet slice the test reads and answers each mutation as the test decides, so the
 * real client runs the product's optimistic update and its rollback.
 */
function createFakeConvexServer(slice: unknown) {
  const mutations: ClientMessage[] = []
  let version = 0
  class FakeSocket {
    static current: FakeSocket | undefined
    readyState = 0
    onopen: ((event: unknown) => void) | null = null
    onmessage: ((event: { data: string }) => void) | null = null
    onclose: ((event: unknown) => void) | null = null
    onerror: ((event: unknown) => void) | null = null
    constructor() {
      FakeSocket.current = this
      setTimeout(() => {
        this.readyState = 1
        this.onopen?.({})
      }, 0)
    }
    send(data: string) {
      const message: ClientMessage = JSON.parse(data)
      if (message.type === 'Mutation') mutations.push(message)
      if (message.type !== 'ModifyQuerySet') return
      const start = { querySet: message.baseVersion, identity: 0, ts: timestamp(version) }
      version += 1
      this.receive({
        type: 'Transition',
        startVersion: start,
        endVersion: { querySet: message.newVersion, identity: 0, ts: timestamp(version) },
        modifications: (message.modifications ?? []).flatMap((modification) =>
          modification.type === 'Add'
            ? [
                {
                  type: 'QueryUpdated',
                  queryId: modification.queryId,
                  value: slice,
                  logLines: [],
                  journal: null
                }
              ]
            : []
        )
      })
    }
    close() {
      this.readyState = 3
      setTimeout(() => this.onclose?.({ code: 1000, reason: '', wasClean: true }), 0)
    }
    receive(message: object) {
      this.onmessage?.({ data: JSON.stringify(message) })
    }
  }
  return {
    FakeSocket,
    mutations,
    refuse(requestId: number, reason: string) {
      FakeSocket.current?.receive({
        type: 'MutationResponse',
        requestId,
        success: false,
        result: reason,
        logLines: []
      })
    }
  }
}

describe('Sheet command rollback', () => {
  it('reverts the optimistic value of a refused action-use command', async () => {
    const sheet = createSheet()
    const resource = sheet.resources.items[0]!
    const server = createFakeConvexServer(projectCharacterSheetSlice(sheet, 'ACTIONS'))
    const client = new ConvexReactClient('https://sheet-rollback.convex.cloud', {
      webSocketConstructor: server.FakeSocket as unknown as typeof WebSocket,
      unsavedChangesWarning: false
    })
    const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } })
    const wrapper = ({ children }: { children: ReactNode }) => (
      <ConvexProvider client={client}>
        <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
      </ConvexProvider>
    )
    const hook = renderHook(
      () => ({
        slice: useQuery(convexApi.characters.sheetSlices.get, {
          id: sheet.meta.characterId,
          slice: 'ACTIONS'
        }),
        mutation: useCharacterSheetCommandMutation(sheet.meta.characterId)
      }),
      { wrapper }
    )
    const usedNow = () =>
      hook.result.current.slice?.slice === 'ACTIONS'
        ? hook.result.current.slice.data.resources.items.find(({ id }) => id === resource.id)?.used
        : undefined
    try {
      await waitFor(() => expect(usedNow()).toBe(resource.used))
      let refused!: Promise<unknown>
      act(() => {
        refused = hook.result.current.mutation.mutateAsync({
          commandId: '00000000-0000-4000-8000-000000000002',
          expectedVersion: sheet.meta.streamVersion,
          type: 'USE_RESOURCE',
          resourceGrantId: resource.id
        })
        void refused.catch(() => undefined)
      })
      await waitFor(() => expect(usedNow()).toBe(resource.used + 1))
      await waitFor(() => expect(server.mutations).toHaveLength(1))
      expect(server.mutations[0]?.udfPath).toBe(
        getFunctionName(convexApi.characters.sheetCommands.execute)
      )
      await act(async () => {
        server.refuse(server.mutations[0]!.requestId!, 'Character Sheet changed; refresh.')
        await expect(refused).rejects.toThrow('Character Sheet changed')
      })
      await waitFor(() => expect(usedNow()).toBe(resource.used))
    } finally {
      hook.unmount()
      queryClient.clear()
      await client.close()
    }
  })
})

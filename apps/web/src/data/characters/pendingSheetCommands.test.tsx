import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { describe, expect, it } from 'vitest'
import { characterSheetCommandMutationKey } from './mutations'
import {
  holdsWholeSheet,
  isActionUseRepeat,
  readPendingSheetCommands,
  usePendingSheetCommand
} from './pendingSheetCommands'

const cast = { type: 'CAST_SPELL', spellId: 'spell-1', sourceId: 'source-1' }

function pendingCache(...variables: object[]) {
  const queryClient = new QueryClient()
  const cache = queryClient.getMutationCache()
  for (const input of variables) {
    void queryClient
      .getMutationCache()
      .build(queryClient, {
        mutationKey: characterSheetCommandMutationKey('character-1', null),
        mutationFn: () => new Promise(() => undefined)
      })
      .execute(input)
  }
  return { queryClient, cache }
}

describe('pending Sheet commands', () => {
  it('reads the commands still confirming for this character only', async () => {
    const { cache } = pendingCache({ ...cast, expectedVersion: 4 })
    await waitFor(() =>
      expect(readPendingSheetCommands(cache, 'character-1', null)).toMatchObject([cast])
    )
    expect(readPendingSheetCommands(cache, 'character-2', null)).toEqual([])
  })

  it('flags only an identical action-use command as a repeat', () => {
    const pending = [{ ...cast, expectedVersion: 4 }]
    expect(isActionUseRepeat(pending, { ...cast, expectedVersion: 5 })).toBe(true)
    expect(isActionUseRepeat(pending, { ...cast, spellId: 'spell-2' })).toBe(false)
    expect(
      isActionUseRepeat([{ type: 'ADJUST_HIT_POINTS', amount: 1 }], {
        type: 'ADJUST_HIT_POINTS',
        amount: 1
      })
    ).toBe(false)
  })

  it('holds the whole Sheet only for commands that are not action uses', () => {
    expect(holdsWholeSheet([cast])).toBe(false)
    expect(holdsWholeSheet([cast, { type: 'ADJUST_HIT_POINTS' }])).toBe(true)
  })

  it('tells a control its own command is pending and leaves the others enabled', async () => {
    const { queryClient } = pendingCache({ ...cast, expectedVersion: 4 })
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    )
    const hook = renderHook(() => usePendingSheetCommand('character-1', null), { wrapper })
    await waitFor(() => expect(hook.result.current({ type: 'CAST_SPELL', ...cast })).toBe(true))
    expect(
      hook.result.current({ type: 'CAST_SPELL', spellId: 'spell-2', sourceId: 'source-1' })
    ).toBe(false)
    expect(hook.result.current({ type: 'USE_RESOURCE', resourceGrantId: 'grant-1' })).toBe(false)
    await act(async () => queryClient.clear())
  })
})

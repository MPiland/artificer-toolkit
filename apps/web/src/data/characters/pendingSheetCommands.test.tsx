import type { CharacterSheetCommandInputDto } from '@artificer-toolkit/schema/api/characterSheetCommandInputs'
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

const base = { commandId: '00000000-0000-4000-8000-000000000001', expectedVersion: 4 }
const cast = { ...base, type: 'CAST_SPELL', spellId: 'spell-1', sourceId: 'source-1' } as const
const damage = { ...base, type: 'ADJUST_HIT_POINTS', mode: 'DAMAGE', amount: 1 } as const

function pendingCache(...commands: CharacterSheetCommandInputDto[]) {
  const queryClient = new QueryClient()
  for (const command of commands) {
    void queryClient
      .getMutationCache()
      .build(queryClient, {
        mutationKey: characterSheetCommandMutationKey('character-1', null),
        mutationFn: () => new Promise(() => undefined)
      })
      .execute(command)
  }
  return { queryClient, cache: queryClient.getMutationCache() }
}

describe('pending Sheet commands', () => {
  it('reads the commands still confirming for this character only', async () => {
    const { cache } = pendingCache(cast)
    await waitFor(() =>
      expect(readPendingSheetCommands(cache, 'character-1', null)).toMatchObject([cast])
    )
    expect(readPendingSheetCommands(cache, 'character-2', null)).toEqual([])
  })

  it('flags only an identical action-use command as a repeat', () => {
    expect(isActionUseRepeat([cast], { ...cast, expectedVersion: 5 })).toBe(true)
    expect(isActionUseRepeat([cast], { ...cast, spellId: 'spell-2' })).toBe(false)
    expect(isActionUseRepeat([damage], damage)).toBe(false)
  })

  it('holds the whole Sheet only for commands that are not action uses', () => {
    expect(holdsWholeSheet([cast])).toBe(false)
    expect(holdsWholeSheet([cast, damage])).toBe(true)
  })

  it('tells a control its own command is pending and leaves the others enabled', async () => {
    const { queryClient } = pendingCache(cast)
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    )
    const hook = renderHook(() => usePendingSheetCommand('character-1', null), { wrapper })
    await waitFor(() => expect(hook.result.current(cast)).toBe(true))
    expect(
      hook.result.current({ type: 'CAST_SPELL', spellId: 'spell-2', sourceId: 'source-1' })
    ).toBe(false)
    expect(hook.result.current({ type: 'USE_RESOURCE', resourceGrantId: 'grant-1' })).toBe(false)
    await act(async () => queryClient.clear())
  })
})

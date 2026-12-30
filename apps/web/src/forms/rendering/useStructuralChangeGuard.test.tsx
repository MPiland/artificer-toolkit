import { act, renderHook, waitFor, render, screen } from '@testing-library/react'
import { MantineProvider } from '@mantine/core'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ResolvedNodeClearableForm } from '../node-map/nodeFormUtils'

const mocks = vi.hoisted(() => ({
  nativeQuery: vi.fn(),
  notification: vi.fn(),
  useConvex: vi.fn()
}))

vi.mock('convex/react', () => ({ useConvex: mocks.useConvex }))
vi.mock('@mantine/notifications', () => ({
  notifications: { show: mocks.notification }
}))
import { StructuralChangeConfirmationModal } from './StructuralChangeConfirmationModal'
import { useStructuralChangeGuard } from './useStructuralChangeGuard'

function createForm(): ResolvedNodeClearableForm<Record<string, unknown>> {
  return {
    setFieldValue: vi.fn(),
    state: { values: { selectionMode: 'DIRECT' } }
  }
}

describe('useStructuralChangeGuard', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.useConvex.mockReturnValue({ query: mocks.nativeQuery })
  })

  it.each([
    'background',
    'class',
    'feat',
    'equipment',
    'race',
    'creature',
    'spell',
    'vehicle',
    'feature',
    'proficiencyGrant',
    'facetCondition'
  ] as const)('uses native normalization for %s', async (rootMapId) => {
    mocks.nativeQuery.mockResolvedValue({ clearedPaths: [], refusedPaths: [], values: {} })
    const commit = vi.fn()
    const form = createForm()
    const { result } = renderHook(() =>
      useStructuralChangeGuard({
        form,
        rootMapId,
        rootSystemId: 'system-5e'
      })
    )

    act(() => {
      result.current.request({
        commit,
        fieldName: 'selectionMode',
        label: 'Selection mode',
        nextValue: 'REQUIRES_SUBRACE'
      })
    })

    await waitFor(() => expect(commit).toHaveBeenCalledOnce())
    expect(mocks.nativeQuery).toHaveBeenCalledOnce()
    expect(mocks.nativeQuery.mock.calls[0]?.[1]).toEqual({
      mapId: rootMapId,
      systemId: 'system-5e',
      values: { selectionMode: 'REQUIRES_SUBRACE' },
      previousValues: { selectionMode: 'DIRECT' }
    })
  })

  it('does not apply a Background edit when native normalization fails', async () => {
    mocks.nativeQuery.mockRejectedValue(new Error('offline'))
    const commit = vi.fn()
    const form = createForm()
    const { result } = renderHook(() =>
      useStructuralChangeGuard({
        form,
        rootMapId: 'background',
        rootSystemId: 'system-5e'
      })
    )

    act(() => {
      result.current.request({
        commit,
        fieldName: 'selectionMode',
        label: 'Selection mode',
        nextValue: 'REQUIRES_SUBRACE'
      })
    })

    await waitFor(() => expect(mocks.notification).toHaveBeenCalledOnce())
    expect(commit).not.toHaveBeenCalled()
    expect(form.setFieldValue).not.toHaveBeenCalled()
  })

  it('reports an unavailable native client without applying the change', async () => {
    mocks.useConvex.mockReturnValue(undefined)
    const commit = vi.fn()
    const form = createForm()
    const { result } = renderHook(() =>
      useStructuralChangeGuard({
        form,
        rootMapId: 'background',
        rootSystemId: 'system-5e'
      })
    )

    act(() => {
      result.current.request({
        commit,
        fieldName: 'selectionMode',
        label: 'Selection mode',
        nextValue: 'REQUIRES_SUBRACE'
      })
    })

    await waitFor(() => expect(mocks.notification).toHaveBeenCalledOnce())
    expect(commit).not.toHaveBeenCalled()
  })

  it('does not apply a malformed native normalization result', async () => {
    mocks.nativeQuery.mockResolvedValue({
      clearedPaths: 'not-a-path-list',
      values: {}
    })
    const commit = vi.fn()
    const form = createForm()
    const { result } = renderHook(() =>
      useStructuralChangeGuard({
        form,
        rootMapId: 'background',
        rootSystemId: 'system-5e'
      })
    )

    act(() => {
      result.current.request({
        commit,
        fieldName: 'selectionMode',
        label: 'Selection mode',
        nextValue: 'REQUIRES_SUBRACE'
      })
    })

    await waitFor(() => expect(mocks.notification).toHaveBeenCalledOnce())
    expect(commit).not.toHaveBeenCalled()
    expect(form.setFieldValue).not.toHaveBeenCalled()
  })

  it('does not apply a stale native result after the form changes', async () => {
    let resolveNormalization:
      | ((value: { clearedPaths: string[][]; refusedPaths: string[][]; values: object }) => void)
      | undefined
    mocks.nativeQuery.mockReturnValue(
      new Promise((resolve) => {
        resolveNormalization = resolve
      })
    )
    const commit = vi.fn()
    const form = createForm()
    const { result } = renderHook(() =>
      useStructuralChangeGuard({
        form,
        rootMapId: 'background',
        rootSystemId: 'system-5e'
      })
    )

    act(() => {
      result.current.request({
        commit,
        fieldName: 'selectionMode',
        label: 'Selection mode',
        nextValue: 'REQUIRES_SUBRACE'
      })
      form.state.values = { selectionMode: 'CHANGED_ELSEWHERE' }
      resolveNormalization?.({ clearedPaths: [['selectionMode']], refusedPaths: [], values: {} })
    })

    await waitFor(() => expect(mocks.notification).toHaveBeenCalledOnce())
    expect(commit).not.toHaveBeenCalled()
    expect(form.setFieldValue).not.toHaveBeenCalled()
  })

  it('keeps the old kind and its entries when the confirmation is cancelled', async () => {
    mocks.nativeQuery.mockResolvedValue({
      clearedPaths: [['results']],
      refusedPaths: [],
      values: { selectionKind: 'CHOICE' }
    })
    const commit = vi.fn()
    const values = { selectionKind: 'FIXED', results: [{ order: 1, resultKind: 'SINGLE' }] }
    const form: ResolvedNodeClearableForm<Record<string, unknown>> = {
      setFieldValue: vi.fn(),
      state: { values: structuredClone(values) }
    }
    const { result } = renderHook(() =>
      useStructuralChangeGuard({ form, rootMapId: 'spell', rootSystemId: 'system-5e' })
    )

    act(() => {
      result.current.request({
        commit,
        fieldName: 'selectionKind',
        label: 'Selection Model',
        nextValue: 'CHOICE'
      })
    })
    await waitFor(() => expect(result.current.confirmation?.clearPaths).toEqual([['results']]))
    expect(mocks.nativeQuery.mock.calls[0]?.[1]).toMatchObject({ previousValues: values })

    act(() => result.current.cancel())

    expect(result.current.confirmation).toBeUndefined()
    expect(commit).not.toHaveBeenCalled()
    expect(form.setFieldValue).not.toHaveBeenCalled()
    expect(form.state.values).toEqual(values)
  })

  it('names the fields the confirmation is about to clear', async () => {
    mocks.nativeQuery.mockResolvedValue({
      clearedLabels: ['Amount', 'Scaling'],
      clearedPaths: [['amount'], ['scaling']],
      refusedPaths: [],
      values: {}
    })
    const form: ResolvedNodeClearableForm<Record<string, unknown>> = {
      setFieldValue: vi.fn(),
      state: { values: { durationKind: 'MINUTES', amount: 10, scaling: { breakpoints: [{}] } } }
    }
    const { result } = renderHook(() =>
      useStructuralChangeGuard({ form, rootMapId: 'duration', rootSystemId: 'system-5e' })
    )
    act(() => {
      result.current.request({
        commit: vi.fn(),
        fieldName: 'durationKind',
        label: 'Duration Kind',
        nextValue: 'INSTANTANEOUS'
      })
    })
    await waitFor(() => expect(result.current.confirmation).toBeDefined())

    render(
      <MantineProvider>
        <StructuralChangeConfirmationModal guard={result.current} />
      </MantineProvider>
    )

    expect(
      await screen.findByText('Changing Duration Kind will clear Amount and Scaling.')
    ).toBeInTheDocument()
  })

  it('does not apply child-map changes without a native client', async () => {
    mocks.useConvex.mockReturnValue(undefined)
    const commit = vi.fn()
    const form = createForm()
    const { result } = renderHook(() =>
      useStructuralChangeGuard({
        form,
        rootMapId: 'feature',
        rootSystemId: 'system-5e'
      })
    )

    act(() => {
      result.current.request({
        commit,
        fieldName: 'selectionMode',
        label: 'Selection mode',
        nextValue: 'REQUIRES_SUBRACE'
      })
    })

    await waitFor(() => expect(mocks.notification).toHaveBeenCalledOnce())
    expect(commit).not.toHaveBeenCalled()
    expect(mocks.nativeQuery).not.toHaveBeenCalled()
  })
})

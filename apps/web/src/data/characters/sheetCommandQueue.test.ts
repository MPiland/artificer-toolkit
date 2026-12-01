import { describe, expect, it, vi } from 'vitest'
import { sheetCommandQueueFor } from './sheetCommandQueue'

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (error: Error) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

describe('Sheet command queue', () => {
  it('sends a command built on the same version only after the first one commits, expecting the new version', async () => {
    const enqueue = sheetCommandQueueFor({}, 'character-1')
    const first = deferred<{ streamVersion: number }>()
    let calls = 0
    const send = vi.fn((command: { expectedVersion: number }) =>
      ++calls === 1
        ? first.promise
        : Promise.resolve({ streamVersion: command.expectedVersion + 1 })
    )

    const a = enqueue({ expectedVersion: 4 }, 'convex', send)
    const b = enqueue({ expectedVersion: 4 }, 'convex', send)
    await Promise.resolve()
    expect(send).toHaveBeenCalledTimes(1)

    first.resolve({ streamVersion: 5 })
    await Promise.all([a, b])
    expect(send.mock.calls.map(([command]) => command.expectedVersion)).toEqual([4, 5])
  })

  it('rebases a command built on the version a queued command was sent against', async () => {
    const enqueue = sheetCommandQueueFor({}, 'character-1')
    const send = vi.fn(async (command: { expectedVersion: number }) => ({
      streamVersion: command.expectedVersion + 1
    }))

    await Promise.all([
      enqueue({ expectedVersion: 4 }, 'convex', send),
      enqueue({ expectedVersion: 4 }, 'convex', send),
      // The Sheet already showed version 5 when this was clicked, while the second still ran.
      enqueue({ expectedVersion: 5 }, 'convex', send)
    ])
    expect(send.mock.calls.map(([command]) => command.expectedVersion)).toEqual([4, 5, 6])
  })

  it('keeps the version of a command built after the previous one committed', async () => {
    const enqueue = sheetCommandQueueFor({}, 'character-1')
    const send = vi.fn(async (command: { expectedVersion: number }) => ({
      streamVersion: command.expectedVersion + 1
    }))

    await enqueue({ expectedVersion: 4 }, 'convex', send)
    await enqueue({ expectedVersion: 5 }, 'convex', send)
    expect(send.mock.calls.map(([command]) => command.expectedVersion)).toEqual([4, 5])
  })

  it('does not rebase across routes, whose versions are separate', async () => {
    const enqueue = sheetCommandQueueFor({}, 'character-1')
    const send = vi.fn(async (command: { expectedVersion: number }) => ({
      streamVersion: command.expectedVersion + 10
    }))

    await enqueue({ expectedVersion: 4 }, 'room', send)
    await enqueue({ expectedVersion: 4 }, 'convex', send)
    expect(send.mock.calls.map(([command]) => command.expectedVersion)).toEqual([4, 4])
  })

  it('shares one queue per owner and Character', () => {
    const owner = {}
    expect(sheetCommandQueueFor(owner, 'character-1')).toBe(
      sheetCommandQueueFor(owner, 'character-1')
    )
    expect(sheetCommandQueueFor(owner, 'character-1')).not.toBe(
      sheetCommandQueueFor(owner, 'character-2')
    )
    expect(sheetCommandQueueFor(owner, 'character-1')).not.toBe(
      sheetCommandQueueFor({}, 'character-1')
    )
  })

  it('rejects only the refused command and sends the next one with its own version', async () => {
    const enqueue = sheetCommandQueueFor({}, 'character-1')
    const send = vi
      .fn<(command: { expectedVersion: number }) => Promise<{ streamVersion: number }>>()
      .mockRejectedValueOnce(new Error('Character Sheet changed; refresh before applying.'))
      .mockResolvedValue({ streamVersion: 5 })

    const refused = enqueue({ expectedVersion: 4 }, 'convex', send)
    const next = enqueue({ expectedVersion: 4 }, 'convex', send)

    await expect(refused).rejects.toThrow('Sheet changed')
    await expect(next).resolves.toEqual({ streamVersion: 5 })
    expect(send.mock.calls.map(([command]) => command.expectedVersion)).toEqual([4, 4])
  })
})

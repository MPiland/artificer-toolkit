type Committed = { route: string; sentVersion: number; committedVersion: number }

/**
 * Runs one Character's Sheet commands one at a time, in click order, so the Sheet can stay
 * interactive while a command confirms. Every command carries the version it was built against, and
 * the server refuses a stale one. A command built before an earlier queued command of the same route
 * committed therefore expects that command's committed version: only the player's own queued
 * command moved the Sheet since, so rebasing is safe, and an outside edit in between still fails the
 * server's version check. A refused command leaves the queue free and the next one keeps its version.
 */
function createSheetCommandQueue() {
  let tail: Promise<Committed | undefined> = Promise.resolve(undefined)

  return function enqueue<
    Command extends { expectedVersion: number },
    Response extends { streamVersion: number }
  >(
    command: Command,
    route: string,
    send: (command: Command) => Promise<Response>
  ): Promise<Response> {
    const run = async (previous: Committed | undefined) => {
      const rebased =
        previous?.route === route && command.expectedVersion <= previous.sentVersion
          ? { ...command, expectedVersion: previous.committedVersion }
          : command
      const response = await send(rebased)
      const committed: Committed = {
        route,
        sentVersion: rebased.expectedVersion,
        committedVersion: response.streamVersion
      }
      return { committed, response }
    }
    const result = tail.then(run)
    tail = result.then(
      ({ committed }) => committed,
      () => undefined
    )
    return result.then(({ response }) => response)
  }
}

type SheetCommandQueue = ReturnType<typeof createSheetCommandQueue>

const queuesByOwner = new WeakMap<object, Map<string, SheetCommandQueue>>()

/**
 * The one queue of a Character's Sheet commands for this app (the owner is its query client), shared
 * by every component that sends one, so two controls in different components still serialize.
 */
export function sheetCommandQueueFor(owner: object, characterId: string): SheetCommandQueue {
  const queues = queuesByOwner.get(owner) ?? new Map<string, SheetCommandQueue>()
  queuesByOwner.set(owner, queues)
  const queue = queues.get(characterId) ?? createSheetCommandQueue()
  queues.set(characterId, queue)
  return queue
}

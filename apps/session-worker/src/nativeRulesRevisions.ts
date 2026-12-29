import {
  MAX_LIVE_SESSION_RULES_REVISIONS,
  type LiveSessionRulesRevisions
} from '@artificer-toolkit/schema/api/liveSessionRulesRevisions'

/** A command stopped before it wrote anything, so the same command can be sent again. */
export class RetryableCommandError extends Error {}

/**
 * An input the command read changed while it was being prepared (a GM edit landed between two reads).
 * Preparation writes nothing durable, so the room prepares again from fresh inputs.
 */
export class RulesRevisionChangedError extends RetryableCommandError {}

/**
 * Content was edited and the snapshot build Convex scheduled for the edit has not finished. The room
 * waits for it and prepares again (`retryPreparation`).
 */
export class ContentSnapshotBuildPendingError extends RetryableCommandError {}

/** Keep one consistent view of the inputs read across paged and nested captures. */
export function mergeNativeRulesRevisions(
  current: LiveSessionRulesRevisions,
  incoming: LiveSessionRulesRevisions
): LiveSessionRulesRevisions {
  const revisions = new Map<string, LiveSessionRulesRevisions[number]>(
    current.map((observation) => [`${observation.scope}:${observation.id}`, observation])
  )
  for (const observation of incoming) {
    const key = `${observation.scope}:${observation.id}`
    const previous = revisions.get(key)
    if (previous && previous.revision !== observation.revision)
      throw new RulesRevisionChangedError(
        `Live rules revision changed during preparation. ${key} was ${previous.revision}, now ${observation.revision}.`
      )
    revisions.set(key, observation)
  }
  if (revisions.size > MAX_LIVE_SESSION_RULES_REVISIONS)
    throw new Error('Live rules revisions exceed the supported bound.')
  return [...revisions.values()]
}

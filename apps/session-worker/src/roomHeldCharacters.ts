import { readRunActors, readRunState } from '@artificer-toolkit/encounter-persistence/documents'
import type { RoomEncounterStore } from './roomEncounterStore.js'

/**
 * The Characters the room's ACTIVE Runs hold as live actors: those whose play and active effects the
 * room owns, as Convex's `liveCharacterHolds` fences them. A room holds one Campaign's Runs.
 */
export async function heldCharacterIds(store: RoomEncounterStore): Promise<Set<string>> {
  const held = new Set<string>()
  for (const run of store.documents('encounterRuns')) {
    const state = readRunState(run)
    if (state.status !== 'ACTIVE') continue
    for (const actor of await readRunActors({ db: store.store }, state))
      if (actor.kind === 'CHARACTER' && actor.frozenState === null) held.add(actor.sourceId)
  }
  return held
}

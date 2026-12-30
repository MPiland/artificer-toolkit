import type { EncounterRunState } from '@artificer-toolkit/schema/projections/encounterRunState'
import { removeRunActorControllers } from './actorControllers.js'
import { freezeEncounterCharacterActor, readCharacterPlayProjection } from './characterStates.js'
import { readRunActors } from './documents.js'
import { discardPendingTurnDecision, turnDecisionNeedsDepartedCharacter } from './occurrenceVoid.js'
import type { EncounterProjectionTransaction } from './ports.js'
import type { EncounterWriteContext } from './store.js'

/**
 * One open Run's departures against current Campaign truth: an unfrozen Character actor whose
 * assignment is gone freezes at its current play values, and controllers who are no longer members
 * are unlisted. A pending turn decision was prepared with the departing Character, so it is discarded
 * and the GM starts or ends that turn again without them. Convex applies it at room release and the
 * room on authorization reload, so both owners of a Run end in the same state. It runs before
 * `removeMissingCharacterActors`: removal projects every remaining actor, which an unfrozen
 * unassigned one would fail, while a Character that no longer exists has no play record to freeze
 * from and is left to that removal. Returns whether it discarded a decision.
 */
export async function reconcileRunActorDepartures(
  ctx: EncounterProjectionTransaction & EncounterWriteContext,
  state: EncounterRunState,
  departures: {
    ownerUserId: string
    isDeparted: (userId: string) => boolean
    isUnassigned: (characterId: string) => boolean
    isMissing: (characterId: string) => Promise<boolean>
  }
): Promise<boolean> {
  let departed = false
  for (const actor of await readRunActors(ctx, state)) {
    if (actor.kind !== 'CHARACTER' || actor.frozenState || !departures.isUnassigned(actor.sourceId))
      continue
    departed = true
    if (await departures.isMissing(actor.sourceId)) continue
    const play = await ctx.db
      .query('characterPlayStates')
      .withIndex('by_characterId', (q) => q.eq('characterId', actor.sourceId))
      .unique()
    if (!play) throw new Error('Character play record is missing.')
    await freezeEncounterCharacterActor(ctx, actor, await readCharacterPlayProjection(ctx, play))
  }
  await removeRunActorControllers(ctx, state, departures.isDeparted)
  // An actor frozen earlier may still be counted by a decision that was pending then.
  if (
    !departed &&
    !(await turnDecisionNeedsDepartedCharacter(ctx, state.id, await readRunActors(ctx, state)))
  )
    return false
  return discardPendingTurnDecision(ctx, state.id, departures.ownerUserId)
}

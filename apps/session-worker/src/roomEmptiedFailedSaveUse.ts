import { readEncounterCharacterPlay } from '@artificer-toolkit/encounter-persistence/characterPlay'
import { readRunActor, readRunState } from '@artificer-toolkit/encounter-persistence/documents'
import { readPendingSnapshot } from '@artificer-toolkit/encounter-persistence/pendingSnapshots'
import type { EncounterReadTransaction } from '@artificer-toolkit/encounter-persistence/ports'
import { emptiedFailedSaveUse } from '@artificer-toolkit/rules-runtime/encounterFailedSaveChoice'
import { waitingFailedSavePins } from '@artificer-toolkit/rules-runtime/encounterSealedCharacters'
import type { ResolveRuleOccurrenceInputDto } from '@artificer-toolkit/schema/api/encounterRuleCommands'

/**
 * The name of the use an answer picks to turn a failed save into a success when a Sheet change emptied
 * it while the choice waited, read before the answer commits. Null for every other answer.
 */
export async function readEmptiedFailedSaveUse(
  ctx: EncounterReadTransaction,
  { occurrenceId, resolution }: Pick<ResolveRuleOccurrenceInputDto, 'occurrenceId' | 'resolution'>
): Promise<string | null> {
  const picked = resolution.kind === 'AREA_FAILED_SAVE_CHOICE' ? resolution.decision : resolution
  if (picked.kind !== 'OPTION' && picked.kind !== 'USE') return null
  const { optionId } = picked
  const occurrence = await ctx.db
    .query('encounterRuleOccurrences')
    .withIndex('by_publicId', (q) => q.eq('id', occurrenceId.toLowerCase()))
    .unique()
  if (occurrence?.state !== 'PENDING') return null
  const snapshot = await readPendingSnapshot(ctx, occurrence)
  const pin =
    snapshot &&
    waitingFailedSavePins(snapshot).find(({ options }) =>
      options.some(({ useOptionId }) => useOptionId === optionId)
    )
  if (!pin?.character) return null
  const run = await ctx.db
    .query('encounterRuns')
    .withIndex('by_publicId', (q) => q.eq('id', occurrence.encounterId))
    .unique()
  if (!run) throw new Error('Encounter Run was not found.')
  const actor = await readRunActor(ctx, readRunState(run), pin.targetActorId)
  if (actor.kind !== 'CHARACTER') throw new Error('The offered Character is unavailable.')
  const play = await readEncounterCharacterPlay(ctx, actor.sourceId)
  return (
    play && emptiedFailedSaveUse(pin, optionId, ctx.ports.readCharacterPlay(play).resourceUsage)
  )
}

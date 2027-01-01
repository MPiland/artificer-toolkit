import {
  EncounterDomainRejection,
  rejectDomain
} from '@artificer-toolkit/encounter-persistence/domainRejections'
import { readPendingSnapshot } from '@artificer-toolkit/encounter-persistence/pendingSnapshots'
import { buildMovementTarget } from '@artificer-toolkit/rules-runtime/encounterMovementTargets'
import {
  encounterSealedCharacters,
  sealedCharacterChanged
} from '@artificer-toolkit/rules-runtime/encounterSealedCharacters'
import { liveSessionCharacterRulesScope } from '@artificer-toolkit/schema/api/liveSessionEncounterCaptureBundle'
import {
  liveSessionEncounterRulesInputSchema,
  type LiveSessionEncounterRulesInput,
  type LiveSessionEncounterRulesRequest
} from '@artificer-toolkit/schema/api/liveSessionEncounterRules'
import type { ServerRuleExecutionPendingSnapshotDto } from '@artificer-toolkit/schema/shared/ruleExecutionPendingSnapshots'

import { LiveSessionDomainRejectionError } from './liveSessionRoutes.js'
import { readNativeLiveActorsAndEffects } from './nativeEncounterTargets.js'
import { RetryableCommandError } from './nativeRulesRevisions.js'
import { roomLiveCaptureReads } from './roomLiveCaptureReads.js'

type DecisionReads = Parameters<typeof roomLiveCaptureReads>[0] & {
  scope: Omit<LiveSessionEncounterRulesInput, 'request'>
  occurrenceId: string
}

const CHANGED = 'This character changed while the save was waiting. The GM can cancel it and'

function staleDecisionMessage(
  context: ServerRuleExecutionPendingSnapshotDto['applicationContext']
) {
  switch (context.kind) {
    case 'ENCOUNTER_SPATIAL_MOVEMENT':
    case 'ENCOUNTER_MOVEMENT_REACTION':
    case 'ENCOUNTER_MOVEMENT_PASSAGE_CHOICE':
    case 'ENCOUNTER_CONTEST_CHECK':
      return `${CHANGED} move the token again.`
    case 'ENCOUNTER_DAMAGE_SAVE_CHECK':
    case 'ENCOUNTER_D20_WINDOW':
      return `${CHANGED} settle the save by hand.`
    default:
      return 'root' in context && context.root.commandType === 'START'
        ? `${CHANGED} start the Encounter again.`
        : `${CHANGED} end the turn again.`
  }
}

/**
 * Why the waiting decision fits no answer any more: a Character it was sealed against is no longer
 * as it was, by its Sheet, its Builder or its Campaign. Null while every one still matches.
 */
export async function readStaleDecision(input: DecisionReads): Promise<string | null> {
  const occurrence = await input.ctx.db
    .query('encounterRuleOccurrences')
    .withIndex('by_publicId', (q) => q.eq('id', input.occurrenceId.toLowerCase()))
    .unique()
  if (occurrence?.state !== 'PENDING' || occurrence.encounterId !== input.scope.encounterId)
    return null
  const snapshot = await readPendingSnapshot(input.ctx, occurrence)
  const sealed = snapshot ? encounterSealedCharacters(snapshot) : []
  if (!snapshot || !sealed.length) return null
  const captures = roomLiveCaptureReads(input)
  const capture = (request: LiveSessionEncounterRulesRequest) =>
    captures.encounterRules(liveSessionEncounterRulesInputSchema.parse({ ...input.scope, request }))
  const inputs = await capture({ kind: 'INPUTS' })
  if (inputs.kind !== 'INPUTS') throw new Error('Encounter inputs are unavailable.')
  const { state } = inputs
  const { actors, activeEffectsByActorId } = await readNativeLiveActorsAndEffects({
    state,
    capture
  })
  for (const character of sealed) {
    const actor = actors.find(({ id }) => id === character.actorId)
    if (actor?.kind !== 'CHARACTER') continue
    const live = buildMovementTarget({
      actor,
      activeEffects: activeEffectsByActorId.get(actor.id)!,
      gameSystemId: state.gameSystemId,
      campaignId: state.campaignId,
      characterFacts: await captures.prepareCharacter(
        liveSessionCharacterRulesScope(input.scope, actor)
      )
    })
    if (sealedCharacterChanged(character, live))
      return staleDecisionMessage(snapshot.applicationContext)
  }
  return null
}

/** Runs the answer to a waiting decision; one that failed because it went stale is refused as such. */
export async function answeringDecision<T>(
  input: DecisionReads,
  answer: () => Promise<T>
): Promise<T> {
  try {
    return await answer()
  } catch (error) {
    if (
      error instanceof EncounterDomainRejection ||
      error instanceof LiveSessionDomainRejectionError ||
      error instanceof RetryableCommandError
    )
      throw error
    const stale = await readStaleDecision(input)
    if (stale) rejectDomain('DECISION_STALE', stale)
    throw error
  }
}

import { effectFailedSaveDiscovery } from '@artificer-toolkit/rules-runtime/encounterEffectFailedSave'
import type { SpentFailedSaveUse } from '@artificer-toolkit/rules-runtime/encounterFailedSaveDiscovery'
import type { EncounterFailedSaveChoicePinDto } from '@artificer-toolkit/schema/shared/ruleExecutionFailedSaveChoice'
import type { ServerRuleExecutionPendingApplicationContextDto } from '@artificer-toolkit/schema/shared/ruleExecutionPendingApplication'

import type { AreaPlanBase, AreaPrepared, MovementTargets } from './nativeAreaPreparation.js'
import { targetPoolLabels } from './nativeCharacterPools.js'

/**
 * Looks up, once its save has failed, what the prepared action's target may turn it into a success
 * with. `spent` are the uses its earlier saves of the same action took; `answering` an offer already
 * made reads its sources as they are now, emptied or not.
 */
export function discoverNativeFailedSaveChoice(
  input: Pick<AreaPlanBase, 'state' | 'capture'>,
  { targetFacts, effectSource }: Pick<AreaPrepared, 'targetFacts' | 'effectSource'>,
  {
    spent = [],
    answering = false
  }: { spent?: readonly SpentFailedSaveUse[]; answering?: boolean } = {}
) {
  const discover = effectFailedSaveDiscovery({
    encounter: input.state,
    definitions: {
      requireCurrent: async (definitionId) => {
        const response = await input.capture({ kind: 'DEFINITION', definitionId })
        if (response.kind !== 'DEFINITION' || !response.definition)
          throw new Error('The failed-save choice definition is unavailable.')
        return response.definition
      }
    },
    loadLive: async () => targetFacts,
    poolLabels: targetPoolLabels
  })
  return () =>
    discover({ target: targetFacts, definition: null, saveSource: effectSource, spent, answering })
}

/** What the target of an offer already made may use now; the offer's choice graph must still be held. */
export async function currentNativeFailedSaveChoice(
  input: Parameters<typeof discoverNativeFailedSaveChoice>[0],
  prepared: Parameters<typeof discoverNativeFailedSaveChoice>[1],
  spent: readonly SpentFailedSaveUse[] = []
) {
  const candidate = await discoverNativeFailedSaveChoice(input, prepared, {
    spent,
    answering: true
  })()
  if (!candidate) throw new Error('The failed-save choice evidence is stale.')
  return candidate
}

/** The failed-save offer a single-target action holds, or held before the roll it waits on now. */
export function heldFailedSaveChoicePin({
  pause,
  twoPhase
}: Pick<
  Extract<ServerRuleExecutionPendingApplicationContextDto, { kind: 'ENCOUNTER_ACTION' }>,
  'pause' | 'twoPhase'
>) {
  if (pause?.kind === 'FAILED_SAVE_CHOICE') return pause.payload.pin
  return twoPhase?.phase === 'OUTCOME' ? twoPhase.failedSaveChoice?.pin : null
}

/**
 * The creatures of a pending action as its failed-save offers left them: a Character whose Sheet
 * changed since stands with the offered pools' uses as they were sealed, and with everything else as it
 * is now. What the pending action was sealed against is compared with these, so spending an offered
 * pool while its holder decides does not refuse the answer. Null when no offer was made to a Character.
 */
export async function movementTargetsAsOffered(
  movementTargets: ReadonlyMap<string, MovementTargets>,
  pins: readonly (EncounterFailedSaveChoicePinDto | null | undefined)[],
  loadTarget: AreaPlanBase['loadTarget']
): Promise<Map<string, MovementTargets> | null> {
  const offered = new Map(movementTargets)
  const replaced = new Set<string>()
  for (const pin of pins) {
    const target = pin?.character ? movementTargets.get(pin.targetActorId) : undefined
    if (!pin?.character || !target || replaced.has(pin.targetActorId)) continue
    replaced.add(pin.targetActorId)
    offered.set(pin.targetActorId, await loadTarget(target.actor, pin.character))
  }
  return replaced.size > 0 ? offered : null
}

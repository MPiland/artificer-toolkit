import type { ActiveRuleEffectRecord } from '@artificer-toolkit/schema/projections/activeRuleEffectPersistence'
import { createCharacterResourceOwnerKey } from '@artificer-toolkit/shared/character'
import type { EncounterFailedSaveChoicePinDto } from '@artificer-toolkit/schema/shared/ruleExecutionFailedSaveChoice'
import { resourceOwner } from '@artificer-toolkit/rules-runtime/character/characterNativeActionResources'
import { prepareCharacterSheetFromContext } from '@artificer-toolkit/rules-runtime/character/sheetPreparation'
import type { MovementTarget } from '@artificer-toolkit/rules-runtime/encounterMovementTargets'
import { withPoolUsed } from '@artificer-toolkit/rules-runtime/encounterMechanicsBatchPlan'

import type { PreparedLiveCharacterSheet } from './nativeCharacterRules.js'
import { projectRoomCharacterSheet } from './roomCharacterSheetProjection.js'

/** Names a Character's Sheet pools. The Sheet is projected only when a pool needs its name. */
export function characterPoolLabels(
  facts: PreparedLiveCharacterSheet,
  activeEffects: ActiveRuleEffectRecord[]
) {
  let names: ReadonlyMap<string, string> | undefined
  return (poolId: string) =>
    (names ??= new Map(
      projectRoomCharacterSheet(facts, activeEffects).resources.items.map((item) => [
        item.id,
        item.label
      ])
    )).get(poolId)
}

/** Names the Sheet pools of the creature that failed a save; a Creature has none. */
export const targetPoolLabels = ({
  characterFacts,
  activeEffects
}: Pick<MovementTarget<PreparedLiveCharacterSheet>, 'characterFacts' | 'activeEffects'>) =>
  characterFacts ? characterPoolLabels(characterFacts, activeEffects) : () => undefined

/**
 * The Character as its failed save was offered its pools: their uses and the Sheet version as the offer
 * sealed them, and everything else as it is now.
 */
export async function characterAsOffered(
  facts: PreparedLiveCharacterSheet,
  offered: NonNullable<EncounterFailedSaveChoicePinDto['character']>
): Promise<PreparedLiveCharacterSheet> {
  const { character, sheetState, campaignContext, builderPreparation, prepared, active } = facts
  const resourceUsage = offered.pools.reduce<(typeof sheetState)['resourceUsage']>(
    (rows, { poolId, used }) => {
      if (used === null)
        return rows.filter((row) => createCharacterResourceOwnerKey(row.owner) !== poolId)
      const pool = facts.ruleEvaluation.output.resources.find((entry) => entry.poolId === poolId)
      return pool
        ? withPoolUsed(
            rows,
            { owner: resourceOwner(pool), used },
            {
              characterId: active.id,
              userId: character.userId,
              occurredAt: active.updatedAt
            }
          )
        : rows
    },
    sheetState.resourceUsage
  )
  const offeredSheetState = { ...sheetState, resourceUsage }
  return {
    ...facts,
    active: { ...active, play: { ...active.play, streamVersion: offered.streamVersion } },
    sheetState: offeredSheetState,
    ...(await prepareCharacterSheetFromContext({
      character,
      context: prepared.context,
      sheetState: offeredSheetState,
      campaignContext,
      builderPreparation
    }))
  }
}

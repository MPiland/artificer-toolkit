import type { CharacterRulePolicyOutput } from '@artificer-toolkit/schema/api/characterRules'
import type {
  EncounterRunActorState,
  EncounterRunCharacterActorState
} from '@artificer-toolkit/schema/projections/encounterRunState'

/** A Character's pools as its Sheet holds them, and the name the Sheet lists each under. */
export type EncounterCharacterSheetPools = {
  resources: CharacterRulePolicyOutput['resources']
  /** Undefined for a pool the Sheet does not list. */
  label(poolId: string): string | undefined
}

export type EncounterCharacterPools = EncounterCharacterSheetPools & { gameSystemId: string }

/** Reads a Character actor's pools from its Sheet; null when its rules are unavailable. */
export type EncounterCharacterPoolReader = (
  actor: EncounterRunCharacterActorState
) => Promise<EncounterCharacterSheetPools | null>

/**
 * The pools whose turn resets the entering actor's turn start runs: a Character's own, whichever of
 * its features, options, feats, items, companions and spells they come from. A Creature holds its
 * uses on its Encounter actor, and a Character who left the Campaign (D81) resets nothing.
 */
export async function enteringCharacterPools(input: {
  actorId: string
  actors: readonly EncounterRunActorState[]
  gameSystemId: string
  readCharacterPools: EncounterCharacterPoolReader
}): Promise<EncounterCharacterPools | null> {
  const actor = input.actors.find(({ id }) => id === input.actorId)
  if (actor?.kind !== 'CHARACTER' || actor.frozenState) return null
  const pools = await input.readCharacterPools(actor)
  return pools && { ...pools, gameSystemId: input.gameSystemId }
}

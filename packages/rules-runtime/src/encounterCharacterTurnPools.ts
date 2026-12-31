import type { CharacterRulePolicyOutput } from '@artificer-toolkit/schema/api/characterRules'
import type {
  EncounterRunActorState,
  EncounterRunCharacterActorState
} from '@artificer-toolkit/schema/projections/encounterRunState'

export type EncounterCharacterPools = {
  gameSystemId: string
  resources: CharacterRulePolicyOutput['resources']
}

/** Reads a Character actor's pools as its Sheet holds them; null when its rules are unavailable. */
export type EncounterCharacterPoolReader = (
  actor: EncounterRunCharacterActorState
) => Promise<CharacterRulePolicyOutput['resources'] | null>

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
  const resources = await input.readCharacterPools(actor)
  return resources && { gameSystemId: input.gameSystemId, resources }
}

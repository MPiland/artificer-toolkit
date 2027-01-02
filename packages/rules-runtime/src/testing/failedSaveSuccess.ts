import {
  AUTHORING_SELECTION_KIND,
  GRANT_KIND,
  MODIFIER_KIND,
  MODIFIER_SCOPE_KIND
} from '@artificer-toolkit/shared/core'
import type { ModifierGrantAuthored } from '@artificer-toolkit/shared/authored'
import type { EncounterRunActorState } from '@artificer-toolkit/schema/projections/encounterRunState'
import { srdSystemRecord } from '@artificer-toolkit/source-data/srd/vocabulary.js'

import {
  discoverEncounterFailedSaveChoiceCandidate,
  type EncounterFailedSaveChoiceCandidate
} from '../encounterFailedSaveDiscovery.js'
import { withEncounterHolderDefense } from '../encounterHolderDefense.js'
import type { CharacterMovementFacts, MovementTarget } from '../encounterMovementTargets.js'
import {
  SRD_SYSTEM_ID,
  srdActorRules,
  srdCreatureTarget,
  srdDefinitions
} from './dnd5eSrdEncounter.js'

/** The modifier an author picks to let its holder turn a failed save into a success (D245). */
export const failedSaveSuccessGrant = (
  id: string,
  restrictions?: ModifierGrantAuthored['restrictions']
) => ({
  id,
  order: 0,
  grantKind: GRANT_KIND.MODIFIER_GRANT,
  selectionKind: AUTHORING_SELECTION_KIND.GRANTED,
  scope: MODIFIER_SCOPE_KIND.GLOBAL,
  modifierKind: MODIFIER_KIND.ENABLE,
  valueDomainCode: 'FAILED_SAVE_SUCCESS' as const,
  domain: {},
  ...(restrictions ? { restrictions } : {})
})

type Discovery = Parameters<typeof discoverEncounterFailedSaveChoiceCandidate>[0]

/** What the target's failed save is offered, its grants read for the state it is in as an Encounter reads them. */
export async function discoverTargetFailedSave<Facts extends CharacterMovementFacts>(input: {
  target: MovementTarget<Facts>
  actors: readonly EncounterRunActorState[]
  saveSource?: Discovery['saveSource']
  poolLabel?: Discovery['poolLabel']
  answering?: boolean
}): Promise<EncounterFailedSaveChoiceCandidate | null> {
  return discoverEncounterFailedSaveChoiceCandidate({
    encounter: { gameSystemId: SRD_SYSTEM_ID },
    target: await withEncounterHolderDefense({
      target: input.target,
      gameSystemId: SRD_SYSTEM_ID,
      definitions: srdDefinitions,
      speedDefinitions: srdSystemRecord.speeds,
      runEffectsByActorId: new Map(),
      readTurnMovedFeet: async () => 0,
      readHeldConcentrationCount: async () => 0
    }),
    actorRules: srdActorRules(input.actors),
    saveSource: input.saveSource ?? { creatureTypeIds: [] },
    poolLabel: input.poolLabel ?? (() => undefined),
    answering: input.answering,
    spent: [],
    definitions: srdDefinitions
  })
}

/** What a Creature's failed save is offered from its own Features. */
export const discoverCreatureFailedSave = (
  actor: EncounterRunActorState,
  options: Omit<Parameters<typeof discoverTargetFailedSave>[0], 'target' | 'actors'> & {
    actors?: readonly EncounterRunActorState[]
  } = {}
) =>
  discoverTargetFailedSave({
    ...options,
    target: srdCreatureTarget(actor),
    actors: options.actors ?? [actor]
  })

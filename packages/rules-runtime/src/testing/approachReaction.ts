import type { CreatureAuthored } from '@artificer-toolkit/shared/subjects/authored'

import { creatureFeature } from './dnd5eSrdEncounter.js'

/** `creature` whose `label` action is a homebrew Reaction taken when a creature enters its reach. */
export function approachReactionCreature(
  creature: CreatureAuthored,
  label: string
): CreatureAuthored {
  const feature = creatureFeature(creature, label)
  const [effect] = feature.effects ?? []
  if (effect?.invocation.kind !== 'ACTION' || effect.invocation.triggerCode === 'CHECK')
    throw new Error(`${creature.label} has no ${label} action.`)
  return {
    ...creature,
    features: creature.features.map((entry) =>
      entry.id !== feature.id
        ? entry
        : {
            ...feature,
            effects: [
              {
                ...effect,
                invocation: {
                  ...effect.invocation,
                  activation: { code: 'REACTION', amount: 1 },
                  reactionTrigger: {
                    kind: 'MOVEMENT',
                    stage: 'ENTER_REACH',
                    perceptionRequirement: null,
                    movementInterruption: null
                  }
                }
              }
            ]
          }
    )
  } as CreatureAuthored
}

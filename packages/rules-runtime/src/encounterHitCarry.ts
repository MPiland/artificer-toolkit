import type {
  CharacterHitPointOutcomeApplication,
  CharacterRuleActionApplication
} from './characterRuleActionSystemAdapter.js'
import type { prepareNativeActionTest } from './encounterActionExecution.js'
import { encounterActorBody } from './encounterActorBody.js'
import {
  applyDamageInterceptions,
  interceptionsAfterSettling,
  type HeldDamageInterception
} from './encounterDamageInterception.js'

/** A creature as a hit of an action finds it: what its outcome reads, and what may still keep it up. */
export type EncounterHitTarget = {
  binding: Parameters<typeof prepareNativeActionTest>[0]['binding']
  damageInterceptions: readonly HeldDamageInterception[]
  /** It takes no damage (`encounterActorBody`). */
  invulnerable: boolean
}

/** The creature an action was prepared against, before any of its hits landed. */
export function encounterHitTarget(prepared: {
  binding: EncounterHitTarget['binding']
  target: { snapshot: unknown }
  targetFacts: Pick<EncounterHitTarget, 'damageInterceptions'>
}): EncounterHitTarget {
  return {
    binding: prepared.binding,
    damageInterceptions: prepared.targetFacts.damageInterceptions,
    invulnerable: encounterActorBody(prepared.target).invulnerable
  }
}

/**
 * What an action that may hit a creature more than once carries from one hit to the next. A hit is
 * settled as the commit settles it (`applyDamageInterceptions`), so the next one finds the hit points
 * and the interceptions the commit will find.
 */
export function createEncounterHitCarry() {
  const left = new Map<string, EncounterHitTarget>()
  /** What the creature's earlier hits left, or `unhit` when this is its first. */
  const next = (actorId: string, unhit: EncounterHitTarget) => left.get(actorId) ?? unhit
  return {
    next,
    land(
      actorId: string,
      unhit: EncounterHitTarget,
      applications: readonly CharacterRuleActionApplication[]
    ) {
      const found = next(actorId, unhit)
      const settled = applyDamageInterceptions({
        applications,
        currentHitPoints: found.binding.currentHitPoints,
        temporaryHitPoints: found.binding.temporaryHitPoints,
        interceptions: found.damageInterceptions,
        invulnerable: found.invulnerable
      })
      const last = settled
        .filter(
          (application): application is CharacterHitPointOutcomeApplication =>
            'afterCurrentHitPoints' in application
        )
        .pop()
      left.set(actorId, {
        ...found,
        damageInterceptions: interceptionsAfterSettling(found.damageInterceptions, settled),
        ...(last && {
          binding: {
            ...found.binding,
            currentHitPoints: last.afterCurrentHitPoints,
            temporaryHitPoints: last.afterTemporaryHitPoints
          }
        })
      })
    }
  }
}

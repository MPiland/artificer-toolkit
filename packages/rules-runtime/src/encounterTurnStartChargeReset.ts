import type { EncounterActorRuleOutput } from '@artificer-toolkit/schema/api/encounterActorRules'
import type { EncounterProjectionActorInput } from '@artificer-toolkit/schema/projections/encounterProjectionInput'
import type { TurnStartChargeResetDto } from '@artificer-toolkit/schema/shared/ruleExecutionTurnResources'
import { checksumRuleDocument } from '@artificer-toolkit/shared/rules'

import { findEncounterFeatureResource } from './encounterActorRuleOutput.js'
import type { EncounterCharacterPools } from './encounterCharacterTurnPools.js'
import {
  featureChargeUsed,
  snapshotFeatureDefinitions,
  withFeatureChargeUsed
} from './encounterActorState.js'
import { EncounterConflictError } from './encounterErrors.js'

function actorCurrentnessChecksum(actor: EncounterProjectionActorInput): string {
  return checksumRuleDocument({
    id: actor.id,
    sourceId: actor.sourceId,
    sourceRevision: actor.kind === 'CHARACTER' ? null : actor.sourceRevision,
    systemId: actor.systemId,
    snapshot: actor.snapshot,
    resources: actor.resources
  })
}

/**
 * Stages a full restore of each spent charge of the entering actor that resets at the start of its
 * turn: a Creature's Feature uses, which the staged actor carries, or a Character's pools, which the
 * commit writes to the Character.
 */
export function stageTurnStartChargeResets<TActor extends EncounterProjectionActorInput>(input: {
  actorId: string
  actors: readonly TActor[]
  actorRules: EncounterActorRuleOutput
  /** The entering actor's pools when it is a Character. */
  characterPools: EncounterCharacterPools | null
}): { resets: readonly TurnStartChargeResetDto[]; resetActor: TActor | null } {
  const owner = input.actors.find((actor) => actor.id === input.actorId)
  if (owner?.kind === 'CHARACTER')
    return {
      resets: [...(input.characterPools?.resources ?? [])]
        .filter(
          (pool) => pool.resetKind === 'TURN_START' && pool.maximum !== null && pool.rawUsed > 0
        )
        .sort((left, right) => left.poolId.localeCompare(right.poolId))
        .map((pool, ordinal): TurnStartChargeResetDto => ({
          ordinal,
          actorId: owner.id,
          poolId: pool.poolId,
          chargeId: pool.chargeId,
          beforeUsed: pool.rawUsed,
          afterUsed: 0
        })),
      resetActor: null
    }
  if (!owner || owner.kind !== 'CREATURE') return { resets: [], resetActor: null }
  let reset = owner
  const resets: TurnStartChargeResetDto[] = []
  for (const feature of [...snapshotFeatureDefinitions(owner)].sort((left, right) =>
    left.id.localeCompare(right.id)
  )) {
    const charge = feature.charges
    if (!charge || !('resetKind' in charge) || charge.resetKind !== 'TURN_START') continue
    const resource = findEncounterFeatureResource(input.actorRules, owner.id, feature.id)
    if (
      !resource ||
      resource.maximum === null ||
      resource.used < 0 ||
      resource.used > resource.maximum
    )
      throw new EncounterConflictError('Start-of-turn charge state is stale.')
    if (resource.used === 0) continue
    resets.push({
      ordinal: resets.length,
      actorId: owner.id,
      actorCurrentnessChecksum: actorCurrentnessChecksum(owner),
      ownerFeatureId: feature.id,
      chargeId: charge.id,
      beforeUsed: resource.used,
      afterUsed: 0
    })
    reset = { ...reset, resources: withFeatureChargeUsed(reset, feature.id, 0) }
  }
  return { resets, resetActor: resets.length > 0 ? reset : null }
}

/**
 * Reapplies staged Feature resets to the current actors, and refuses a plan the actor has moved past.
 * A Character pool's reset is not an actor write, so it is left to the Character's own usage.
 */
export function applyStagedTurnStartChargeResets<
  TActor extends EncounterProjectionActorInput
>(input: {
  actors: readonly TActor[]
  resets: readonly TurnStartChargeResetDto[]
}): readonly TActor[] {
  const featureResets = input.resets.flatMap((reset) => ('ownerFeatureId' in reset ? [reset] : []))
  const actorIds = [...new Set(featureResets.map((reset) => reset.actorId))].sort()
  return actorIds.map((actorId) => {
    const expected = featureResets
      .filter((reset) => reset.actorId === actorId)
      .sort((left, right) => left.ordinal - right.ordinal)
    const owner = input.actors.find((actor) => actor.id === actorId)
    if (!owner || owner.kind !== 'CREATURE')
      throw new EncounterConflictError('Start-of-turn charge reset owner is unavailable.')
    if (
      expected.some((reset) => reset.actorCurrentnessChecksum !== actorCurrentnessChecksum(owner))
    )
      throw new EncounterConflictError('Start-of-turn charge reset owner is stale.')
    const features = snapshotFeatureDefinitions(owner)
    return expected.reduce((actor, reset) => {
      const charge = features.find((feature) => feature.id === reset.ownerFeatureId)?.charges
      if (
        !charge ||
        !('resetKind' in charge) ||
        charge.resetKind !== 'TURN_START' ||
        charge.id !== reset.chargeId ||
        featureChargeUsed(actor, reset.ownerFeatureId) !== reset.beforeUsed
      )
        throw new EncounterConflictError('Start-of-turn charge reset plan is stale.')
      return {
        ...actor,
        resources: withFeatureChargeUsed(actor, reset.ownerFeatureId, reset.afterUsed)
      }
    }, owner)
  })
}

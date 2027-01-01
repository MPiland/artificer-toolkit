import type { AuthoredPublicationDocument } from '@artificer-toolkit/schema/api/authoredPublication'
import type { EncounterActorRuleOutput } from '@artificer-toolkit/schema/api/encounterActorRules'
import type {
  CharacterGrantFoldOutput,
  GrantSourceQualifier
} from '@artificer-toolkit/schema/api/characterGrantFoldRules'
import type { ChargeUseDto } from '@artificer-toolkit/schema/shared/charge'
import type { EncounterFeatureResourceReceiptDto } from '@artificer-toolkit/schema/shared/ruleExecutionMechanics'
import type { FailedSaveChoiceSourceDto } from '@artificer-toolkit/schema/shared/ruleExecutionFailedSaveChoice'
import type { CharacterResourceOwnerKey } from '@artificer-toolkit/shared/character'

import { resourceOwner } from './character/characterNativeActionResources.js'
import {
  holderStateSourceQualifier,
  sourceQualifierAdmits,
  type EncounterHolderState,
  type GrantSource
} from './grantRestrictions.js'
import { findEncounterFeatureResource } from './encounterActorRuleOutput.js'
import { snapshotFeatureDefinitions } from './encounterActorState.js'
import type { MovementTarget } from './encounterMovementTargets.js'

/** A System's reasons to refuse publishing the grant: where play would never offer it. */
export interface FailedSavePublicationAdapter {
  gameSystemId: string
  refusals: (
    subject: AuthoredPublicationDocument,
    /** An item's own charges, or those it inherits from its base item. */
    itemCharges?: ChargeUseDto
  ) => { code: 'custom'; path: (string | number)[]; message: string }[]
}

/** The uses a source's own pool spends to turn one failed save into a success. */
const FAILED_SAVE_SUCCESS_COST = 1

type FoldedModifier = CharacterGrantFoldOutput['modifiers'][number]

/** A grant that lets its holder turn a failed save into a success, whose holder restrictions hold now. */
export type HeldFailedSaveSuccess = {
  source: FoldedModifier['source']
  sourceId: string
  /** What the grant requires of the effect the save is against; empty admits every source. */
  sourceQualifier: GrantSourceQualifier
}

/** One source of a held grant with the uses it has now. */
export type FailedSaveSuccessUse = {
  /** What its holder knows it by. */
  label: string
  source: FailedSaveChoiceSourceDto
  cost: number
  used: number
  maximum: number
  /** The Sheet pool's owner; null for a Creature's own Feature. */
  owner: CharacterResourceOwnerKey | null
}

const grantsFailedSaveSuccess = ({ valueDomainCode, source, scope }: FoldedModifier) =>
  valueDomainCode === 'FAILED_SAVE_SUCCESS' && scope === 'GLOBAL' && source.kind !== 'ACTIVE_EFFECT'

/** Whether a holder's own features, options, feats or items let it turn a failed save into a success. */
export function hasFailedSaveSuccessGrants({
  modifiers
}: Pick<CharacterGrantFoldOutput, 'modifiers'>): boolean {
  return modifiers.some(grantsFailedSaveSuccess)
}

/** The grants that let the holder turn a failed save into a success and whose holder restrictions hold now. */
export function heldFailedSaveSuccesses(
  { modifiers }: Pick<CharacterGrantFoldOutput, 'modifiers'>,
  holderState: EncounterHolderState
): HeldFailedSaveSuccess[] {
  return modifiers.filter(grantsFailedSaveSuccess).flatMap((modifier) => {
    const sourceQualifier = holderStateSourceQualifier(modifier.deferredRequirements, holderState)
    return sourceQualifier
      ? [{ source: modifier.source, sourceId: modifier.sourceId, sourceQualifier }]
      : []
  })
}

/**
 * Every source whose use turns this failed save into a success, each pool once, with its uses as they
 * are now. One with none left is listed too, since a pool may empty while its holder decides. A grant
 * whose source has no uses of its own is not one.
 */
export function failedSaveSuccessUses(input: {
  target: Pick<
    MovementTarget,
    'actor' | 'characterFacts' | 'effectiveRulePolicyOutput' | 'failedSaveSuccesses'
  >
  actorRules: EncounterActorRuleOutput
  /** The effect the save was made against. */
  saveSource: GrantSource
  /** A Sheet pool's name. */
  poolLabel: (poolId: string) => string | undefined
}): FailedSaveSuccessUse[] {
  const { target } = input
  const byPool = new Map<string, FailedSaveSuccessUse>()
  for (const held of target.failedSaveSuccesses) {
    if (!sourceQualifierAdmits(held.sourceQualifier, input.saveSource)) continue
    const use =
      target.actor.kind === 'CHARACTER'
        ? characterUse(target, held, input.poolLabel)
        : creatureUse(target.actor, held, input.actorRules)
    if (!use) continue
    const key = use.source.kind === 'CHARACTER_POOL' ? use.source.poolId : use.source.ownerFeatureId
    if (!byPool.has(key)) byPool.set(key, use)
  }
  return [...byPool.values()]
}

/** The charge a Creature's own Feature spends with the outcome its use turned into a success. */
export const failedSaveFeatureCharge = (
  ownerActorId: string,
  {
    source,
    cost,
    used,
    maximum
  }: Pick<FailedSaveSuccessUse, 'source' | 'cost' | 'used' | 'maximum'>
): EncounterFeatureResourceReceiptDto | null =>
  source.kind === 'CREATURE_FEATURE'
    ? {
        ownerActorId,
        ownerFeatureId: source.ownerFeatureId,
        chargeId: source.chargeId,
        cost,
        beforeUsed: used,
        afterUsed: used + cost,
        beforeRemaining: maximum - used,
        afterRemaining: maximum - used - cost
      }
    : null

function creatureUse(
  actor: MovementTarget['actor'],
  { source }: HeldFailedSaveSuccess,
  actorRules: EncounterActorRuleOutput
): FailedSaveSuccessUse | null {
  if (source.kind !== 'AUTHORED') return null
  const feature = snapshotFeatureDefinitions(actor).find(({ id }) => id === source.definitionId)
  const resource = findEncounterFeatureResource(actorRules, actor.id, source.definitionId)
  return feature?.charges && resource && resource.maximum !== null
    ? {
        label: feature.label,
        source: {
          kind: 'CREATURE_FEATURE',
          ownerFeatureId: feature.id,
          chargeId: feature.charges.id
        },
        cost: FAILED_SAVE_SUCCESS_COST,
        used: resource.used,
        maximum: resource.maximum,
        owner: null
      }
    : null
}

/**
 * The Sheet pool a Character's grant spends: its source's own, or, for a grant of an item, the item's.
 * An item's Feature that draws on its item's charges spends what the Feature says it costs.
 */
function characterUse(
  target: Pick<MovementTarget, 'characterFacts' | 'effectiveRulePolicyOutput'>,
  { source, sourceId }: HeldFailedSaveSuccess,
  poolLabel: (poolId: string) => string | undefined
): FailedSaveSuccessUse | null {
  const item =
    source.kind === 'EQUIPMENT_INSTANCE'
      ? target.characterFacts?.ruleEvaluation.facts.grantFoldFacts.equipmentItems.find(
          ({ instanceId }) => instanceId === source.itemInstanceId
        )
      : undefined
  const chargeUse = item?.features.find(
    (feature) => feature.source.sourceId === sourceId
  )?.sourceChargeUse
  const itemCharges = chargeUse?.limitKind === 'SOURCE_CHARGES' ? chargeUse : null
  const itemPoolSourceId = itemCharges || item?.rootSourceId === sourceId ? null : sourceId
  const pool = target.effectiveRulePolicyOutput?.resources.find((resource) =>
    source.kind === 'EQUIPMENT_INSTANCE'
      ? resource.ownerKind === 'ITEM_INSTANCE' &&
        resource.itemInstanceId === source.itemInstanceId &&
        resource.sourceId === itemPoolSourceId
      : resource.ownerKind === 'AUTHORED_SOURCE' && resource.sourceId === sourceId
  )
  const cost = itemCharges ? itemCharges.cost : FAILED_SAVE_SUCCESS_COST
  if (!pool || pool.maximum === null || cost < 1) return null
  const label = poolLabel(pool.poolId)
  if (label === undefined) throw new Error('A Sheet pool has no name.')
  return {
    label,
    source: { kind: 'CHARACTER_POOL', poolId: pool.poolId, chargeId: pool.chargeId },
    cost,
    used: pool.rawUsed,
    maximum: pool.maximum,
    owner: resourceOwner(pool)
  }
}

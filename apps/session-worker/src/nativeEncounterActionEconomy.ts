import type { LiveSessionEncounterRulesRequest } from '@artificer-toolkit/schema/api/liveSessionEncounterRules'
import { systemCoreCodeSchema } from '@artificer-toolkit/schema/shared/systemCoreCode'
import type { EncounterRunState } from '@artificer-toolkit/schema/projections/encounterRunState'
import type { prepareEncounterActionMechanics } from '@artificer-toolkit/rules-runtime/encounterActionMechanicsPreparation'
import {
  encounterAttackActionTransition,
  evaluateEncounterAttackAction
} from '@artificer-toolkit/rules-runtime/encounterAttackAction'
import {
  evaluateEncounterActionEconomy,
  type ActionEconomyInput
} from '@artificer-toolkit/rules-runtime/encounterActionEconomy'
import { evaluateEncounterSpellCasting } from '@artificer-toolkit/rules-runtime/encounterSpellCasting'
import type { MovementTarget } from '@artificer-toolkit/rules-runtime/encounterMovementTargets'
import type { GrantedAttackCharge } from '@artificer-toolkit/rules-runtime/encounterGrantedActions'
import { encounterActionUndeclared } from '@artificer-toolkit/rules-runtime/encounterInitiativeDeclaredAction'
import { rejectDomain } from '@artificer-toolkit/encounter-persistence/domainRejections'
import { encounterActorGrantModifiers } from '@artificer-toolkit/rules-runtime/encounterMovementPassagePolicy'
import { encounterActorCannotAttack } from '@artificer-toolkit/rules-runtime/encounterActorBody'
import { encounterAttackDelegated } from '@artificer-toolkit/rules-runtime/encounterDelegatedAttack'
import type { LiveCaptureReads } from './nativeEncounterReads.js'

type Prepared = Awaited<ReturnType<typeof prepareEncounterActionMechanics>>
type EconomyTarget = Parameters<typeof evaluateEncounterAttackAction>[0]['target']
type EconomyCapture = (
  request: LiveSessionEncounterRulesRequest
) => ReturnType<LiveCaptureReads['encounterRules']>

/** The current capability definitions an allowance resolves against, read through the planner's captures. */
export function captureActionEconomyDefinitions(
  capture: EconomyCapture
): ActionEconomyInput['definitions'] {
  return {
    requireCurrent: async (definitionId) => {
      const response = await capture({ kind: 'DEFINITION', definitionId })
      if (response.kind !== 'DEFINITION' || !response.definition)
        throw new Error('Action-economy capability is unavailable.')
      return response.definition
    }
  }
}

/**
 * The once-per-turn key a granted action or a free cast-turn repeat spends in place of an allowance
 * (D160, D190a); null for none.
 */
export function sourceGrantedUseKey(source: Prepared['source']) {
  return source.kind === 'BASIC_ACTION' || source.kind === 'REPEAT_PATH'
    ? (source.grantedUseKey ?? null)
    : null
}

/**
 * The action allowance the chosen action spends and the Attack action it opens or continues, for a
 * single target or for every creature an area caught. A suppressed allowance only warns: the
 * command may acknowledge it.
 */
export async function evaluateNativeLiveActionEconomy(input: {
  prepared: Pick<Prepared, 'source' | 'actor' | 'makesAttackRoll'>
  state: EncounterRunState
  actionId: string
  /** The acting actor's own facts. */
  sourceTarget: EconomyTarget
  targetIds: readonly string[]
  /** The size of the one creature the action targets, when a slot's predicate reads it. */
  targetSize?: string | null
  capture: EconomyCapture
  /**
   * A held offer that grants one weapon attack (D160): an attack that finds the Action spent is
   * charged to it instead, as one attack of its own Attack action. A `FREE` offer spends its unspent
   * use (`useKey`); any other spends its own allowance (`activation`, Frenzy's Bonus Action).
   */
  weaponAttackOffer?: GrantedAttackCharge | null
  /**
   * The allowance a movement reaction's option was offered under, spent in place of the activation's
   * own. Whatever the source's activation, the child it runs is charged as one reaction.
   */
  offeredAllowanceDefinitionId?: string | null
  /**
   * The current actor that commands this attack (DELEGATED_ATTACK, D156), its facts and its active
   * effects: the acting creature it summoned spends its reaction, and the commander one attack of
   * its Attack action.
   */
  delegation?: {
    actor: Prepared['actor']
    target: (EconomyTarget & Pick<MovementTarget, 'characterFacts'>) | undefined
    effects: Parameters<typeof encounterAttackDelegated>[0]['holderEffects']
  } | null
}) {
  const { prepared } = input
  // A summon that cannot attack still has its own turn (D200); only its owner's delegated attack resolves.
  if (prepared.makesAttackRoll && !input.delegation && encounterActorCannotAttack(prepared.actor))
    rejectDomain('SOURCE_REQUIREMENTS_NOT_MET', 'This creature cannot attack on its own.')
  const invocation =
    prepared.source.kind === 'CHARACTER_ACTION'
      ? prepared.source.candidate.mechanicFacts.invocation
      : prepared.source.capability.mechanicFacts.invocation
  // A movement reaction's child is a reaction whatever the source's own activation, as a delegated
  // attack is: an Action attack answering a move opens no Attack action.
  const activation = input.offeredAllowanceDefinitionId
    ? { code: 'REACTION' as const, amount: 1 }
    : invocation.activation
  const equipment =
    prepared.source.kind === 'CHARACTER_ACTION' ? prepared.source.candidate.equipment : null
  if (!activation) throw new Error('The selected action activation is not normalized.')
  // A free action (Action Surge, a Legendary Action) spends no allowance; its charge is its cost.
  const grantedUseKey = sourceGrantedUseKey(prepared.source)
  if (activation.code === 'FREE')
    return {
      activationCode: activation.code,
      economy: null,
      suppressed: false,
      attackAction: null,
      grantedUseKey,
      delegation: null
    }
  if (activation.amount === null)
    throw new Error('The selected action activation is not normalized.')
  const featureId =
    prepared.source.kind === 'CREATURE' ? prepared.source.capability.ownerFeatureId : undefined
  const targetSize = systemCoreCodeSchema.safeParse(input.targetSize)
  const definitions = captureActionEconomyDefinitions(input.capture)
  if (input.delegation) {
    const { actor, target, effects } = input.delegation
    if (
      prepared.source.kind !== 'CREATURE' ||
      !prepared.makesAttackRoll ||
      !encounterAttackDelegated({
        holder: actor,
        delegate: prepared.actor,
        holderModifiers: encounterActorGrantModifiers(
          actor,
          target?.characterFacts?.ruleEvaluation.output ?? null
        ),
        holderEffects: effects
      })
    )
      rejectDomain(
        'SOURCE_REQUIREMENTS_NOT_MET',
        'Only a creature the current actor summoned, under a grant that lets it attack in that actor’s place, makes this attack.'
      )
    const forgone = await evaluateEncounterAttackAction({
      actor,
      state: input.state,
      target,
      loadTarget: async () => target,
      definitions,
      triggerCode: invocation.triggerCode,
      replacesAttack: true,
      targetIds: input.targetIds,
      activation: { code: 'ACTION', amount: 1 }
    })
    if (!forgone.attackAction || forgone.slot === null)
      rejectDomain(
        'SOURCE_REQUIREMENTS_NOT_MET',
        'The commanding actor has no attack of its Attack action left to forgo.'
      )
    return {
      activationCode: 'REACTION',
      economy: await evaluateEncounterActionEconomy({
        actor: prepared.actor,
        state: input.state,
        target: input.sourceTarget,
        loadTarget: async () => input.sourceTarget,
        definitions,
        activation: { code: 'REACTION', amount: 1 }
      }),
      suppressed: false,
      grantedUseKey: null,
      attackAction: null,
      delegation: {
        actorId: actor.id,
        consumption: forgone.economy?.consumption ?? null,
        attackAction: encounterAttackActionTransition(forgone.attackAction, {
          actionId: input.actionId,
          targetIds: [...input.targetIds]
        })
      }
    }
  }
  const economyInput = {
    actor: prepared.actor,
    state: input.state,
    target: input.sourceTarget,
    loadTarget: async () => input.sourceTarget,
    definitions
  }
  const evaluated = await evaluateEncounterAttackAction({
    ...economyInput,
    offeredAllowanceDefinitionId: input.offeredAllowanceDefinitionId,
    triggerCode: invocation.triggerCode,
    replacesAttack:
      prepared.source.kind === 'BASIC_ACTION' && prepared.source.capability.actionCost === 'ATTACK',
    featureId,
    targetIds: input.targetIds,
    targetSize: targetSize.success ? targetSize.data : null,
    activation: { code: activation.code, amount: activation.amount }
  })
  const offer =
    input.weaponAttackOffer &&
    evaluated.attackAction &&
    evaluated.slot === null &&
    !evaluated.suppressed &&
    evaluated.economy?.available === false
      ? input.weaponAttackOffer
      : null
  const offerEconomy =
    offer && 'activation' in offer
      ? await evaluateEncounterActionEconomy({
          ...economyInput,
          activation: { code: offer.activation, amount: 1 }
        })
      : null
  const offered = offer && ('useKey' in offer || offerEconomy?.available) ? offer : null
  const { economy, suppressed } = offered ? { economy: offerEconomy, suppressed: false } : evaluated
  // A declared-action round holds the current actor to the actions it declared; a later attack of an
  // open Attack action, or a FREE granted attack, spends no allowance of its own. Only character and
  // creature actions are declarable, so basic actions and cast-turn repeats stay open.
  if (
    economy &&
    (prepared.source.kind === 'CHARACTER_ACTION' || prepared.source.kind === 'CREATURE') &&
    input.state.currentActorId === prepared.actor.id &&
    input.state.initiativePolicySnapshot?.policy.document.procedure === 'DECLARED_ACTION_ROLL'
  ) {
    const captured = await input.capture({ kind: 'INITIATIVE_ROUND' })
    if (captured.kind !== 'INITIATIVE_ROUND') throw new Error('Turn initiative is unavailable.')
    if (
      encounterActionUndeclared({
        round: captured.state,
        actorId: prepared.actor.id,
        actionId: input.actionId
      })
    )
      rejectDomain('UNDECLARED_ACTION')
  }
  // The System's limit on spells cast in a turn; a manual encounter tracks no economy, so none applies.
  const spellCasting =
    economy &&
    prepared.source.kind === 'CHARACTER_ACTION' &&
    prepared.source.candidate.mechanicsOwner.kind === 'SPELL'
      ? evaluateEncounterSpellCasting({
          actor: prepared.actor,
          state: input.state,
          activation: { code: activation.code, amount: activation.amount },
          castingTimeUnit: prepared.source.candidate.castingTimeUnit,
          cantrip: prepared.source.candidate.spellLevel === 0
        })
      : null
  const openedAttackAction = offered
    ? evaluated.attackAction && { ...evaluated.attackAction, total: 1 }
    : evaluated.attackAction
  return {
    activationCode: activation.code,
    economy:
      economy && spellCasting
        ? {
            ...economy,
            available: economy.available && !spellCasting.refusal,
            ...(spellCasting.refusal ? { limit: spellCasting.refusal } : {}),
            consumption: {
              ...economy.consumption,
              ...(spellCasting.transition ? { spellCasting: spellCasting.transition } : {})
            }
          }
        : economy,
    suppressed,
    grantedUseKey: offered && 'useKey' in offered ? offered.useKey : grantedUseKey,
    delegation: null,
    attackAction: openedAttackAction
      ? encounterAttackActionTransition(openedAttackAction, {
          actionId: input.actionId,
          ...(featureId ? { featureId } : {}),
          targetIds: [...input.targetIds],
          ...(targetSize.success ? { targetSize: targetSize.data } : {}),
          ...(equipment
            ? {
                item: {
                  itemInstanceId: equipment.itemInstanceId,
                  properties: [...(equipment.properties ?? [])]
                }
              }
            : {})
        })
      : null
  }
}

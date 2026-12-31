import type {
  DurationAuthored,
  EffectAuthored,
  OutcomeAuthored,
  SpellEffectAuthored
} from '@artificer-toolkit/shared/authored'
import type { GuidedEffectIds, GuidedSpellDraft } from './guidedSimpleEffect.types'

/** The one-outcome effect Guided writes: an action on yourself until its answers say otherwise. */
export function createGuidedBaseEffect(): EffectAuthored {
  const effect = createGuidedCastingEffect()
  return {
    ...effect,
    invocation: { ...effect.invocation, activation: { code: 'ACTION', amount: 1 } }
  }
}

/** A spell's one Guided effect happens as the spell is cast, so it takes the spell's casting time (D243). */
export function createGuidedCastingEffect() {
  return {
    id: crypto.randomUUID(),
    order: 1,
    invocation: {
      kind: 'ACTION',
      triggerCode: 'ACTIVATED',
      range: { id: crypto.randomUUID(), rangeKind: 'SELF' }
    },
    paths: [
      {
        id: crypto.randomUUID(),
        order: 1,
        pathCode: 'ON_USE',
        groupType: 'SINGLE',
        selectionKind: 'FIXED',
        results: [{ id: crypto.randomUUID(), order: 1, resultKind: 'SINGLE', outcomes: [] }]
      }
    ]
  } satisfies SpellEffectAuthored
}

/** The base effect with the draft's answers; it keeps whether the base states an activation. */
export function mapGuidedSpellEffect(
  draft: GuidedSpellDraft,
  baseEffect: SpellEffectAuthored,
  ids: GuidedEffectIds
): SpellEffectAuthored {
  const path = baseEffect.paths[0]
  if (!path || path.selectionKind !== 'FIXED') {
    throw new Error('Guided spell effects require a fixed path.')
  }
  const block = path.results[0]
  if (!block) {
    throw new Error('Guided spell effects require a result.')
  }

  const range =
    draft.target === 'SELF'
      ? { id: baseEffect.invocation.range.id, rangeKind: 'SELF' as const }
      : {
          id: baseEffect.invocation.range.id,
          rangeKind: 'DISTANCE' as const,
          amount: draft.targetDistance,
          unit: 'FEET' as const
        }
  const targeting =
    draft.target === 'SELF'
      ? { selectionKind: 'SELF' as const }
      : {
          selectionKind: 'CHOSEN_CREATURES' as const,
          dispositionKind: 'ANY' as const,
          maxTargets: 1
        }
  const activation =
    baseEffect.invocation.kind === 'ACTION' && baseEffect.invocation.activation
      ? { activation: { code: 'ACTION' as const, amount: 1 } }
      : {}
  const invocation = draft.saveAbilityDefinitionId
    ? {
        kind: 'ACTION' as const,
        triggerCode: 'SAVING_THROW' as const,
        savingThrow: {
          id: ids.savingThrowId,
          dcMethod: 'SOURCE_SAVE_DC' as const,
          abilityDefinitionId: draft.saveAbilityDefinitionId
        },
        ...activation,
        range,
        targeting
      }
    : {
        kind: 'ACTION' as const,
        triggerCode: 'ACTIVATED' as const,
        ...activation,
        range,
        targeting
      }

  const outcome = createOutcome(draft, ids.outcomeId)
  const duration =
    draft.intent === 'CONDITION'
      ? createConditionDuration(draft.conditionDuration, ids.durationId)
      : undefined
  const resultBlock = { ...block }
  delete resultBlock.duration

  return {
    ...baseEffect,
    invocation,
    paths: [
      {
        ...path,
        results: [{ ...resultBlock, ...(duration ? { duration } : {}), outcomes: [outcome] }]
      }
    ]
  }
}

function createOutcome(draft: GuidedSpellDraft, id: string): OutcomeAuthored {
  switch (draft.intent) {
    case 'DAMAGE':
      return {
        id,
        effectKind: 'DAMAGE' as const,
        damageTypeId: draft.damageTypeId,
        diceConfig: draft.damageDice,
        valueKind: 'DICE' as const,
        scalingKind: 'NONE' as const
      }
    case 'CONDITION':
      return {
        id,
        effectKind: 'CONDITION' as const,
        conditionId: draft.conditionTypeId
      }
    case 'HEALING':
      return {
        id,
        effectKind: 'HEAL' as const,
        diceConfig: draft.healingDice,
        valueKind: 'DICE' as const,
        scalingKind: 'NONE' as const,
        temporary: draft.temporaryHealing
      }
    case 'MOVEMENT':
      return {
        id,
        effectKind: 'FORCED_MOVEMENT' as const,
        direction: draft.movementDirection,
        actionEconomy: 'NONE' as const,
        distanceMode: 'EXACT' as const,
        amount: draft.movementAmount,
        unit: 'FEET' as const
      }
  }
}

function createConditionDuration(
  duration: GuidedSpellDraft['conditionDuration'],
  id: string
): DurationAuthored {
  switch (duration) {
    case 'INSTANTANEOUS':
      return { id, durationKind: 'INSTANTANEOUS' as const }
    case 'UNTIL_DISPELLED':
      return { id, durationKind: 'UNTIL_DISPELLED' as const }
    case 'MINUTE':
      return { id, durationKind: 'MINUTE' as const, amount: 1 }
    case 'ROUND':
      return { id, durationKind: 'ROUND' as const, amount: 1 }
  }
}

import { DND5E_ACTIVE_EFFECT_SAVE_ABILITY_DEFINITION_FACT_KEY } from '@artificer-toolkit/schema/systems/dnd5e/schemaExtension'
import { MAX_ACTIVE_EFFECT_TURNS } from '@artificer-toolkit/schema/shared/activeRuleEffectLifecycle'
import type { OutcomeBonusAuthored } from '@artificer-toolkit/shared/authored'
import { equalCanonicalJson } from '@artificer-toolkit/shared/canonicalJson'
import type { CompiledDuration, CompiledEffectGroup } from '@artificer-toolkit/shared/compilers'
import { actionSettledSavingThrow } from '../../actionSettledSavingThrow.js'
import type { CharacterRuleActionActiveEffectPlan } from '../../characterRuleActionSystemAdapter.js'
import {
  DND5E_ACTIVE_EFFECT_REPEAT_SAVE_ATTEMPT_GATE_FACT_KEY,
  DND5E_ACTIVE_EFFECT_REPEAT_SAVE_TRIGGERS_ONLY_FACT_KEY,
  DND5E_ACTIVE_EFFECT_REPEAT_SAVE_CONDITION_FACT_KEY,
  DND5E_ACTIVE_EFFECT_REPEAT_SAVE_ESCALATION_CONDITION_FACT_KEY,
  DND5E_ACTIVE_EFFECT_REPEAT_SAVE_ESCALATION_HELD_FACT_KEY,
  DND5E_ACTIVE_EFFECT_DURATION_COMPLETE_CONDITION_FACT_KEY,
  DND5E_ACTIVE_EFFECT_REPEAT_SAVE_PERCEPTION_REQUIREMENT_FACT_KEY,
  DND5E_ACTIVE_EFFECT_REPEAT_SAVE_ROLL_INFLUENCE_FACT_KEY,
  DND5E_ACTIVE_EFFECT_SAVE_REQUEST_NODE_FACT_KEY,
  DND5E_SAVE_DC_FACT_KEY,
  UUID
} from './effectActionContracts.js'
import { DND5E_ABILITY_DEFINITION_ID_BY_CODE } from './identity.js'

type FollowUpOutcome = Extract<
  CompiledEffectGroup['entries'][number],
  { outcome: unknown }
>['outcome']

export type FollowUpSaveOutcome = Extract<FollowUpOutcome, { effectKind: 'FOLLOW_UP_SAVE' }>

/** A follow-up save whose failure does what one of its Failed By rows says. */
export function followUpSaveOnRow(
  save: FollowUpSaveOutcome,
  row: Extract<FollowUpSaveOutcome['onFailure'], { kind: 'FAILED_BY_TIERS' }>['results'][number]
): FollowUpSaveOutcome {
  const { id: _id, order: _order, failedBy: _failedBy, ...band } = row
  return { ...save, onFailure: { kind: 'OUTCOMES', ...band } }
}

/**
 * The actor whose turns time an effect: its holder for an authored target anchor (or none), its
 * source for a source anchor.
 */
export function planTickAnchor(
  turnAnchor: { actor: 'TARGET' | 'SOURCE' } | undefined
): NonNullable<CharacterRuleActionActiveEffectPlan['tickAnchor']> {
  return turnAnchor?.actor === 'SOURCE' ? 'SOURCE' : 'HOLDER'
}

const TURNS_PER_DURATION_UNIT: Partial<Record<CompiledDuration['durationKind'], number>> = {
  TURN: 1,
  ROUND: 1,
  MINUTE: 10,
  HOUR: 600,
  DAY: 14_400
}

/**
 * A condition's duration in the target's turns: "1 minute" ends after 10 of them (SRD 5.1). Null
 * for a duration the active-effect lifecycle cannot count (scaled, too long, or not timed).
 */
export function conditionDurationTurns(duration: CompiledDuration): number | null {
  if (!('amount' in duration) || duration.scaling) return null
  return amountTurns(duration.durationKind, duration.amount)
}

const CAMPAIGN_MINUTES_PER_DURATION_UNIT: Partial<
  Record<CompiledDuration['durationKind'], number>
> = {
  MINUTE: 1,
  HOUR: 60,
  DAY: 1440,
  WEEK: 10_080
}

/**
 * The Campaign minutes of a duration too long for the turn bound (D222: Geas, "30 days"); null for
 * one that fits the bound, is scaled, or counts in calendar units the Campaign clock does not
 * fix (months, years).
 */
export function overBoundDurationCampaignMinutes(duration: CompiledDuration): number | null {
  if (conditionDurationTurns(duration) !== null || !('amount' in duration) || duration.scaling)
    return null
  const perUnit = CAMPAIGN_MINUTES_PER_DURATION_UNIT[duration.durationKind]
  if (perUnit === undefined || !Number.isSafeInteger(duration.amount) || duration.amount < 1)
    return null
  const minutes = duration.amount * perUnit
  return Number.isSafeInteger(minutes) ? minutes : null
}

export function amountTurns(
  durationKind: CompiledDuration['durationKind'],
  amount: number
): number | null {
  const perUnit = TURNS_PER_DURATION_UNIT[durationKind]
  if (perUnit === undefined || !Number.isSafeInteger(amount) || amount < 1) return null
  const turns = amount * perUnit
  return turns <= MAX_ACTIVE_EFFECT_TURNS ? turns : null
}

/**
 * The D&D facts an active effect's repeated save reads, wherever the authored save sits (the
 * action's own recurring save, a failed save's or a cast's follow-up, or a hit's nested save): the
 * ability, the pinned DC, the request node, and the held and escalating conditions plus the
 * perception rules the repeat honours. An exact fixed DC is stored in the plan, while the caster's
 * save DC is only known once the action is cast and is stored then, under the same fact. So is a
 * derived DC (8 + bonuses), when it is the DC of the save `actionEffect` settles: the repeat reads
 * the DC that use settled and never works it out again. Null for a save with no UUID ability, a
 * derived DC the action does not settle, or another way of setting its DC.
 */
export function dnd5eRepeatSave(input: {
  abilityDefinitionId: string | null | undefined
  savingThrow:
    | { dcMethod: string; baseDc?: number; bonuses?: readonly OutcomeBonusAuthored<'SAVE_DC'>[] }
    | undefined
  /** The action's compiled Effect, for the save whose DC its use settles. */
  actionEffect?: CompiledEffectGroup
  requestNodeId: string
  heldConditionIds?: readonly string[]
  escalationConditionId?: string
  /** The escalation does not end the effect, which holds it for the rest of its duration. */
  escalationHeld?: boolean
  durationCompleteConditionId?: string
  repeatRollInfluence?: FollowUpSaveOutcome['repeatRollInfluence']
  repeatAttemptGate?: FollowUpSaveOutcome['repeatAttemptGate']
  /** The save is made only when a repeat trigger fires; the turn tick rolls none. */
  triggersOnly?: boolean
}): Pick<CharacterRuleActionActiveEffectPlan, 'adapterFacts' | 'castSaveDcFactKey'> | null {
  const { abilityDefinitionId, savingThrow, heldConditionIds = [] } = input
  const { repeatRollInfluence, repeatAttemptGate, escalationConditionId, triggersOnly } = input
  const { escalationHeld, durationCompleteConditionId } = input
  const settled = input.actionEffect && actionSettledSavingThrow(input.actionEffect)
  // The ability saved with may differ from the settled save's; the DC is what must be the same.
  const dcFormula = (save: {
    baseDc?: number
    bonuses?: readonly OutcomeBonusAuthored<'SAVE_DC'>[]
  }) => ({
    baseDc: save.baseDc,
    bonuses: (save.bonuses ?? []).map(({ id: _id, ...bonus }) => bonus)
  })
  const settledDc =
    savingThrow?.dcMethod === 'SOURCE_SAVE_DC' ||
    (savingThrow?.dcMethod === 'DERIVED_DC' &&
      settled?.dcMethod === 'DERIVED_DC' &&
      equalCanonicalJson(dcFormula(savingThrow), dcFormula(settled)))
  const baseDc = savingThrow?.baseDc
  const fixedDc =
    savingThrow?.dcMethod === 'FIXED_DC' &&
    typeof baseDc === 'number' &&
    Number.isSafeInteger(baseDc)
  if ((!settledDc && !fixedDc) || !abilityDefinitionId || !UUID.test(abilityDefinitionId))
    return null
  return {
    adapterFacts: {
      [DND5E_ACTIVE_EFFECT_SAVE_ABILITY_DEFINITION_FACT_KEY]: abilityDefinitionId,
      ...(fixedDc && { [DND5E_SAVE_DC_FACT_KEY]: baseDc }),
      [DND5E_ACTIVE_EFFECT_SAVE_REQUEST_NODE_FACT_KEY]: input.requestNodeId,
      ...(heldConditionIds.length > 0 && {
        [DND5E_ACTIVE_EFFECT_REPEAT_SAVE_CONDITION_FACT_KEY]: heldConditionIds.join(',')
      }),
      ...(escalationConditionId !== undefined && {
        [DND5E_ACTIVE_EFFECT_REPEAT_SAVE_ESCALATION_CONDITION_FACT_KEY]: escalationConditionId
      }),
      ...(escalationHeld && { [DND5E_ACTIVE_EFFECT_REPEAT_SAVE_ESCALATION_HELD_FACT_KEY]: true }),
      ...(durationCompleteConditionId !== undefined && {
        [DND5E_ACTIVE_EFFECT_DURATION_COMPLETE_CONDITION_FACT_KEY]: durationCompleteConditionId
      }),
      ...(repeatRollInfluence && {
        [DND5E_ACTIVE_EFFECT_REPEAT_SAVE_ROLL_INFLUENCE_FACT_KEY]: repeatRollInfluence.influence,
        [DND5E_ACTIVE_EFFECT_REPEAT_SAVE_PERCEPTION_REQUIREMENT_FACT_KEY]:
          repeatRollInfluence.when.requirement
      }),
      ...(triggersOnly && { [DND5E_ACTIVE_EFFECT_REPEAT_SAVE_TRIGGERS_ONLY_FACT_KEY]: true }),
      ...(repeatAttemptGate && {
        [DND5E_ACTIVE_EFFECT_REPEAT_SAVE_ATTEMPT_GATE_FACT_KEY]: repeatAttemptGate.allow,
        [DND5E_ACTIVE_EFFECT_REPEAT_SAVE_PERCEPTION_REQUIREMENT_FACT_KEY]:
          repeatAttemptGate.when.requirement
      })
    },
    castSaveDcFactKey: settledDc ? DND5E_SAVE_DC_FACT_KEY : null
  }
}

/**
 * The escape a held effect offers from an authored follow-up check that ends it on success and
 * leaves it on failure, attempted as often as its activation is spent: its holder, or a creature
 * within reach when the check allows, rolls the ability (or skill) check against the fixed DC. Null
 * for any other check, which is not an escape, or one rolled with a tool.
 */
export function followUpCheckEscape(
  outcome: Extract<FollowUpOutcome, { effectKind: 'FOLLOW_UP_CHECK' }>
): NonNullable<CharacterRuleActionActiveEffectPlan['conditionEscapeContribution']> | null {
  const abilityDefinitionId = DND5E_ABILITY_DEFINITION_ID_BY_CODE[outcome.ability]
  if (
    !outcome.repeatable ||
    outcome.onSuccess.kind !== 'END' ||
    outcome.onFailure.kind !== 'CONTINUE' ||
    outcome.toolEquipmentId !== undefined ||
    !UUID.test(outcome.id) ||
    abilityDefinitionId === undefined ||
    (outcome.skillId !== undefined && !UUID.test(outcome.skillId))
  )
    return null
  return {
    label: outcome.label,
    activation: outcome.activation,
    checks: outcome.skillId
      ? { skillIds: [outcome.skillId], abilityDefinitionIds: [] }
      : { skillIds: [], abilityDefinitionIds: [abilityDefinitionId] },
    dc: outcome.fixedDc,
    escapeOutcome: { outcomeId: outcome.id, actorKinds: [...outcome.actorKinds] }
  }
}

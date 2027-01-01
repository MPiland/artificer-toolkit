import {
  DND5E_ROLL_CONTRIBUTOR_CHECKSUM_FACT_KEY,
  DND5E_SAVE_MODIFIER_FACT_KEY,
  DND5E_SAVE_TEST_OPERATION_KEY,
  DND5E_TEST_OUTCOME_RULE_FACT_KEY
} from '@artificer-toolkit/schema/systems/dnd5e/schemaExtension'
import { MAX_ACTIVE_EFFECT_TURNS } from '@artificer-toolkit/schema/shared/activeRuleEffectLifecycle'
import { MAX_RULE_EXECUTION_AUTOMATIC_EVIDENCE_REQUESTS } from '@artificer-toolkit/schema/shared/ruleExecutionEvidence'
import { hitPointMaximumReductionRecoveryTagsSchema } from '@artificer-toolkit/schema/effects/hitPointMaximumReduction'
import {
  type CompiledDuration,
  type CompiledEffectGroup
} from '@artificer-toolkit/shared/compilers'
import type { RuleGraphDefinition } from '@artificer-toolkit/shared/rules'
import { CharacterRuleActionUnsupportedCompilationError } from '../../characterRuleActionSystemAdapter.js'
import { DND5E_SYSTEM_ID } from './characterActionCapabilityDiscovery.js'
import { dnd5eD20TestNodes } from './d20AddedDiceGraph.js'
import {
  DND5E_EFFECT_ACTION_FAMILY_KEY,
  DND5E_TARGET_ACTOR_FACT_KEY,
  DND5E_SAVE_DC_FACT_KEY,
  conditionImmuneFactKey,
  UUID,
  isUuid,
  uuid,
  unsupported,
  Dnd5eEffectActionCompilerError,
  DND5E_NESTED_SAVE_GATE_OPERATION_KEY,
  DND5E_NESTED_SAVE_ROW_OPERATION_KEY
} from './effectActionContracts.js'
import {
  conditionDurationTurns,
  followUpSaveOnRow,
  type FollowUpSaveOutcome
} from './effectActionFollowUp.js'
import {
  hitPointMaximumReductionProposalNode,
  forcedMovementProposalNode
} from './effectActionOperationRegistry.js'
import { isTallyCount } from './effectActionRepeatSaveEvidence.js'
import { isRollTableEntry } from './effectActionRollTable.js'
import { timedBandConditions } from './effectActionBandConditions.js'
import { gateNodeInputs } from './effectActionGates.js'
import { boundedDiceTerm, parseBoundedDiceConfiguration } from './effectActionScalingFacts.js'
import {
  damageTypeIdentity,
  damageMultiplier,
  multipliedDamage,
  boundedOutcome,
  rolledDiceNodes,
  pathGatedProposalNode,
  validateDamageBonuses
} from './effectActionOutcomeNodes.js'
import type {
  Dnd5eCompiledEffectActionSource,
  EntryDiceDamageOutcome
} from './effectActionContracts.js'
import { castLevelDamageRows, castLevelDiceDamage } from './effectActionCastLevelDamage.js'

/** A hit's damage, or a GM ruling beside it (a lycanthrope's curse), settled before its immediate save. */
export type ImmediatePrimaryEntry = CompiledEffectGroup['entries'][number] & {
  resultBlockId: string
  outcome: Extract<
    Extract<CompiledEffectGroup['entries'][number], { outcome: unknown }>['outcome'],
    { effectKind: 'DAMAGE' | 'MANUAL_ADJUDICATION' }
  >
}

type ImmediatePrimaryDamageOutcome = Extract<
  ImmediatePrimaryEntry['outcome'],
  { effectKind: 'DAMAGE' }
>

export type ImmediateSaveEntry = CompiledEffectGroup['entries'][number] & {
  resultBlockId: string
  outcome: Extract<
    Extract<CompiledEffectGroup['entries'][number], { outcome: unknown }>['outcome'],
    { effectKind: 'FOLLOW_UP_SAVE' }
  >
}

export type FollowUpSaveConditionOutcome = Extract<
  Extract<FollowUpSaveOutcome['onFailure'], { kind: 'OUTCOMES' }>['outcomes'][number],
  { effectKind: 'CONDITION' }
>

/**
 * A save a hit calls for at once, settled inside the hit's OUTCOME so it cannot become an
 * independently invoked action or a delayed workflow: one roll against a fixed DC, or against the
 * attacker's (its spell save DC, or one derived as 8 + bonuses), whose failure has outcomes and whose
 * success ends it or has outcomes of its own. A save made once may pick its failure's outcomes by how
 * much it failed by.
 */
export function isImmediateFollowUpSave(save: FollowUpSaveOutcome): save is FollowUpSaveOutcome & {
  attempts: Extract<FollowUpSaveOutcome['attempts'], { kind: 'ONCE' }>
} {
  return (
    save.timing === 'IMMEDIATE' &&
    save.attempts.kind === 'ONCE' &&
    UUID.test(save.savingThrow.abilityDefinitionId) &&
    (save.savingThrow.dcMethod === 'SOURCE_SAVE_DC' ||
      Number.isSafeInteger(save.savingThrow.baseDc)) &&
    (save.onFailure.kind === 'OUTCOMES' ||
      (save.onFailure.kind === 'FAILED_BY_TIERS' &&
        save.attempts.repeatOnFailure !== true &&
        !save.onDurationComplete)) &&
    (save.onSuccess.kind === 'END' || save.onSuccess.kind === 'OUTCOMES')
  )
}

/**
 * A repeat branch's only outcome when it is one ungated condition and ends the effect as `endsEffect`
 * says. Null for any other branch, or none.
 */
function soleBranchCondition(
  branch: FollowUpSaveOutcome['onFailure'] | undefined,
  endsEffect: boolean
): FollowUpSaveConditionOutcome | null {
  const [outcome] = branch?.kind === 'OUTCOMES' ? branch.outcomes : []
  return branch?.kind === 'OUTCOMES' &&
    branch.endCurrent === endsEffect &&
    !branch.gate &&
    branch.outcomes.length === 1 &&
    outcome?.effectKind === 'CONDITION' &&
    UUID.test(outcome.conditionId)
    ? outcome
    : null
}

/**
 * A direct follow-up save and the entries of its own result block it repeats. A GM ruling in that
 * block (an Androsphinx roar's lasting effect) is proposed once, as the failed save's other results
 * are (Sunburst's damage in a block of its own): the repeat-save effect holds neither.
 */
export function directRepeatSaveEntries(entries: CompiledEffectGroup['entries']) {
  const saves = entries.flatMap((entry) =>
    'outcome' in entry && entry.outcome.effectKind === 'FOLLOW_UP_SAVE' ? [entry] : []
  )
  const saveEntry = saves.length === 1 ? saves[0] : undefined
  const leadEntries = saveEntry
    ? entries.filter(
        (entry) =>
          entry !== saveEntry &&
          'outcome' in entry &&
          entry.outcome.effectKind !== 'MANUAL_ADJUDICATION' &&
          entry.resultBlockId === saveEntry.resultBlockId
      )
    : []
  return { saveEntry, leadEntries }
}

/**
 * The conditions a repeated save leaves beyond those it holds. A held condition with no duration of
 * its own escalates in its place on the failure that ends the effect ("restrained, then
 * petrified"). One with a duration of its own may hold a second condition beside it once a failure
 * tally settles, and leave a condition when that duration runs its full course (Flesh to Stone).
 * Null when one is not a System condition, the held escalation is already held, or the duration's
 * completion does something else.
 */
export function repeatSaveEscalations({
  save,
  heldConditionIds,
  singleCondition,
  timed,
  knownConditionIds
}: {
  save: FollowUpSaveOutcome
  heldConditionIds: readonly string[]
  singleCondition: boolean
  timed: boolean
  knownConditionIds: readonly string[]
}) {
  const escalation = singleCondition && !timed ? soleBranchCondition(save.onFailure, true) : null
  const heldEscalation =
    singleCondition && timed && save.attempts.kind === 'THRESHOLDS'
      ? soleBranchCondition(save.onFailure, false)
      : null
  const completion = timed ? soleBranchCondition(save.onDurationComplete, true) : null
  const unhandledCompletion =
    save.onDurationComplete !== undefined &&
    save.onDurationComplete.kind !== 'END' &&
    completion === null
  return unhandledCompletion ||
    [escalation, heldEscalation, completion].some(
      (condition) => condition && !knownConditionIds.includes(condition.conditionId)
    ) ||
    (heldEscalation && heldConditionIds.includes(heldEscalation.conditionId))
    ? null
    : { escalation, heldEscalation, completion }
}

/**
 * The dice damage rows a repeated save deals from each time it fails while its held effect goes on
 * ("or take 4d10 psychic damage"): one typed roll, or one row per cast level it scales to. The save
 * is made once at each of the holder's turn ends: a gate or a trigger would settle it outside the
 * graph that rolls the dice. Null for any other failure.
 */
export function repeatSaveFailureDamageRows(save: FollowUpSaveOutcome) {
  const { onFailure } = save
  if (
    save.timing !== 'TARGET_TURN_END' ||
    save.attempts.kind !== 'ONCE' ||
    save.repeatAttemptGate ||
    save.repeatTriggers?.length ||
    onFailure.kind !== 'OUTCOMES' ||
    onFailure.endCurrent ||
    onFailure.gate
  )
    return null
  return castLevelDamageRows(onFailure.outcomes)
}

/**
 * The repeated save's failure damage at the row the cast level reaches, frozen into the effect's
 * graph. Null when the failure deals no such damage.
 */
export function repeatSaveFailureDamage(
  save: FollowUpSaveOutcome,
  spellCastLevel: number | undefined
): EntryDiceDamageOutcome | null {
  const rows = repeatSaveFailureDamageRows(save)
  return rows && castLevelDiceDamage(rows, spellCastLevel)
}

/**
 * The turns a repeating save's held effect lasts: a tally waits for a count, a source-turn save one
 * tick, and an effect with no duration of its own until its save ends it.
 */
export function repeatSaveHeldTurns(input: {
  save: FollowUpSaveOutcome
  escalated: boolean
  sourceTurn: boolean
  duration: CompiledDuration | undefined
}) {
  if (input.escalated)
    return input.save.attempts.kind === 'THRESHOLDS' ? MAX_ACTIVE_EFFECT_TURNS : 1
  if (input.sourceTurn) return 1
  return input.duration ? conditionDurationTurns(input.duration) : MAX_ACTIVE_EFFECT_TURNS
}

/** Whether a repeating save's timing and attempts are a shape the plan counts on the holder's turn. */
export function repeatCadenceSupported(save: FollowUpSaveOutcome, escalated: boolean) {
  return (
    (save.timing === 'TARGET_TURN_END' || save.timing === 'ON_TRIGGERS_ONLY') &&
    (save.attempts.kind === 'ONCE'
      ? (save.attempts.repeatOnFailure === true) !== escalated
      : isTallyCount(save.attempts.successesToEnd) && isTallyCount(save.attempts.failuresToResolve))
  )
}

/**
 * A one-time save at the start of its source's next turn that ends the held effect whether it is
 * made or failed. A failure leaves only GM rulings (a special-destination teleport is a place the
 * table does not model, so it is ruled by the manual adjudication beside it); the ids of those
 * rulings are returned. Null for any other shape.
 */
export function sourceTurnStartSave(save: FollowUpSaveOutcome) {
  const { onFailure } = save
  if (
    save.timing !== 'SOURCE_NEXT_TURN_START' ||
    save.attempts.kind !== 'ONCE' ||
    save.attempts.repeatOnFailure === true ||
    save.onSuccess.kind !== 'END' ||
    save.onDurationComplete !== undefined ||
    save.repeatAttemptGate ||
    save.repeatRollInfluence ||
    save.repeatTriggers?.length ||
    onFailure.kind !== 'OUTCOMES' ||
    !onFailure.endCurrent ||
    onFailure.gate
  )
    return null
  const rulings = onFailure.outcomes.filter(
    (outcome) => outcome.effectKind === 'MANUAL_ADJUDICATION'
  )
  const unmodelled = (outcome: (typeof onFailure.outcomes)[number]) =>
    outcome.effectKind === 'TELEPORT' && outcome.destinationKind === 'SPECIAL'
  return rulings.length > 0 &&
    rulings.every(({ id }) => UUID.test(id)) &&
    onFailure.outcomes.every(
      (outcome) => outcome.effectKind === 'MANUAL_ADJUDICATION' || unmodelled(outcome)
    )
    ? {
        recurrenceStage: 'START_OF_TURN' as const,
        tickAnchor: 'SOURCE' as const,
        countedByTurnEffects: true as const,
        failureRulingIds: rulings.map(({ id }) => id)
      }
    : null
}

/**
 * An immediate save whose failure holds a condition and a one-time repeat at the end of the
 * target's next turn that escalates it (Cockatrice Bite). The conditions are not yet checked
 * against the System vocabulary; the plan does.
 */
export function escalatingImmediateSave(save: FollowUpSaveOutcome): {
  condition: FollowUpSaveConditionOutcome
  repeat: FollowUpSaveOutcome
  escalation: FollowUpSaveConditionOutcome
} | null {
  const { onFailure } = save
  if (onFailure.kind !== 'OUTCOMES' || onFailure.outcomes.length !== 2) return null
  const [condition, repeat] = onFailure.outcomes
  if (condition?.effectKind !== 'CONDITION' || repeat?.effectKind !== 'FOLLOW_UP_SAVE') return null
  const escalation = soleBranchCondition(repeat.onFailure, true)
  return escalation &&
    save.attempts.kind === 'ONCE' &&
    save.attempts.repeatOnFailure !== true &&
    repeat.timing === 'TARGET_TURN_END' &&
    repeat.attempts.kind === 'ONCE' &&
    repeat.attempts.repeatOnFailure !== true &&
    repeat.onSuccess.kind === 'END' &&
    !repeat.repeatAttemptGate &&
    !repeat.repeatRollInfluence &&
    (repeat.onDurationComplete === undefined || repeat.onDurationComplete.kind === 'END')
    ? { condition, repeat, escalation }
    : null
}

export function immediateFollowUpSaveEntries(
  authored: readonly CompiledEffectGroup['entries'][number][]
): {
  primaryEntries: readonly ImmediatePrimaryEntry[]
  saveEntry: ImmediateSaveEntry
} | null {
  // A hit's roll table is a result of its own beside these: it is neither a primary nor the save.
  const entries = authored.filter((entry) => !isRollTableEntry(entry))
  // A save that is the sole outcome of its own result block (a hit with no damage before its save,
  // as Spit Poison; a save on its own, perhaps restricted, ON_HIT path) is called after the
  // Effect's other hit outcomes, wherever its path is authored. Otherwise it ends its block.
  const saves = entries.filter(
    (entry) => 'outcome' in entry && entry.outcome.effectKind === 'FOLLOW_UP_SAVE'
  )
  const [onlySave] = saves
  const aloneInBlock =
    saves.length === 1 &&
    onlySave !== undefined &&
    'resultBlockId' in onlySave &&
    entries.every(
      (entry) =>
        entry === onlySave ||
        !('resultBlockId' in entry) ||
        entry.resultBlockId !== onlySave.resultBlockId
    )
  const saveEntry = aloneInBlock ? onlySave : entries.at(-1)
  const primaryEntries = entries.filter((entry) => entry !== saveEntry)
  if (!saveEntry) return null
  if (!('resultBlockId' in saveEntry) || !('outcome' in saveEntry)) return null
  const resultBlockId = saveEntry.resultBlockId
  if (
    saveEntry.resolutionKind !== 'DIRECT' ||
    (saveEntry.groupKind !== 'SEQUENTIAL' && !(aloneInBlock && saveEntry.groupKind === 'SINGLE')) ||
    saveEntry.pathCode !== 'ON_HIT' ||
    saveEntry.outcome.effectKind !== 'FOLLOW_UP_SAVE'
  ) {
    return null
  }
  const primary = [] as ImmediatePrimaryEntry[]
  for (const entry of primaryEntries) {
    if (!('resultBlockId' in entry) || !('outcome' in entry)) return null
    const outcome = entry.outcome
    if (
      entry.resolutionKind !== 'DIRECT' ||
      (aloneInBlock
        ? entry.groupKind !== 'SINGLE' && entry.groupKind !== 'SEQUENTIAL'
        : entry.groupKind !== 'SEQUENTIAL' || entry.resultBlockId !== resultBlockId) ||
      entry.pathCode !== 'ON_HIT' ||
      !UUID.test(entry.entryId) ||
      (outcome.effectKind !== 'MANUAL_ADJUDICATION' &&
        (outcome.effectKind !== 'DAMAGE' ||
          primaryDamageDiceCount(outcome) === null ||
          !isUuid(outcome.damageTypeId)))
    ) {
      return null
    }
    primary.push(entry as ImmediatePrimaryEntry)
  }
  return {
    primaryEntries: primary,
    saveEntry: saveEntry as ImmediateSaveEntry
  }
}

/** A hit's primary entries by authored outcome: a damage that scales by level has a row per level. */
export function primaryOutcomeRows(
  entries: readonly ImmediatePrimaryEntry[]
): readonly (readonly ImmediatePrimaryEntry[])[] {
  const rows = new Map<string, ImmediatePrimaryEntry[]>()
  for (const entry of entries) rows.set(entry.entryId, [...(rows.get(entry.entryId) ?? []), entry])
  return [...rows.values()]
}

/**
 * The DC of a hit's nested save: fixed in the graph, or the attacker's own (derived, or its spell
 * save DC) as settled on the action. A source with no such DC is refused; none is ever defaulted.
 */
export function nestedSaveDc(
  threshold: RuleGraphDefinition['nodes'][number]['inputs'][string] | undefined,
  sourceDc: unknown
): number {
  const dc =
    threshold?.kind === 'FACT'
      ? sourceDc
      : threshold?.kind === 'LITERAL'
        ? threshold.value
        : undefined
  if (typeof dc === 'number' && Number.isSafeInteger(dc)) return dc
  throw new Dnd5eEffectActionCompilerError(
    threshold?.kind === 'FACT'
      ? 'D&D nested save needs the save DC of its source, which has none.'
      : 'D&D nested save graph is invalid.'
  )
}

/** The authored duration of a hit's result block, which its follow-up save's condition lasts. */
export function immediateFollowUpSaveDuration(
  action: Dnd5eCompiledEffectActionSource
): CompiledDuration | undefined {
  const saveEntry = immediateFollowUpSaveEntries(action.compiledEffect.entries)?.saveEntry
  return saveEntry && 'duration' in saveEntry ? saveEntry.duration : undefined
}

/**
 * The dice one primary hit-damage outcome requests before the nested save: its exact bounded
 * term (a flat modifier or ability bonuses allowed, at most 15 dice) or none for a fixed amount. A
 * damage that scales by level is one such row per level, of which the hit rolls one.
 */
export function primaryDamageDiceCount(outcome: ImmediatePrimaryDamageOutcome): number | null {
  if (outcome.scalingKind !== 'NONE' && outcome.scalingKind !== 'PER_LEVEL') return null
  if (outcome.scalingKind === 'PER_LEVEL' && outcome.valueKind !== 'DICE') return null
  if (outcome.valueKind === 'FIXED')
    return Number.isSafeInteger(outcome.amount) && outcome.amount > 0 && !outcome.bonuses?.length
      ? 0
      : null
  if (outcome.valueKind !== 'DICE') return null
  // A constant authored as dice ("1") rolls nothing, like a fixed amount.
  if (/^[1-9]\d*$/.test(outcome.dice)) return outcome.bonuses?.length ? null : 0
  try {
    validateDamageBonuses(outcome.bonuses)
    const count = parseBoundedDiceConfiguration(outcome.dice).term.count
    return count <= 15 ? count : null
  } catch (error) {
    if (error instanceof CharacterRuleActionUnsupportedCompilationError) return null
    throw error
  }
}

type FailureBand = Extract<FollowUpSaveOutcome['onFailure'], { kind: 'OUTCOMES' }>

/** One set of outcomes a nested save may resolve: a branch's, or one Failed By row's. */
interface NestedSaveBand {
  pathCode: 'ON_SAVE_FAIL' | 'ON_SAVE_SUCCESS'
  /** Names the band's nodes. */
  name: string
  /** The row's margin, or null for a branch with no rows. */
  failedBy: number | null
  outcomes: FailureBand['outcomes']
  gate: FailureBand['gate']
}

type OutputBinding = { kind: 'NODE_OUTPUT'; nodeId: string; port: 'resultPath' }

/** The bands of a save, a failure's first. The repeat of an escalating save is no outcome of the hit. */
function nestedSaveBands(save: FollowUpSaveOutcome): NestedSaveBand[] {
  const failures =
    save.onFailure.kind === 'FAILED_BY_TIERS'
      ? save.onFailure.results.map((row) => ({
          failedBy: row.failedBy,
          failed: followUpSaveOnRow(save, row)
        }))
      : [{ failedBy: null, failed: save }]
  return [
    ...failures.flatMap(({ failedBy, failed }): NestedSaveBand[] => {
      if (failed.onFailure.kind !== 'OUTCOMES') return []
      // A band's timings are held by its active effects; this refuses one that cannot be.
      timedBandConditions(failed)
      const repeat = escalatingImmediateSave(failed)?.repeat
      return [
        {
          pathCode: 'ON_SAVE_FAIL',
          name: failedBy === null ? 'on_save_fail' : `failed-by-${failedBy}`,
          failedBy,
          outcomes: failed.onFailure.outcomes.filter((outcome) => outcome !== repeat),
          gate: failed.onFailure.gate
        }
      ]
    }),
    ...(save.onSuccess.kind === 'OUTCOMES'
      ? [
          {
            pathCode: 'ON_SAVE_SUCCESS' as const,
            name: 'on_save_success',
            failedBy: null,
            outcomes: save.onSuccess.outcomes,
            gate: save.onSuccess.gate
          }
        ]
      : [])
  ]
}

const NESTED_SAVE_RESULT_PATH: OutputBinding = {
  kind: 'NODE_OUTPUT',
  nodeId: 'nested-save-test',
  port: 'resultPath'
}

/**
 * A band's gate node: the save's result path, handed to the band's outcomes only while the target
 * passes the gate. A reduced-to-0 gate names the band's first outcome, a dice damage whose
 * application the interpreter checks. The receipt check that excuses the outcomes it holds back
 * (`heldBackByReducedToZeroGate` in the schema's ruleExecutionMechanics.ts) reads the band from this
 * node's trace and relies on the named damage being the band's first outcome.
 */
function nestedSaveBandGateNode(
  id: string,
  { name, outcomes }: NestedSaveBand,
  gate: NonNullable<NestedSaveBand['gate']>,
  resultPath: OutputBinding
) {
  const [first] = outcomes
  if (gate.kind === 'TARGET_CHALLENGE_RATING_AT_MOST')
    unsupported('D&D challenge rating gate belongs to a test path, not a nested save band.')
  if (
    gate.kind === 'REDUCED_TO_ZERO_BY' &&
    (first?.effectKind !== 'DAMAGE' ||
      first.valueKind !== 'DICE' ||
      first.id !== gate.damageOutcomeId)
  )
    unsupported('D&D reduced-to-0 gate must name the first damage of its nested save band.')
  return {
    id,
    operation: { key: DND5E_NESTED_SAVE_GATE_OPERATION_KEY, contractVersion: 2 },
    inputs: {
      resultPath,
      ...gateNodeInputs(
        gate.kind === 'REDUCED_TO_ZERO_BY'
          ? { gate, reducedToZeroByNodeId: `nested-save-${name}-1` }
          : { gate }
      )
    }
  }
}

/**
 * The save a hit calls for at once (isExactImmediateFollowUpSaveAction): one d20 against the fixed
 * DC, then each band's outcomes from the outcome registry, gated on the save's own result path. The
 * bands' damage shares one roll, as "half as much damage on a successful one" does.
 */
export function immediateFollowUpSaveGraphDefinition(
  action: Dnd5eCompiledEffectActionSource
): RuleGraphDefinition {
  const resolved = immediateFollowUpSaveEntries(action.compiledEffect.entries)
  const save = resolved?.saveEntry.outcome
  if (!resolved || !save || !isImmediateFollowUpSave(save))
    unsupported('D&D immediate follow-up save source is unavailable.')
  const { savingThrow } = save
  // A fixed DC is the graph's own; the attacker's (its spell save DC, or a derived one) is bound at the hit.
  const fixedDc = savingThrow.dcMethod === 'FIXED_DC' ? savingThrow.baseDc : null
  const threshold: RuleGraphDefinition['nodes'][number]['inputs'][string] =
    fixedDc === null
      ? { kind: 'FACT', factKey: DND5E_SAVE_DC_FACT_KEY }
      : { kind: 'LITERAL', value: fixedDc }
  const bands = nestedSaveBands(save)
  const outcomes = bands.flatMap((band) => band.outcomes)
  const failedByTiers = bands
    .flatMap(({ failedBy }) => failedBy ?? [])
    .sort((left, right) => left - right)
    .join(',')
  // The path each band's outcomes read: the save's own, through the row it is and its gate.
  const bandPaths = bands.map((band) => {
    const nodes: RuleGraphDefinition['nodes'][number][] = []
    const open = (node: RuleGraphDefinition['nodes'][number]): OutputBinding => {
      nodes.push(node)
      return { kind: 'NODE_OUTPUT', nodeId: node.id, port: 'resultPath' }
    }
    const ungated: OutputBinding =
      band.failedBy === null
        ? NESTED_SAVE_RESULT_PATH
        : open({
            id: `nested-save-row-${band.name}`,
            operation: { key: DND5E_NESTED_SAVE_ROW_OPERATION_KEY, contractVersion: 1 },
            inputs: {
              resultPath: NESTED_SAVE_RESULT_PATH,
              total: { kind: 'NODE_OUTPUT', nodeId: 'nested-save-test', port: 'total' },
              dc: threshold,
              outcomeRule: { kind: 'FACT', factKey: DND5E_TEST_OUTCOME_RULE_FACT_KEY },
              failedBy: { kind: 'LITERAL', value: band.failedBy },
              failedByTiers: { kind: 'LITERAL', value: failedByTiers }
            }
          })
    const gated = band.gate
      ? open(nestedSaveBandGateNode(`nested-save-gate-${band.name}`, band, band.gate, ungated))
      : ungated
    return { band, nodes, ungated, gated }
  })
  // Each condition of a path reads its own immunity fact; rows that restate one share it.
  const conditionsOn = (pathCode: NestedSaveBand['pathCode']) => [
    ...new Set(
      bands.flatMap((band) =>
        band.pathCode === pathCode
          ? band.outcomes.flatMap((outcome) =>
              outcome.effectKind === 'CONDITION' ? [outcome.conditionId] : []
            )
          : []
      )
    )
  ]
  const diceConfigs = new Set(
    outcomes.flatMap((outcome) =>
      outcome.effectKind === 'DAMAGE' && outcome.valueKind === 'DICE' ? [outcome.dice] : []
    )
  )
  if (diceConfigs.size > 1)
    unsupported('D&D immediate follow-up save damage must share one roll across its results.')
  const [diceConfig] = diceConfigs
  const dice = diceConfig === undefined ? null : boundedDiceTerm(diceConfig)
  if (dice && dice.modifier !== 0)
    unsupported('D&D immediate follow-up save dice exceed the exact bounded contract.')
  // A GM ruling before the save rolls nothing and sizes nothing.
  const primaryDamageEntries = resolved.primaryEntries.filter(
    ({ outcome }) => outcome.effectKind === 'DAMAGE'
  )
  // "The damage the hit dealt" is the damage of the save's own result block, never another path's.
  const ownBlockDamageId = primaryDamageEntries.find(
    (entry) => entry.resultBlockId === resolved.saveEntry.resultBlockId
  )?.outcome.id
  // A damage that scales by level rolls one of its rows: its largest bounds the dice.
  const primaryDiceCount = primaryOutcomeRows(primaryDamageEntries).reduce(
    (total, rows) =>
      total +
      Math.max(
        ...rows.map(({ outcome }) =>
          outcome.effectKind === 'DAMAGE' ? (primaryDamageDiceCount(outcome) ?? 0) : 0
        )
      ),
    0
  )
  // One TEST d20, doubled primary critical dice, one nested save d20, and the nested damage dice
  // must fit the coordinator-wide bound.
  if (
    1 + primaryDiceCount * 2 + 1 + (dice?.term.count ?? 0) >
    MAX_RULE_EXECUTION_AUTOMATIC_EVIDENCE_REQUESTS
  )
    unsupported('D&D immediate follow-up save dice exceed the coordinator-wide evidence bound.')
  if (outcomes.filter((outcome) => outcome.effectKind === 'HIT_POINT_MAXIMUM_REDUCTION').length > 1)
    unsupported('D&D immediate follow-up save reduces hit point maximum more than once.')
  const roll = dice ? rolledDiceNodes(dice.term, 'nested-save-') : null
  const bandOutcomeNodes = bandPaths.flatMap(({ band, ungated, gated }) =>
    band.outcomes.map((outcome, index) => {
      const { gate, pathCode } = band
      // The damage a reduced-to-0 gate names is dealt whatever the gate says; the gate holds the outcomes that follow it.
      const resultPath = gate?.kind === 'REDUCED_TO_ZERO_BY' && index === 0 ? ungated : gated
      const testNodeId = resultPath.nodeId
      const gatedByBand = testNodeId !== 'nested-save-test'
      uuid(outcome.id, 'D&D immediate follow-up save outcome identity')
      const id = `nested-save-${band.name}-${index + 1}`
      if (
        gatedByBand &&
        (outcome.effectKind === 'HIT_POINT_MAXIMUM_REDUCTION' ||
          outcome.effectKind === 'FORCED_MOVEMENT')
      )
        unsupported('D&D gated nested save outcomes are limited to path-gated proposals.')
      if (outcome.effectKind === 'HIT_POINT_MAXIMUM_REDUCTION') {
        const source = outcome.amountSource
        if (
          source.kind !== 'DAMAGE_TAKEN' ||
          source.damageOutcomeId !== ownBlockDamageId ||
          !UUID.test(source.damageOutcomeId) ||
          !hitPointMaximumReductionRecoveryTagsSchema.safeParse(outcome.recoveryTags).success
        )
          unsupported('D&D hit point maximum reduction must reduce by the damage the hit dealt.')
        const node = hitPointMaximumReductionProposalNode({
          id,
          resultPath,
          authorizedPath: pathCode,
          sourceDamageNodeId: 'proposal-on_hit',
          reduction: outcome
        })
        return { sourceEntryId: outcome.id, id, nodes: [node] }
      }
      if (outcome.effectKind === 'DAMAGE' && outcome.valueKind === 'DICE') {
        if (!roll || outcome.scalingKind !== 'NONE' || outcome.bonuses?.length)
          unsupported('D&D immediate follow-up save damage must be one unscaled roll.')
        const multiplier = damageMultiplier(outcome)
        const multiplied = multipliedDamage(`${id}-multiplied`, roll.subtotal, multiplier)
        const node = pathGatedProposalNode({
          id,
          pathCode,
          testNodeId,
          outcome: {
            kind: 'ENTRY_DICE_DAMAGE',
            diceConfig: outcome.dice,
            damageTypeId: damageTypeIdentity(outcome.damageTypeId),
            entryId: outcome.id,
            multiplier
          },
          conditionImmuneFactKey: undefined,
          amount: multiplied.amount
        })
        return { sourceEntryId: outcome.id, id, nodes: [...multiplied.nodes, node] }
      }
      const bounded = boundedOutcome(outcome, gatedByBand)
      const condition = outcome.effectKind === 'CONDITION' ? outcome.conditionId : null
      const node =
        bounded.kind === 'FORCED_MOVEMENT'
          ? forcedMovementProposalNode({
              id,
              sourceEntryId: outcome.id,
              resultPath,
              authoredPath: pathCode,
              outcome: bounded
            })
          : pathGatedProposalNode({
              id,
              pathCode,
              testNodeId,
              outcome: bounded,
              conditionImmuneFactKey:
                condition === null
                  ? undefined
                  : conditionImmuneFactKey(pathCode, conditionsOn(pathCode).indexOf(condition) + 1)
            })
      return { sourceEntryId: outcome.id, id, nodes: [node] }
    })
  )
  return {
    schemaVersion: 1,
    id: action.effectId,
    gameSystemId: DND5E_SYSTEM_ID,
    definitionFamilyKey: DND5E_EFFECT_ACTION_FAMILY_KEY,
    nodes: [
      ...dnd5eD20TestNodes('nested-save-d20'),
      {
        id: 'nested-save-test',
        operation: { key: DND5E_SAVE_TEST_OPERATION_KEY, contractVersion: 3 },
        inputs: {
          targetActorId: { kind: 'FACT', factKey: DND5E_TARGET_ACTOR_FACT_KEY },
          naturalD20: {
            kind: 'NODE_OUTPUT',
            nodeId: 'nested-save-d20',
            port: 'value'
          },
          addedTotal: {
            kind: 'NODE_OUTPUT',
            nodeId: 'nested-save-d20-added-dice',
            port: 'value'
          },
          modifier: { kind: 'FACT', factKey: DND5E_SAVE_MODIFIER_FACT_KEY },
          threshold,
          contributorChecksum: {
            kind: 'FACT',
            factKey: DND5E_ROLL_CONTRIBUTOR_CHECKSUM_FACT_KEY
          },
          outcomeRule: { kind: 'FACT', factKey: DND5E_TEST_OUTCOME_RULE_FACT_KEY }
        }
      },
      ...(roll?.nodes ?? []),
      ...bandPaths.flatMap(({ nodes }) => nodes),
      ...bandOutcomeNodes.flatMap(({ nodes }) => nodes)
    ],
    outputs: {
      nestedSaveAbilityDefinitionId: {
        kind: 'LITERAL',
        value: save.savingThrow.abilityDefinitionId
      }
    },
    sourceEntryBindings: [
      { sourceEntryId: resolved.saveEntry.entryId, nodeId: 'nested-save-test' },
      ...bandOutcomeNodes.map(({ sourceEntryId, id }) => ({ sourceEntryId, nodeId: id }))
    ]
  }
}

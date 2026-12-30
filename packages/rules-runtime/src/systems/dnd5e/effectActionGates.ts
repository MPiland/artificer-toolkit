import type { ResultBlockGateAuthored } from '@artificer-toolkit/shared/authored'
import type { CompiledEffectGroup } from '@artificer-toolkit/shared/compilers'
import {
  RULE_VALUE_KIND,
  type CompiledRuleGraph,
  type RuleInputBinding,
  type RuleValue,
  type RuleValueKind
} from '@artificer-toolkit/shared/rules'
import { damageReducedTargetToZero } from '@artificer-toolkit/schema/shared/ruleExecutionMechanics'

import type { CharacterRuleActionApplication } from '../../characterRuleActionSystemAdapter.js'
import {
  NO_HIT_POINT_CEILING,
  NO_HIT_POINT_FLOOR,
  hitPointGateBand,
  withinHitPointBand
} from '../../hitPointTiers.js'
import { selectScalingRow } from '../../scalingRowSelection.js'
import { sizeRank } from '../../systemSizes.js'
import { DND5E_SYSTEM_ID } from './characterActionCapabilityDiscovery.js'
import {
  DND5E_TARGET_CHALLENGE_RATING_FACT_KEY,
  DND5E_TARGET_CURRENT_HIT_POINTS_FACT_KEY,
  DND5E_TARGET_DAMAGE_TYPES_TAKEN_FACT_KEY,
  DND5E_TARGET_SIZE_RANK_FACT_KEY,
  NO_CHALLENGE_RATING,
  NO_SIZE_RANK,
  unsupported
} from './effectActionContracts.js'
import { scalingLevel, type Dnd5eEffectScalingFacts } from './effectActionScalingFacts.js'

/** The authored gate fields of a direct entry: a hit-point gate and the damage types that suppress it. */
export type Dnd5eAuthoredGates = {
  gate?: ResultBlockGateAuthored
  /** A band computed by the compiler (a hit-point tier's), standing in for an authored gate. */
  hitPointBand?: { above: number; atMost: number }
  /** The cap of an authored challenge rating gate, once the compiler has chosen the scaling row the source's level reaches. */
  challengeRatingCap?: number | undefined
  /** The node of the damage proposal the entry follows, resolved by the compiler from an authored `REDUCED_TO_ZERO_BY` gate. */
  reducedToZeroByNodeId?: string
  suppressedByDamageTypeIds?: readonly string[]
}

type GateInputs = Readonly<Record<string, RuleValue>>
type NodeInputs = CompiledRuleGraph['nodes'][number]['inputs']

/** What a committed gate is checked against: the evidence facts and the target's live hit points. */
type GateEvidence = {
  inputs: NodeInputs
  facts: Readonly<Record<string, RuleValue>>
  currentHitPoints: number
}

/**
 * One kind of condition on the target that a gated proposal's authorization follows from. Every
 * gate kind reads its own operation inputs, so a gated proposal is the conjunction of the table.
 * `admits` and `evidenceAdmits` answer null when the inputs or the evidence do not bind the gate.
 */
type GateKind = {
  inputKinds: Readonly<Record<string, RuleValueKind>>
  /** The node inputs an entry compiles for this gate; a gate it does not author is wide open. */
  nodeInputs(entry: Dnd5eAuthoredGates): Record<string, RuleInputBinding>
  /** Whether the operation's inputs admit the target. */
  admits(inputs: GateInputs): boolean | null
  /** Whether the committed evidence binds this gate faithfully, and what it admits. */
  evidenceAdmits(evidence: GateEvidence): boolean | null
}

function idList(value: unknown): string[] | null {
  if (typeof value !== 'string') return null
  try {
    const parsed: unknown = JSON.parse(value)
    return Array.isArray(parsed) && parsed.every((id) => typeof id === 'string') ? parsed : null
  } catch {
    return null
  }
}

/** The one text form of a set of damage type ids, so an operation and its evidence agree on it. */
export function damageTypeIdsText(ids: readonly string[]): string {
  return JSON.stringify([...new Set(ids)].sort())
}

/** The band a version 2 gate's literals bound, or null when they do not bound a non-empty one. */
export function literalHitPointBand(
  inputs: Readonly<Record<string, unknown>>
): { above: number; atMost: number } | null {
  const { hitPointsAbove: above, hitPointsAtMost: atMost } = inputs
  return typeof above === 'number' &&
    typeof atMost === 'number' &&
    Number.isSafeInteger(above) &&
    Number.isSafeInteger(atMost) &&
    above >= NO_HIT_POINT_FLOOR &&
    atMost > Math.max(above, 0)
    ? { above, atMost }
    : null
}

/** The hit-point band an entry's gate bounds; open when it authors none. */
export function authoredHitPointBand(gate: Dnd5eAuthoredGates['gate']): {
  above: number
  atMost: number
} {
  return gate && isHitPointGate(gate)
    ? hitPointGateBand(gate)
    : { above: NO_HIT_POINT_FLOOR, atMost: NO_HIT_POINT_CEILING }
}

/** An authored hit-point gate: the only kind the hit-point band reads. */
export function isHitPointGate(
  gate: ResultBlockGateAuthored
): gate is Extract<ResultBlockGateAuthored, { amount: number }> {
  return gate.kind === 'TARGET_HIT_POINTS_AT_MOST' || gate.kind === 'TARGET_HIT_POINTS_AT_LEAST'
}

/**
 * Whether a proposal's reduced-to-0 gate holds on the applications committed before it: the damage
 * proposal it names took the target from above 0 hit points to 0. A proposal with no such gate is
 * unaffected. Damage defenses resolve in interpretation, so only the applications can answer this.
 */
export function reducedToZeroGateHolds(
  inputs: NodeInputs,
  applications: readonly CharacterRuleActionApplication[]
): boolean {
  const binding = inputs.reducedToZeroByNodeId
  if (binding?.kind !== 'LITERAL' || typeof binding.value !== 'string' || binding.value === '')
    return true
  return damageReducedTargetToZero(applications, binding.value)
}

/**
 * A gate on a number the target carries as a fact: admitted while it is at most the entry's cap. An
 * entry with no cap binds 0 for both, so it admits every target and needs no fact.
 */
function factCapGate(input: {
  targetInput: string
  capInput: string
  factKey: string
  cap(entry: Dnd5eAuthoredGates): number | undefined
}): GateKind {
  const { targetInput, capInput, factKey } = input
  return {
    inputKinds: { [targetInput]: RULE_VALUE_KIND.NUMBER, [capInput]: RULE_VALUE_KIND.NUMBER },
    nodeInputs: (entry) => {
      const cap = input.cap(entry)
      return cap === undefined
        ? {
            [targetInput]: { kind: 'LITERAL', value: 0 },
            [capInput]: { kind: 'LITERAL', value: 0 }
          }
        : {
            [targetInput]: { kind: 'FACT', factKey },
            [capInput]: { kind: 'LITERAL', value: cap }
          }
    },
    admits: ({ [targetInput]: target, [capInput]: cap }) =>
      typeof target !== 'number' || typeof cap !== 'number' ? null : target <= cap,
    evidenceAdmits: ({ inputs, facts }) => {
      const target = inputs[targetInput]
      const cap = inputs[capInput]
      if (cap?.kind !== 'LITERAL' || typeof cap.value !== 'number') return null
      if (target?.kind === 'LITERAL')
        return typeof target.value === 'number' ? target.value <= cap.value : null
      const fact = facts[factKey]
      return target?.kind === 'FACT' && target.factKey === factKey && typeof fact === 'number'
        ? fact <= cap.value
        : null
    }
  }
}

export const DND5E_GATE_KINDS = {
  HIT_POINT_BAND: {
    inputKinds: {
      targetCurrentHitPoints: RULE_VALUE_KIND.NUMBER,
      hitPointsAbove: RULE_VALUE_KIND.NUMBER,
      hitPointsAtMost: RULE_VALUE_KIND.NUMBER
    },
    nodeInputs: ({ gate, hitPointBand }) => {
      const band = hitPointBand ?? authoredHitPointBand(gate)
      return {
        targetCurrentHitPoints: { kind: 'FACT', factKey: DND5E_TARGET_CURRENT_HIT_POINTS_FACT_KEY },
        hitPointsAbove: { kind: 'LITERAL', value: band.above },
        hitPointsAtMost: { kind: 'LITERAL', value: band.atMost }
      }
    },
    admits: (inputs) => {
      const { targetCurrentHitPoints } = inputs
      const band = literalHitPointBand(inputs)
      return typeof targetCurrentHitPoints !== 'number' ||
        !Number.isSafeInteger(targetCurrentHitPoints) ||
        targetCurrentHitPoints < 0 ||
        !band
        ? null
        : withinHitPointBand(targetCurrentHitPoints, band.above, band.atMost)
    },
    evidenceAdmits: ({ inputs, facts, currentHitPoints }) => {
      const hitPoints = inputs.targetCurrentHitPoints
      const floor = inputs.hitPointsAbove
      const ceiling = inputs.hitPointsAtMost
      const band = literalHitPointBand({
        hitPointsAbove: floor?.kind === 'LITERAL' ? floor.value : undefined,
        hitPointsAtMost: ceiling?.kind === 'LITERAL' ? ceiling.value : undefined
      })
      return hitPoints?.kind === 'FACT' &&
        hitPoints.factKey === DND5E_TARGET_CURRENT_HIT_POINTS_FACT_KEY &&
        band !== null &&
        facts[DND5E_TARGET_CURRENT_HIT_POINTS_FACT_KEY] === currentHitPoints
        ? withinHitPointBand(currentHitPoints, band.above, band.atMost)
        : null
    }
  },
  /**
   * The target's challenge rating is at most the cap. A target with no challenge rating carries
   * {@link NO_CHALLENGE_RATING}, which no authored cap admits.
   */
  CHALLENGE_RATING_CAP: factCapGate({
    targetInput: 'targetChallengeRating',
    capInput: 'maxChallengeRating',
    factKey: DND5E_TARGET_CHALLENGE_RATING_FACT_KEY,
    cap: ({ challengeRatingCap }) => challengeRatingCap
  }),
  /**
   * The target's size is at most the gate's, by their steps in the System's size list. A target
   * with no size carries {@link NO_SIZE_RANK}, which no authored size admits.
   */
  SIZE_CAP: factCapGate({
    targetInput: 'targetSizeRank',
    capInput: 'maxSizeRank',
    factKey: DND5E_TARGET_SIZE_RANK_FACT_KEY,
    cap: ({ gate }) => {
      if (gate?.kind !== 'TARGET_SIZE_AT_MOST') return undefined
      return (
        sizeRank(DND5E_SYSTEM_ID, gate.size) ??
        unsupported('D&D size gate names a size the System does not define.')
      )
    }
  }),
  /**
   * The target was taken from above 0 to 0 hit points by the named damage proposal of the same
   * graph. Damage defenses resolve only when a trace is interpreted, so the graph admits and the
   * interpreter holds the proposal back unless that damage application reduced the target
   * ({@link reducedToZeroGateNodeId}); '' leaves the proposal ungated by it.
   */
  REDUCED_TO_ZERO_BY: {
    inputKinds: { reducedToZeroByNodeId: RULE_VALUE_KIND.TEXT },
    nodeInputs: ({ reducedToZeroByNodeId }) => ({
      reducedToZeroByNodeId: { kind: 'LITERAL', value: reducedToZeroByNodeId ?? '' }
    }),
    admits: ({ reducedToZeroByNodeId }) =>
      typeof reducedToZeroByNodeId === 'string' ? true : null,
    evidenceAdmits: ({ inputs }) => {
      const binding = inputs.reducedToZeroByNodeId
      return binding?.kind === 'LITERAL' && typeof binding.value === 'string' ? true : null
    }
  },
  DAMAGE_TYPE_SUPPRESSION: {
    inputKinds: {
      targetDamageTypesTaken: RULE_VALUE_KIND.TEXT,
      suppressedDamageTypeIds: RULE_VALUE_KIND.TEXT
    },
    nodeInputs: ({ suppressedByDamageTypeIds }) => ({
      targetDamageTypesTaken: { kind: 'FACT', factKey: DND5E_TARGET_DAMAGE_TYPES_TAKEN_FACT_KEY },
      suppressedDamageTypeIds: {
        kind: 'LITERAL',
        value: damageTypeIdsText(suppressedByDamageTypeIds ?? [])
      }
    }),
    admits: (inputs) => {
      const taken = idList(inputs.targetDamageTypesTaken)
      const suppressed = idList(inputs.suppressedDamageTypeIds)
      return taken && suppressed ? !taken.some((id) => suppressed.includes(id)) : null
    },
    evidenceAdmits: ({ inputs, facts }) => {
      const taken = inputs.targetDamageTypesTaken
      const suppressed = inputs.suppressedDamageTypeIds
      const takenIds = idList(facts[DND5E_TARGET_DAMAGE_TYPES_TAKEN_FACT_KEY])
      const suppressedIds = suppressed?.kind === 'LITERAL' ? idList(suppressed.value) : null
      return taken?.kind === 'FACT' &&
        taken.factKey === DND5E_TARGET_DAMAGE_TYPES_TAKEN_FACT_KEY &&
        takenIds &&
        suppressedIds
        ? !takenIds.some((id) => suppressedIds.includes(id))
        : null
    }
  }
} satisfies Record<string, GateKind>

const GATES: readonly GateKind[] = Object.values(DND5E_GATE_KINDS)

/** The operation input kinds a gated proposal adds to its base: every gate kind's. */
export const DND5E_GATE_INPUT_KINDS: Readonly<Record<string, RuleValueKind>> = Object.assign(
  {},
  ...GATES.map(({ inputKinds }) => inputKinds)
)

/** Whether an entry authors any gate, and so compiles to a gated (version 2) proposal. */
/**
 * The gates a test path's outcome binds, as a direct outcome does: the entry's authored hit-point gate
 * and damage-type suppression, which belong to a kill, condition or heal outcome, and the gates the
 * compiler resolved: the band of the hit-point tier it belongs to and the damage node a reduced-to-0
 * gate follows.
 */
export function testPathGates(
  entry: CompiledEffectGroup['entries'][number],
  outcomeKind: string,
  {
    hitPointBand,
    reducedToZeroByNodeId,
    challengeRatingCap
  }: Pick<Dnd5eAuthoredGates, 'hitPointBand' | 'reducedToZeroByNodeId' | 'challengeRatingCap'> = {}
): Dnd5eAuthoredGates {
  const { gate, suppressedByDamageTypeIds }: Dnd5eAuthoredGates = 'outcome' in entry ? entry : {}
  const authoredGate =
    gate && (isHitPointGate(gate) || gate.kind === 'TARGET_SIZE_AT_MOST') ? gate : undefined
  if (authoredGate && isHitPointGate(authoredGate) && hitPointBand)
    unsupported('D&D hit-point tier outcome cannot author its own hit-point gate.')
  const authored = {
    ...(authoredGate ? { gate: authoredGate } : {}),
    ...(suppressedByDamageTypeIds?.length ? { suppressedByDamageTypeIds } : {})
  }
  refuseUnboundGate(authored, outcomeKind)
  return {
    ...authored,
    ...(hitPointBand ? { hitPointBand } : {}),
    ...(challengeRatingCap !== undefined ? { challengeRatingCap } : {}),
    ...(reducedToZeroByNodeId ? { reducedToZeroByNodeId } : {})
  }
}

const GATED_OUTCOME_KINDS: readonly string[] = ['KILL', 'CONDITION_APPLY', 'HEAL']

/** A gate belongs to a kill, condition or heal outcome; any other outcome refuses one rather than skip it. */
export function refuseUnboundGate(gates: Dnd5eAuthoredGates, outcomeKind: string): void {
  if (isGated(gates) && !GATED_OUTCOME_KINDS.includes(outcomeKind))
    unsupported('D&D hit-point gate belongs to a kill, condition or heal outcome.')
}

/**
 * The gates a direct entry authors on its outcome, when it authors any. A direct outcome has no test
 * path to follow or scale with, so a gate that needs one is refused rather than skipped.
 */
export function directGates(
  entry: CompiledEffectGroup['entries'][number] | undefined
): Dnd5eAuthoredGates | undefined {
  const gates = entry?.resolutionKind === 'DIRECT' && isGated(entry) ? entry : undefined
  if (
    gates?.gate?.kind === 'REDUCED_TO_ZERO_BY' ||
    gates?.gate?.kind === 'TARGET_CHALLENGE_RATING_AT_MOST'
  )
    unsupported('D&D reduced-to-0 and challenge rating gates belong to a test path.')
  return gates
}

/** Refuses a plan that carries the direct entry's gates but binds none of them. */
export function refuseDirectGates(gates: Dnd5eAuthoredGates | undefined): void {
  if (gates !== undefined) unsupported('D&D hit-point gate belongs to a direct outcome.')
}

export function isGated(entry: Dnd5eAuthoredGates): boolean {
  return (
    entry.gate !== undefined ||
    entry.hitPointBand !== undefined ||
    entry.challengeRatingCap !== undefined ||
    entry.reducedToZeroByNodeId !== undefined ||
    (entry.suppressedByDamageTypeIds?.length ?? 0) > 0
  )
}

/** The node inputs of a gated entry: every gate kind binds its own, open when not authored. */
export function gateNodeInputs(entry: Dnd5eAuthoredGates): Record<string, RuleInputBinding> {
  return Object.assign({}, ...GATES.map((gate) => gate.nodeInputs(entry)))
}

/** Whether the target passes every gate, or null when an input does not bind one. */
export function gatesAdmit(inputs: GateInputs): boolean | null {
  const verdicts = GATES.map((gate) => gate.admits(inputs))
  return verdicts.includes(null) ? null : verdicts.every(Boolean)
}

/**
 * Whether a proposal's authorization follows from its gates on the evidence: an ungated (version
 * 1) proposal binds none and always authorizes; a gated one binds every gate kind and authorizes
 * exactly while the target passes them all (and `otherwiseAuthorized`, the proposal's own protection).
 */
export function gateEvidenceIsValid(
  input: { execution: { evidence: { facts: Readonly<Record<string, RuleValue>> } } } & {
    currentHitPoints: number
    /** The hit points the graph's facts were taken at, when earlier applications have moved `currentHitPoints`. */
    startingHitPoints?: number
  },
  publishedNode: { inputs: NodeInputs },
  trace: { operation: { contractVersion: number }; outputs: Record<string, unknown> },
  otherwiseAuthorized = true
): boolean {
  if (trace.operation.contractVersion === 1)
    return (
      Object.keys(DND5E_GATE_INPUT_KINDS).every((key) => publishedNode.inputs[key] === undefined) &&
      trace.outputs.authorized === true
    )
  const verdicts = GATES.map((gate) =>
    gate.evidenceAdmits({
      inputs: publishedNode.inputs,
      facts: input.execution.evidence.facts,
      currentHitPoints: input.startingHitPoints ?? input.currentHitPoints
    })
  )
  return (
    !verdicts.includes(null) &&
    trace.outputs.authorized === (otherwiseAuthorized && verdicts.every(Boolean))
  )
}

/**
 * The facts a published graph's gate inputs read, from the target's derived facts; a gate the graph
 * does not bind adds none.
 */
export function gateFacts(
  graph: Pick<CompiledRuleGraph, 'nodes'>,
  target: {
    targetDamageTypesTaken?: readonly string[]
    challengeRatingValue?: unknown
    size?: unknown
  }
): Record<string, RuleValue> {
  return {
    ...(graph.nodes.some((node) => node.inputs.targetDamageTypesTaken !== undefined)
      ? {
          [DND5E_TARGET_DAMAGE_TYPES_TAKEN_FACT_KEY]: damageTypeIdsText(
            target.targetDamageTypesTaken ?? []
          )
        }
      : {}),
    ...(graph.nodes.some((node) => node.inputs.targetChallengeRating?.kind === 'FACT')
      ? {
          [DND5E_TARGET_CHALLENGE_RATING_FACT_KEY]:
            typeof target.challengeRatingValue === 'number'
              ? target.challengeRatingValue
              : NO_CHALLENGE_RATING
        }
      : {}),
    ...(graph.nodes.some((node) => node.inputs.targetSizeRank?.kind === 'FACT')
      ? {
          [DND5E_TARGET_SIZE_RANK_FACT_KEY]:
            sizeRank(DND5E_SYSTEM_ID, typeof target.size === 'string' ? target.size : null) ??
            NO_SIZE_RANK
        }
      : {})
  }
}

/**
 * The cap a level scaled challenge rating gate allows the source's level: the scaling row the level
 * reaches, else the gate's own maximum. Undefined when the entry authors no such gate or the level
 * reaches no cap, in which case a gate that is authored is never met (the block is not owed).
 */
export function challengeRatingGateCap(
  gate: ResultBlockGateAuthored | undefined,
  facts: Dnd5eEffectScalingFacts
): number | undefined {
  if (gate?.kind !== 'TARGET_CHALLENGE_RATING_AT_MOST') return undefined
  const row = gate.scaling
    ? selectScalingRow(gate.scaling.breakpoints, scalingLevel(gate.scaling, facts))
    : null
  return row?.value.maxChallengeRating ?? gate.maxChallengeRating
}

/** Whether the entry is owed at the source's level: a challenge rating gate that reaches no cap owes nothing. */
export function challengeRatingGateOwed(
  entry: CompiledEffectGroup['entries'][number],
  facts: Dnd5eEffectScalingFacts
): boolean {
  const gate = 'gate' in entry ? entry.gate : undefined
  return (
    gate?.kind !== 'TARGET_CHALLENGE_RATING_AT_MOST' ||
    challengeRatingGateCap(gate, facts) !== undefined
  )
}

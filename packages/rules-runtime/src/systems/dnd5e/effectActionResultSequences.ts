import type { ServerPublishedRuleDefinitionDto } from '@artificer-toolkit/schema/shared/ruleExecutionCore'
import { DND5E_MANUAL_ADJUDICATION_PROPOSAL_OPERATION_KEY } from '@artificer-toolkit/schema/systems/dnd5e/schemaExtension'
import type { CompiledEffectGroup } from '@artificer-toolkit/shared/compilers'
import { checksumCanonicalJson } from '@artificer-toolkit/shared/canonicalJson'
import type { RuleGraphDefinition } from '@artificer-toolkit/shared/rules'
import { resultTierOf } from '../../resultTiers.js'
import {
  DND5E_TARGET_ACTOR_FACT_KEY,
  DND5E_TARGET_STATE_CHECKSUM_FACT_KEY,
  unsupported,
  type Dnd5eCompiledEffectActionSource
} from './effectActionContracts.js'
import { conditionBlockGraphDefinition } from './effectActionFixedOutcomeGraph.js'
import { resultTierActions } from './effectActionNarrowing.js'
import { blockGrantEntry } from './effectActionModifierGrants.js'
import { publishedGraph } from './effectActionPublishedGraph.js'
import { authoredAlike, isRepeatCarrierEntry } from './effectActionRepeatCarrier.js'
import {
  DND5E_TEST_RESULT_PATHS,
  dnd5eTestKind,
  entryResultGate,
  isDnd5eRolledTest
} from './effectActionTest.js'
import { outlastsItsUse } from './effectActionTestOutcomes.js'

export type CompiledOutcomeEntry = Extract<
  CompiledEffectGroup['entries'][number],
  { outcome: unknown }
>

/**
 * A result an action applies on its use with the others it states, whether its block is a single
 * result or a sequence: no pick or tier selects it, and it names no reach of its own.
 */
function appliesOnUse(
  entry: CompiledEffectGroup['entries'][number]
): entry is CompiledOutcomeEntry {
  return (
    'outcome' in entry &&
    entry.resolutionKind === 'DIRECT' &&
    entry.groupKind !== 'CHOICE' &&
    entry.pathCode === 'ON_USE' &&
    resultTierOf(entry) === null &&
    !entry.rangeOverride &&
    !entry.targetingOverride
  )
}

/** A result one timed effect holds with the others of its block: a condition or a grant. */
function isHeldTogether({ outcome }: CompiledOutcomeEntry): boolean {
  return outcome.effectKind === 'CONDITION' || outcome.effectKind === 'APPLY_GRANT'
}

function isActivatedAction({ invocation }: CompiledEffectGroup): boolean {
  return invocation.kind === 'ACTION' && invocation.triggerCode === 'ACTIVATED'
}

/**
 * A cast of ON_USE results held in one active effect (D156): at most one grant and at most one
 * recurring heal, the effect-bearing entries, with at most one immediate heal beside them. They
 * share the target, the duration and the maintenance, the grant and the recurring heal also the
 * turns that count them and the events that end them, and no test decides them. Null for any
 * other action, so results that end on different terms are each held on their own (RULES-6.1).
 */
export function sequentialComposition(action: Dnd5eCompiledEffectActionSource): null | {
  grant: CompiledOutcomeEntry | null
  recurring: CompiledOutcomeEntry | null
  immediate: CompiledOutcomeEntry | null
} {
  const { entries } = action.compiledEffect
  if (entries.length < 2 || !isActivatedAction(action.compiledEffect)) return null
  const composed = entries.filter(appliesOnUse)
  const [first] = composed
  const durationKey = ({ duration }: CompiledOutcomeEntry) => JSON.stringify(duration ?? null)
  if (
    !first ||
    composed.length !== entries.length ||
    composed.some(
      (entry) =>
        durationKey(entry) !== durationKey(first) ||
        entry.maintenanceDefinitionId !== first.maintenanceDefinitionId
    )
  )
    return null
  const grants = composed.filter(({ outcome }) => outcome.effectKind === 'APPLY_GRANT')
  const heals = composed.filter(({ outcome }) => outcome.effectKind === 'HEAL')
  const recurring = heals.filter(({ lifecycle }) => lifecycle?.recurringKind !== undefined)
  const immediate = heals.filter(({ lifecycle }) => lifecycle === undefined)
  // The one effect counts the recurring heal's turns and ends as it does, so a grant it holds must
  // be counted on the same turns and ended by the same events.
  const endsAs = ({ lifecycle }: CompiledOutcomeEntry) => {
    const { recurringKind: _recurringKind, ...ends } = lifecycle ?? {}
    return JSON.stringify(ends)
  }
  if (
    grants.length + recurring.length + immediate.length !== composed.length ||
    grants.length > 1 ||
    recurring.length > 1 ||
    immediate.length > 1 ||
    grants.length + recurring.length === 0 ||
    (grants[0] && recurring[0] && endsAs(grants[0]) !== endsAs(recurring[0]))
  )
    return null
  return {
    grant: grants[0] ?? null,
    recurring: recurring[0] ?? null,
    immediate: immediate[0] ?? null
  }
}

/** The action narrowed to one of its entries, as a cast of that entry alone would author it. */
export function singleEntryAction(
  action: Dnd5eCompiledEffectActionSource,
  entry: CompiledOutcomeEntry
): Dnd5eCompiledEffectActionSource {
  return {
    ...action,
    compiledEffect: { ...action.compiledEffect, entries: [{ ...entry, groupKind: 'SINGLE' }] }
  }
}

/**
 * An ON_USE SEQUENCE whose other outcomes are all GM rulings (D156): its one executable outcome
 * compiles as the action's result, and each ruling stays beside it as a manual-adjudication node.
 * A sequence of rulings alone (Awaken) leads with its first ruling. A sequence with two executable
 * outcomes is not split, so the one-result rule refuses it.
 */
export function rulingSequence(action: Dnd5eCompiledEffectActionSource): {
  executable: Dnd5eCompiledEffectActionSource
  rulings: readonly Dnd5eCompiledEffectActionSource['compiledEffect']['entries'][number][]
} | null {
  const { entries } = action.compiledEffect
  if (
    entries.length < 2 ||
    !entries.every(
      (entry) =>
        entry.resolutionKind === 'DIRECT' &&
        entry.groupKind === 'SEQUENTIAL' &&
        entry.pathCode === 'ON_USE'
    )
  )
    return null
  const isRuling = (entry: (typeof entries)[number]) =>
    'outcome' in entry && entry.outcome.effectKind === 'MANUAL_ADJUDICATION'
  const rulings = entries.filter(isRuling)
  const executable = entries.filter((entry) => !isRuling(entry))
  if (executable.length > 1) return null
  // A sequence of rulings alone has no executable outcome: its first ruling stands as the action's
  // result and the others sit beside it, each bound to its own authored entry.
  const [lead, ...beside] = executable.length === 0 ? rulings : executable
  return {
    executable: {
      ...action,
      compiledEffect: {
        ...action.compiledEffect,
        entries: [{ ...lead!, groupKind: 'SINGLE' }]
      }
    },
    rulings: executable.length === 0 ? beside : rulings
  }
}

/**
 * A ruling sequence's executable result with each ruling beside it as a manual-adjudication proposal
 * on the same target, bound to its authored entry so the commit carries the GM's instructions.
 */
export function withRulingNodes(
  definition: RuleGraphDefinition,
  rulings: NonNullable<ReturnType<typeof rulingSequence>>['rulings']
): ServerPublishedRuleDefinitionDto {
  const rulingNodes = rulings.map((entry, index) => ({
    entryId: entry.entryId,
    node: {
      id: `manual_adjudication-${index + 1}`,
      operation: { key: DND5E_MANUAL_ADJUDICATION_PROPOSAL_OPERATION_KEY, contractVersion: 1 },
      inputs: {
        targetActorId: { kind: 'FACT', factKey: DND5E_TARGET_ACTOR_FACT_KEY },
        targetStateChecksum: { kind: 'FACT', factKey: DND5E_TARGET_STATE_CHECKSUM_FACT_KEY }
      }
    } satisfies RuleGraphDefinition['nodes'][number]
  }))
  return publishedGraph({
    ...definition,
    nodes: [...definition.nodes, ...rulingNodes.map(({ node }) => node)],
    sourceEntryBindings: [
      ...(definition.sourceEntryBindings ?? []),
      ...rulingNodes.map(({ entryId, node }) => ({ sourceEntryId: entryId, nodeId: node.id }))
    ]
  })
}

/** The conditions an action's entries apply, each compiled as the condition it applies alone. */
export function appliedConditions<TOutcome>(
  action: Dnd5eCompiledEffectActionSource,
  compile: (single: Dnd5eCompiledEffectActionSource) => TOutcome
) {
  return action.compiledEffect.entries.flatMap((entry) =>
    'outcome' in entry && entry.outcome.effectKind === 'CONDITION'
      ? [{ entry, outcome: compile(singleEntryAction(action, entry)) }]
      : []
  )
}

/**
 * The conditions and grants one ON_USE result block applies with no attack or save (invisible and
 * resistant for 1 minute): one cast, whose conditions one timed effect holds with the block's grants
 * and ends together. False for any other action.
 */
export function holdsOneResultBlock(action: Dnd5eCompiledEffectActionSource): boolean {
  const { entries } = action.compiledEffect
  const held = entries.filter(appliesOnUse).filter(isHeldTogether)
  return (
    entries.length > 1 &&
    isActivatedAction(action.compiledEffect) &&
    held.length === entries.length &&
    held.every(({ resultBlockId }) => resultBlockId === held[0]?.resultBlockId) &&
    held.some(({ outcome }) => outcome.effectKind === 'CONDITION')
  )
}

/**
 * The ON_USE results an action applies with no attack or save, each the cast of that result alone
 * (END_EFFECTS then APPLY_GRANT, RULES-2.T6h; a heal beside a buff), in authored order in one commit.
 * The conditions and grants of one result block are one result, since they end together (see
 * `holdsOneResultBlock`); results in different blocks each hold their own effect, which ends on its
 * own terms (RULES-6.1). The cast of each is returned in that order; null for any other action,
 * including those with a ruling or a composed heal and grant, which have homes of their own.
 */
export function directResultSequence(
  action: Dnd5eCompiledEffectActionSource,
  holdsLastingEffect: (action: Dnd5eCompiledEffectActionSource) => boolean
): Dnd5eCompiledEffectActionSource[] | null {
  const { entries } = action.compiledEffect
  if (
    entries.length < 2 ||
    !isActivatedAction(action.compiledEffect) ||
    rulingSequence(action) ||
    sequentialComposition(action) ||
    holdsOneResultBlock(action)
  )
    return null
  // A follow-up save belongs to the effect it follows; that result's own plan carries it.
  const results = entries
    .filter(appliesOnUse)
    .filter((entry) => entry.outcome.effectKind !== 'FOLLOW_UP_SAVE')
  if (results.length !== entries.length) return null

  const casts = results.flatMap((entry) => {
    const held = results.filter(
      (candidate) => isHeldTogether(candidate) && candidate.resultBlockId === entry.resultBlockId
    )
    if (isHeldTogether(entry) && held.length > 1) {
      if (entry !== held[0]) return []
      if (held.some(({ outcome }) => outcome.effectKind === 'CONDITION'))
        return [{ ...action, compiledEffect: { ...action.compiledEffect, entries: held } }]
      // Grants alone are one grant, as a failed save's or a hit's are.
      return [singleEntryAction(action, blockGrantEntry(held)!)]
    }
    const alone = singleEntryAction(action, entry)
    if (holdsLastingEffect(alone)) return [alone]
    // The result block states one duration, lifecycle and chosen item for all its results, but only
    // a result that holds a lasting effect has a use for them: the others (END_EFFECTS) are instant.
    const {
      duration: _duration,
      lifecycle: _lifecycle,
      chosenItem: _chosenItem,
      maintenanceDefinitionId: _maintenance,
      ...instant
    } = entry
    return [singleEntryAction(action, instant)]
  })
  return casts
}

/**
 * The result blocks of an attack or a save that outlast the roll, each as the action its plan reads,
 * so each block ends on its own terms (RULES-6.1). A block outlasts the roll when it holds a grant,
 * or a condition or a removal from play with a lifetime. The first block's action keeps every result
 * outside the others (the damage, a source immunity), as an action with one such block reads them;
 * each further block's action holds its own results alone. Every plan of a split action is gated
 * on its block's result path, so results on paths that exclude each other never both leave an
 * effect. An action with at most one such block is returned whole and ungated. So is a grant
 * authored alike on both results, which is one grant whatever the roll, and an action with a roll
 * table, which is narrowed to a row first. An action with tiered results has the blocks of each tier.
 */
export function testResultBlocks(action: Dnd5eCompiledEffectActionSource): {
  block: Dnd5eCompiledEffectActionSource
  resultGate: { paths: string[] } | null
}[] {
  const { entries, invocation } = action.compiledEffect
  const kind = dnd5eTestKind(invocation)
  const whole = [{ block: action, resultGate: null }]
  if (
    !isDnd5eRolledTest(kind) ||
    entries.some((entry) => !('outcome' in entry) || entry.resolutionKind !== 'DIRECT')
  )
    return whole
  const tiers = resultTierActions(action)
  if (tiers) return tiers.flatMap(({ tierAction }) => testResultBlocks(tierAction))
  const resultPaths: readonly string[] = DND5E_TEST_RESULT_PATHS[kind]
  const lasting = entries.flatMap((entry) =>
    'outcome' in entry &&
    resultPaths.includes(entry.pathCode) &&
    !isRepeatCarrierEntry(entry) &&
    (entry.outcome.effectKind === 'APPLY_GRANT' ||
      (['CONDITION', 'REMOVE_FROM_PLAY'].includes(entry.outcome.effectKind) &&
        outlastsItsUse(entry)))
      ? [entry]
      : []
  )
  const blockIds = [...new Set(lasting.map(({ resultBlockId }) => resultBlockId))]
  const [grant, other] = lasting
  if (
    blockIds.length < 2 ||
    (grant &&
      other &&
      lasting.length === 2 &&
      grant.outcome.effectKind === 'APPLY_GRANT' &&
      other.outcome.effectKind === 'APPLY_GRANT' &&
      grant.pathCode !== other.pathCode &&
      (kind === 'SAVE' || [grant, other].some(({ pathCode }) => pathCode === 'ON_MISS')) &&
      authoredAlike(grant) === authoredAlike(other))
  )
    return whole
  return blockIds.map((blockId, index) => {
    const held = entries.filter((entry) => {
      const entryBlockId = 'resultBlockId' in entry ? entry.resultBlockId : null
      return (
        entryBlockId === blockId || (index === 0 && !blockIds.some((id) => id === entryBlockId))
      )
    })
    const lead = lasting.find(({ resultBlockId }) => resultBlockId === blockId)!
    return {
      block: { ...action, compiledEffect: { ...action.compiledEffect, entries: held } },
      resultGate: entryResultGate(action, lead.pathCode) ?? null
    }
  })
}

/** The action a plan reads for `entry`: its result block's (see `testResultBlocks`), or the action whole. */
export function testResultBlockOf(
  action: Dnd5eCompiledEffectActionSource,
  entry: { id: string }
): Dnd5eCompiledEffectActionSource {
  return (
    testResultBlocks(action).find(({ block }) =>
      block.compiledEffect.entries.some(({ id }) => id === entry.id)
    )?.block ?? action
  )
}

/**
 * The graph of a direct result sequence: the compiled graphs of its results side by side in
 * authored order. Conditions of several results are numbered as one block's are, so each binds its
 * own immunity fact. A lasting result whose graph repeats an earlier one node for node (a second
 * grant) adds nothing: its plan holds its outcome, and the node only marks the target. Any other
 * results that would share a node or an output port (two heals) are refused, since the commit could
 * not tell their amounts apart.
 */
export function mergeDirectResultGraphs(
  action: Dnd5eCompiledEffectActionSource,
  results: readonly {
    definition: RuleGraphDefinition
    conditions: Parameters<typeof conditionBlockGraphDefinition>[1]
    /** Whether an active-effect plan holds the result. */
    lasting: boolean
  }[]
): ServerPublishedRuleDefinitionDto {
  const applying = results.filter(({ conditions }) => conditions.length > 0)
  const kept: RuleGraphDefinition[] = []
  for (const result of results) {
    const definition =
      applying.length < 2 || result.conditions.length === 0
        ? result.definition
        : result === applying[0]
          ? conditionBlockGraphDefinition(
              action,
              applying.flatMap(({ conditions }) => conditions)
            )
          : null
    const marked = new Set(kept.flatMap(({ nodes }) => nodes).map(checksumCanonicalJson))
    if (
      definition &&
      !(result.lasting && definition.nodes.every((node) => marked.has(checksumCanonicalJson(node))))
    )
      kept.push(definition)
  }
  const [first] = kept
  if (!first) unsupported('D&D direct result sequence has no result.')
  const nodes = kept.flatMap((definition) => definition.nodes)
  if (new Set(nodes.map(({ id }) => id)).size !== nodes.length)
    unsupported('D&D direct results of one kind cannot share a cast.')
  const outputs: Record<string, RuleGraphDefinition['outputs'][string]> = {}
  for (const definition of kept) {
    for (const [port, binding] of Object.entries(definition.outputs)) {
      // Every result lands on the one target: the first result's binding stands for all of them.
      if (port in outputs && port !== 'targetActorId')
        unsupported('D&D direct results cannot share the output ' + port + '.')
      outputs[port] ??= binding
    }
  }
  const sourceEntryBindings = kept.flatMap((definition) => definition.sourceEntryBindings ?? [])
  return publishedGraph({
    ...first,
    nodes,
    outputs,
    ...(sourceEntryBindings.length > 0 && { sourceEntryBindings })
  })
}

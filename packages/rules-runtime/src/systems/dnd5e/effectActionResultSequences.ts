import type { ServerPublishedRuleDefinitionDto } from '@artificer-toolkit/schema/shared/ruleExecutionCore'
import { DND5E_MANUAL_ADJUDICATION_PROPOSAL_OPERATION_KEY } from '@artificer-toolkit/schema/systems/dnd5e/schemaExtension'
import type { CompiledEffectGroup } from '@artificer-toolkit/shared/compilers'
import type { RuleGraphDefinition } from '@artificer-toolkit/shared/rules'
import {
  DND5E_TARGET_ACTOR_FACT_KEY,
  DND5E_TARGET_STATE_CHECKSUM_FACT_KEY,
  unsupported,
  type Dnd5eCompiledEffectActionSource
} from './effectActionContracts.js'
import { blockGrantEntry } from './effectActionModifierGrants.js'
import { publishedGraph } from './effectActionPublishedGraph.js'

export type CompiledOutcomeEntry = Extract<
  CompiledEffectGroup['entries'][number],
  { outcome: unknown }
>

/**
 * A result an action applies on its use with the others it states, whether its block is a single
 * result or a sequence: no pick or hit-point tier selects it, and it names no reach of its own.
 */
function appliesOnUse(
  entry: CompiledEffectGroup['entries'][number]
): entry is CompiledOutcomeEntry {
  return (
    'outcome' in entry &&
    entry.resolutionKind === 'DIRECT' &&
    entry.groupKind !== 'CHOICE' &&
    entry.pathCode === 'ON_USE' &&
    !entry.hitPointTier &&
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
 * share the target, the duration and the maintenance, and no test decides them. Null for any other
 * action.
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
  const durationKey = (entry: CompiledOutcomeEntry) =>
    entry.duration
      ? JSON.stringify([
          entry.duration.durationKind,
          'amount' in entry.duration ? entry.duration.amount : null
        ])
      : null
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
  if (
    grants.length + recurring.length + immediate.length !== composed.length ||
    grants.length > 1 ||
    recurring.length > 1 ||
    immediate.length > 1 ||
    grants.length + recurring.length === 0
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
 * `holdsOneResultBlock`); only one result may hold a lasting effect, so every lasting result shares a
 * block and an end time. The cast of each is returned in that order; null for any other action,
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
  if (casts.filter(holdsLastingEffect).length > 1)
    unsupported('D&D direct results that last must share one result block, so they end together.')
  // Each condition's immunity fact is numbered within the one cast that applies it.
  if (
    casts.filter(({ compiledEffect }) =>
      compiledEffect.entries.some(
        (entry) => 'outcome' in entry && entry.outcome.effectKind === 'CONDITION'
      )
    ).length > 1
  )
    unsupported('D&D direct results apply their conditions in one result block.')
  return casts
}
/**
 * The graph of a direct result sequence: the compiled graphs of its results side by side in
 * authored order. Results that would share a node or an output port (two heals) are refused, since the commit
 * could not tell their amounts apart.
 */
export function mergeDirectResultGraphs(
  definitions: readonly RuleGraphDefinition[]
): ServerPublishedRuleDefinitionDto {
  const [first] = definitions
  if (!first) unsupported('D&D direct result sequence has no result.')
  const nodes = definitions.flatMap((definition) => definition.nodes)
  if (new Set(nodes.map(({ id }) => id)).size !== nodes.length)
    unsupported('D&D direct results of one kind cannot share a cast.')
  const outputs: Record<string, RuleGraphDefinition['outputs'][string]> = {}
  for (const definition of definitions) {
    for (const [port, binding] of Object.entries(definition.outputs)) {
      // Every result lands on the one target: the first result's binding stands for all of them.
      if (port in outputs && port !== 'targetActorId')
        unsupported('D&D direct results cannot share the output ' + port + '.')
      outputs[port] ??= binding
    }
  }
  const sourceEntryBindings = definitions.flatMap(
    (definition) => definition.sourceEntryBindings ?? []
  )
  return publishedGraph({
    ...first,
    nodes,
    outputs,
    ...(sourceEntryBindings.length > 0 && { sourceEntryBindings })
  })
}

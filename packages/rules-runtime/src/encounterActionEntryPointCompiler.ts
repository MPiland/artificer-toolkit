import type { CharacterActionCandidate } from '@artificer-toolkit/schema/api/characterActionRules'
import {
  CompiledActionEntryPoint,
  compiledActionEntryPointsSchema,
  CompiledActionCompilerSource,
  CompiledActionTargetPolicy
} from '@artificer-toolkit/schema/projections/characterMechanics'

import { checksumCanonicalJson } from '@artificer-toolkit/shared/canonicalJson'
import type { CompiledEffectGroup } from '@artificer-toolkit/shared/compilers'
import { checksumRuleDocument } from '@artificer-toolkit/shared/rules'
import { MAX_ACTION_LASTING_EFFECTS } from '@artificer-toolkit/schema/shared/activeRuleEffectLifecycle'
import { characterResourcePoolIdentitySchema } from '@artificer-toolkit/schema/shared/characterResourceIdentity'

import { normalizeCharacterGrantRestrictions } from './character/characterGrantFoldRestrictionFacts.js'
import type {
  CharacterActionCapabilityDescriptor,
  EffectActionCapabilityDescriptor
} from './characterActionCapabilityDiscovery.js'
import {
  CharacterRuleActionUnsupportedCompilationError,
  type CharacterRuleActionActiveEffectPlan,
  type CharacterRuleActionExecutionPlan,
  type CharacterRuleActionSystemAdapter
} from './characterRuleActionSystemAdapter.js'
import { characterRuleActionSystemAdapterRegistry } from './platformEncounterPolicy.js'
import {
  resolveAreaContentsTargeting,
  resolveChosenCreaturesTargeting
} from './encounterAreaAction.js'
import { castChoiceOptions } from './encounterCastChoice.js'
import { resultTierList, resultTierOf, resultTiersOf, sameResultTier } from './resultTiers.js'
import { placedSpaceManifest, zoneAppearSave } from './encounterZonePlacement.js'
import { shapeAtSpellCastLevel } from './shapeMeasurement.js'

class CharacterActionEntryPointIntegrityError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'CharacterActionEntryPointIntegrityError'
  }
}

export function buildCompiledActionTargetPolicy(
  descriptor: EffectActionCapabilityDescriptor
): CompiledActionTargetPolicy {
  const targeting = descriptor.compiledEffect.invocation.targeting
  // A zone an action places is the area it takes a point for, when the invocation names none; a
  // zone a failed save leaves on its target sits on that creature's token and takes none.
  const zone = placedSpaceManifest(descriptor.compiledEffect)
  const shape =
    descriptor.compiledEffect.invocation.shape ??
    (zone?.attachmentKind === 'PRIMARY_TARGET' ? null : zone?.shape) ??
    null
  return {
    range: descriptor.compiledEffect.invocation.range,
    // A spell's cap, pool or area size scaled by its cast level is the one it is at this cast (Magic
    // Missile's darts, Sleep's hit points, Create or Destroy Water's cube).
    targeting:
      targeting?.selectionKind === 'CHOSEN_CREATURES'
        ? resolveChosenCreaturesTargeting(targeting, descriptor)
        : targeting?.selectionKind === 'AREA_CONTENTS'
          ? resolveAreaContentsTargeting(targeting, descriptor)
          : (targeting ?? null),
    shape:
      shape && descriptor.spellCastLevel !== undefined
        ? shapeAtSpellCastLevel(shape, descriptor.spellCastLevel)
        : shape,
    pathOverrides: descriptor.compiledEffect.entries.flatMap((entry) => {
      const range = 'rangeOverride' in entry ? (entry.rangeOverride ?? null) : null
      const targeting = 'targetingOverride' in entry ? (entry.targetingOverride ?? null) : null
      if (!range && !targeting) return []
      return [
        {
          entryId: entry.entryId,
          pathGroupId: entry.pathGroupId,
          pathCode: entry.pathCode,
          pathOrder: entry.pathOrder,
          entryOrder: entry.entryOrder,
          range,
          targeting
        }
      ]
    })
  }
}

function manual(
  candidate: CharacterActionCandidate,
  targetPolicy: CompiledActionTargetPolicy,
  reasonCode: 'SYSTEM_CAPABILITY_UNAVAILABLE' | 'NOT_NORMALIZED'
): CompiledActionEntryPoint {
  return {
    schemaVersion: 1,
    kind: 'CHARACTER_ACTION',
    actionId: candidate.actionId,
    effectId: candidate.effectId,
    targetPolicy,
    compilation: { kind: 'MANUAL', reasonCode }
  }
}

function compiledResourceBinding(
  candidate: CharacterActionCandidate
): { poolId: string; chargeId: string; cost: number } | null {
  const resourceUse = candidate.resourceUse
  if (!resourceUse) return null
  if (
    resourceUse.poolId === null ||
    resourceUse.poolId !== resourceUse.poolId.trim() ||
    resourceUse.chargeId !== resourceUse.chargeId.trim() ||
    resourceUse.chargeId.length === 0 ||
    !characterResourcePoolIdentitySchema.safeParse(resourceUse.poolId).success ||
    resourceUse.chargeId.length > 240 ||
    !Number.isSafeInteger(resourceUse.cost) ||
    resourceUse.cost <= 0
  ) {
    throw new CharacterRuleActionUnsupportedCompilationError(
      'Character action resource use is not fully normalized.'
    )
  }
  return {
    poolId: resourceUse.poolId,
    chargeId: resourceUse.chargeId,
    cost: resourceUse.cost
  }
}

/**
 * Persist the compiler input rather than a prepared execution plan.  Runtime
 * still binds actors, targets, casts, scaling, and evidence under the owning
 * aggregate lock before specializing a phase.
 */
/**
 * Builds the sealed compiler input shared by Character projections and
 * immutable Encounter Feature actions.  It contains authored source facts
 * only; aggregate services bind actors, targets, and roll evidence later.
 */
export function buildCompiledActionCompilerSource(
  descriptor: EffectActionCapabilityDescriptor
): CompiledActionCompilerSource {
  const base = {
    schemaVersion: 1 as const,
    sourceId: descriptor.sourceId,
    entryPointDefinitionId: descriptor.entryPointDefinitionId,
    effectId: descriptor.effectId,
    conditionDefinitionIds: [...(descriptor.conditionDefinitionIds ?? [])].sort(),
    savingThrowAbilityDefinitionId: descriptor.savingThrowAbilityDefinitionId ?? null,
    compiledEffect: descriptor.compiledEffect,
    compiledEffectChecksum: checksumRuleDocument(descriptor.compiledEffect),
    capabilityContractVersion: 1,
    ...(descriptor.zoneAppearSave ? { zoneAppearSave: true as const } : {})
  }
  return {
    ...base,
    compilerSourceChecksum: checksumRuleDocument(base)
  } as CompiledActionCompilerSource
}

/**
 * The execution plan an authored Effect action runs (a Creature's feature action or an authored
 * basic action); Legendary discovery pins the same plan. An action that authors a cast pick (D148)
 * compiles per option, and a no-prompt flow runs its first option's plan. Throws
 * `CharacterRuleActionUnsupportedCompilationError` when the System cannot execute its shape.
 */
export function compileEncounterFeatureActionPlan(
  adapter: CharacterRuleActionSystemAdapter,
  capability: EffectActionCapabilityDescriptor
): CharacterRuleActionExecutionPlan {
  if (castChoiceOptions(capability.compiledEffect))
    return compileCastChoicePlans(adapter, capability).executionPlan
  return (
    adapter.compileExecutionPlan?.({
      action: capability,
      compilerSource: buildCompiledActionCompilerSource(capability)
    }) ?? { kind: 'SINGLE_GRAPH', published: adapter.compile({ action: capability }) }
  )
}

/**
 * What an activated action places on the Scene instead of testing creatures: the zone it leaves
 * (a placed area, or one centered on its user) or the summoned token it creates. A Character action
 * is offered this before any execution plan, so an action that places something never reaches the
 * test paths. Null for an action that places neither.
 */
export function compileActionPlacement(
  adapter: CharacterRuleActionSystemAdapter,
  descriptor: EffectActionCapabilityDescriptor
):
  | {
      kind: 'ZONE'
      zonePlacement: NonNullable<ReturnType<NonNullable<typeof adapter.compileZonePlacement>>>
    }
  | {
      kind: 'SUMMON'
      summonPlacement: NonNullable<ReturnType<NonNullable<typeof adapter.compileSummonPlacement>>>
    }
  | null {
  const zonePlacement = adapter.compileZonePlacement?.({ action: descriptor }) ?? null
  if (zonePlacement) return { kind: 'ZONE', zonePlacement }
  const summonPlacement = adapter.compileSummonPlacement?.({ action: descriptor }) ?? null
  return summonPlacement ? { kind: 'SUMMON', summonPlacement } : null
}

function assertDescriptorAlignment(input: {
  candidates: readonly CharacterActionCandidate[]
  descriptors: readonly CharacterActionCapabilityDescriptor[]
}): void {
  if (input.candidates.length !== input.descriptors.length) {
    throw new CharacterActionEntryPointIntegrityError(
      'Character action descriptors do not align with action candidates.'
    )
  }
  const actionIds = new Set<string>()
  for (const [index, candidate] of input.candidates.entries()) {
    if (actionIds.has(candidate.actionId)) {
      throw new CharacterActionEntryPointIntegrityError(
        'Character action candidates must have unique action identities.'
      )
    }
    actionIds.add(candidate.actionId)
    const descriptor = input.descriptors[index]
    if (
      !descriptor ||
      descriptor.actionId !== candidate.actionId ||
      descriptor.effectId !== candidate.effectId
    ) {
      throw new CharacterActionEntryPointIntegrityError(
        `Character action descriptor ${index} does not match its candidate.`
      )
    }
  }
}

/** The plan fields that read an input the cast supplies once, or a state an actor holds once. */
const PER_CAST_CONTRIBUTIONS = [
  'chosenItem',
  'concealmentContribution',
  'actorLinkContribution',
  'creatureFormContribution',
  'actorRelationshipContribution',
  'playAbsenceContribution',
  'objectManifestationContribution'
] as const satisfies readonly (keyof CharacterRuleActionActiveEffectPlan)[]

const carriesRiders = (plan: CharacterRuleActionActiveEffectPlan) =>
  plan.marginRiders.length > 0 || Boolean(plan.sourceImmunity || plan.repeatCarrier)

/**
 * The plans that run an action: its execution plan and its active-effect plans. An action holds any
 * number of plans (RULES-6.1): each makes its own effect, which ends on its own terms. The limits
 * are counted per outcome, over the plans one outcome can select together: plans of different
 * tiers, different roll-table rows or result paths that share none never meet.
 */
function compileActionPlans(
  adapter: CharacterRuleActionSystemAdapter,
  descriptor: EffectActionCapabilityDescriptor
) {
  const source = buildCompiledActionCompilerSource(descriptor)
  const executionPlan = adapter.compileExecutionPlan?.({
    action: descriptor,
    compilerSource: source
  }) ?? {
    kind: 'SINGLE_GRAPH' as const,
    published: adapter.compile({ action: descriptor })
  }
  const published =
    executionPlan.kind === 'SINGLE_GRAPH' ? executionPlan.published : executionPlan.test.published
  const activeEffectPlans = adapter.activeEffectPlans?.({ action: descriptor, published }) ?? []
  const resultTiers = resultTiersOf(descriptor.compiledEffect.entries)
  const tiers = resultTierList(resultTiers)
  if (
    activeEffectPlans.some((plan) => {
      const named = resultTierOf(plan)
      return named && !tiers.some((tier) => sameResultTier(tier, named))
    })
  ) {
    throw new CharacterRuleActionUnsupportedCompilationError(
      'An active-effect plan names a tier its action does not have.'
    )
  }
  if (resultTiers.hitPointTiers && resultTiers.failedByTiers) {
    throw new CharacterRuleActionUnsupportedCompilationError(
      'An action cannot tier its results on both hit points and the margin of a failed save.'
    )
  }
  // An outcome is one tier, one table row and one result path. Each axis the plans do not use has
  // the single outcome `undefined`, which every plan belongs to.
  const outcomesOf = <T>(named: (plan: CharacterRuleActionActiveEffectPlan) => readonly T[]) => {
    const found = [...new Set(activeEffectPlans.flatMap(named))]
    return found.length > 0 ? found : [undefined]
  }
  const rows = outcomesOf((plan) => (plan.rollTableRow ? [plan.rollTableRow.min] : []))
  const paths = outcomesOf((plan) => plan.resultGate?.paths ?? [])
  for (const tier of tiers.length > 0 ? tiers : [null]) {
    for (const row of rows) {
      for (const path of paths) {
        const outcome = activeEffectPlans.filter((plan) => {
          const named = resultTierOf(plan)
          return (
            (named === null || sameResultTier(named, tier)) &&
            (!plan.rollTableRow || plan.rollTableRow.min === row) &&
            (!plan.resultGate || plan.resultGate.paths.some((gated) => gated === path))
          )
        })
        if (outcome.filter(carriesRiders).length > 1) {
          throw new CharacterRuleActionUnsupportedCompilationError(
            'Only one lasting effect of an outcome can carry riders or a source immunity.'
          )
        }
        if (PER_CAST_CONTRIBUTIONS.some((key) => outcome.filter((plan) => plan[key]).length > 1)) {
          throw new CharacterRuleActionUnsupportedCompilationError(
            'One outcome holds at most one chosen item, concealment, link, form, relationship, removal from play or object.'
          )
        }
        // Each plan makes one effect, and each of its riders one more.
        const lastingEffects = outcome.reduce(
          (count, plan) => count + 1 + (plan.marginRiders.length || Number(carriesRiders(plan))),
          0
        )
        if (lastingEffects > MAX_ACTION_LASTING_EFFECTS) {
          throw new CharacterRuleActionUnsupportedCompilationError(
            `One outcome leaves at most ${MAX_ACTION_LASTING_EFFECTS} lasting effects.`
          )
        }
      }
    }
  }
  // A grant freezes its own graph and reads only the TEST's hit path, a condition's repeated
  // save is its own graph that reads only the cast's save DC, and a creature form, GM ruling,
  // removal from play or attached object is gated on the TEST's result path, so only those join the
  // two-phase execution.
  if (
    executionPlan.kind === 'TEST_OUTCOME' &&
    activeEffectPlans.some(
      (plan) =>
        !plan.modifierGrantContribution &&
        !plan.conditionContributions?.length &&
        !plan.creatureFormContribution &&
        !plan.rulingContribution &&
        !plan.playAbsenceContribution &&
        !plan.objectManifestationContribution
    )
  ) {
    throw new CharacterRuleActionUnsupportedCompilationError(
      'TEST/OUTCOME actions combine only with grant, repeated-save, creature-form, GM ruling, removal-from-play or object active-effect plans.'
    )
  }
  return { activeEffectPlans, resultTiers, executionPlan }
}

/**
 * The test every option of a pick shares: a TEST/OUTCOME plan's own, else the one the System derives
 * for an attack or save that a single graph runs whole (a hit that only holds its target); null for
 * an action with no test.
 */
function sharedTestKey(
  adapter: CharacterRuleActionSystemAdapter,
  descriptor: EffectActionCapabilityDescriptor,
  executionPlan: ReturnType<typeof compileActionPlans>['executionPlan']
) {
  if (executionPlan.kind === 'TEST_OUTCOME') return executionPlan.test
  try {
    return (
      adapter.compileTestTemplate?.({
        compilerSource: buildCompiledActionCompilerSource(descriptor)
      }) ?? null
    )
  } catch (error) {
    if (error instanceof CharacterRuleActionUnsupportedCompilationError) return null
    throw error
  }
}

/**
 * The plans of an action and, when it authors a cast pick (D148), one pair per option. The
 * action's own plans are its first option's. Throws `CharacterRuleActionUnsupportedCompilationError`
 * when the options cannot be picked between at use. Every entry point that compiles an action
 * (Character, Creature feature) calls this, so the pick's invariants have one home.
 */
export function compileCastChoicePlans(
  adapter: CharacterRuleActionSystemAdapter,
  descriptor: EffectActionCapabilityDescriptor
) {
  // Only a contest's initiator check takes an option's influence; elsewhere it would be dropped.
  const { invocation } = descriptor.compiledEffect
  if (
    descriptor.compiledEffect.entries.some(
      (entry) => 'initiatorCheckInfluence' in entry && entry.initiatorCheckInfluence !== undefined
    ) &&
    (invocation.triggerCode !== 'CHECK' || invocation.check.dc.kind !== 'CONTEST')
  )
    throw new CharacterRuleActionUnsupportedCompilationError(
      "Only a contested check's options influence the initiator's check."
    )
  const compiled = castChoiceOptions(descriptor.compiledEffect)?.map((option) => {
    const optionDescriptor = { ...descriptor, compiledEffect: option.compiledEffect }
    const { resultTiers, ...plans } = compileActionPlans(adapter, optionDescriptor)
    if (
      resultTierList(resultTiers).length > 0 ||
      plans.activeEffectPlans.some((plan) => plan.rollTableRow)
    )
      throw new CharacterRuleActionUnsupportedCompilationError(
        'A cast pick cannot also tier its results or roll on a table.'
      )
    return {
      option: {
        optionId: option.optionId,
        label: option.label,
        ...(option.requiresOptionalRule && { requiresOptionalRule: option.requiresOptionalRule }),
        ...plans
      },
      sharedTest: sharedTestKey(adapter, optionDescriptor, plans.executionPlan)
    }
  })
  // The pick is made once at cast, after the test and Concentration are settled (D148), and lands
  // on every creature the cast reaches: those it names, its user, or those its area catches.
  const options = compiled?.map(({ option }) => option)
  if (
    compiled &&
    new Set(
      compiled.map(({ option, sharedTest }) =>
        checksumCanonicalJson([
          sharedTest,
          option.activeEffectPlans.flatMap((plan) => plan.maintenance ?? [])
        ])
      )
    ).size !== 1
  )
    throw new CharacterRuleActionUnsupportedCompilationError(
      'The options a cast picks between share their test and their Concentration.'
    )
  const plans = options?.[0] ?? compileActionPlans(adapter, descriptor)
  return {
    activeEffectPlans: plans.activeEffectPlans,
    resultTiers: 'resultTiers' in plans ? plans.resultTiers : {},
    executionPlan: plans.executionPlan,
    choice: options ? { options } : null
  }
}

/**
 * The holder conditions an activated action's `ON_USE` paths name (Frenzy only while raging and
 * not yet frenzied), one list per restricted entry, as a basic action's restrictions read them.
 */
function activatedActionAdmission(compiledEffect: CompiledEffectGroup) {
  const restrictions = compiledEffect.entries.flatMap((entry) =>
    'restrictions' in entry && entry.restrictions && entry.pathCode === 'ON_USE'
      ? [normalizeCharacterGrantRestrictions(entry.restrictions)]
      : []
  )
  return restrictions.length > 0 ? { holderRestrictions: restrictions } : {}
}

export function compileCharacterActionEntryPoints(
  input: {
    gameSystemId: string
    candidates: readonly CharacterActionCandidate[]
    descriptors: readonly CharacterActionCapabilityDescriptor[]
  },
  adapter = characterRuleActionSystemAdapterRegistry.find(input.gameSystemId)
): CompiledActionEntryPoint[] {
  if (!adapter) {
    return input.candidates.map((candidate) => ({
      schemaVersion: 1,
      kind: 'CHARACTER_ACTION',
      actionId: candidate.actionId,
      effectId: candidate.effectId,
      compilation: {
        kind: 'MANUAL',
        reasonCode: 'SYSTEM_CAPABILITY_UNAVAILABLE'
      }
    }))
  }
  assertDescriptorAlignment(input)
  return compiledActionEntryPointsSchema.parse(
    input.candidates.map((candidate, index) => {
      const descriptor = input.descriptors[index]!
      const exactTargetPolicy = buildCompiledActionTargetPolicy(descriptor)
      const admission = activatedActionAdmission(descriptor.compiledEffect)
      try {
        const placement = compileActionPlacement(adapter, descriptor)
        if (placement?.kind === 'ZONE') {
          const { zonePlacement } = placement
          // The save each creature in the area makes when the zone appears is the cast's area
          // occurrence (D154 amendment). Without one, the cast runs nothing: the zone's entry graph
          // runs when a creature enters it, and a cast-time pick (D140) names its first option's.
          const appearSave = zoneAppearSave(descriptor.compiledEffect)
          // It is tested over the zone's area when the invocation names none, as the cast aims it,
          // and applies a held condition bare: the zone placement holds it (D146).
          const appear =
            appearSave &&
            compileActionPlans(adapter, {
              ...descriptor,
              zoneAppearSave: true,
              compiledEffect: {
                ...appearSave,
                entries: appearSave.entries.map((entry) => {
                  if (!('lifecycle' in entry) || !entry.lifecycle?.heldBySource) return entry
                  const { lifecycle: _held, ...unheld } = entry
                  return unheld
                }),
                invocation: {
                  ...appearSave.invocation,
                  ...(!appearSave.invocation.shape &&
                    exactTargetPolicy.shape && { shape: exactTargetPolicy.shape })
                }
              }
            })
          if (appear && appear.executionPlan.kind !== 'TEST_OUTCOME')
            throw new CharacterRuleActionUnsupportedCompilationError(
              'A zone’s appear save is a saving throw with its outcomes.'
            )
          // A condition the zone holds is owned by its hold alone (D146), never by a cast effect
          // the Concentration also maintains, so escaping the hold ends it.
          const held = 'options' in zonePlacement ? null : (zonePlacement.heldCondition ?? null)
          const castPlans = appear?.activeEffectPlans ?? []
          if (
            held &&
            castPlans.some(
              (castPlan) =>
                castPlan.modifierGrantContribution ||
                castPlan.conditionContributions?.some(
                  ({ conditionId }) => conditionId !== held.conditionId
                )
            )
          )
            throw new CharacterRuleActionUnsupportedCompilationError(
              'A zone’s appear save holds its condition and nothing else.'
            )
          return {
            schemaVersion: 5,
            kind: 'CHARACTER_ACTION',
            actionId: candidate.actionId,
            effectId: candidate.effectId,
            targetPolicy: exactTargetPolicy,
            ...admission,
            compilation: {
              kind: 'COMPILED',
              resourceBinding: compiledResourceBinding(candidate),
              activeEffectPlans: held ? [] : castPlans,
              ...appear?.resultTiers,
              zonePlacement,
              choice: null,
              executionPlan: appear?.executionPlan ?? {
                kind: 'SINGLE_GRAPH',
                published: ('options' in zonePlacement
                  ? zonePlacement.options[0]!.zone
                  : zonePlacement
                ).entry.frozenGraph
              }
            }
          }
        }
        if (placement?.kind === 'SUMMON') {
          const { summonPlacement } = placement
          return {
            schemaVersion: 5,
            kind: 'CHARACTER_ACTION',
            actionId: candidate.actionId,
            effectId: candidate.effectId,
            targetPolicy: exactTargetPolicy,
            ...admission,
            compilation: {
              kind: 'COMPILED',
              resourceBinding: compiledResourceBinding(candidate),
              activeEffectPlans: [],
              zonePlacement: null,
              summonPlacement,
              choice: null,
              executionPlan: { kind: 'SINGLE_GRAPH', published: summonPlacement.entry.frozenGraph }
            }
          }
        }
        const { activeEffectPlans, resultTiers, executionPlan, choice } = compileCastChoicePlans(
          adapter,
          descriptor
        )
        return {
          schemaVersion: 5,
          kind: 'CHARACTER_ACTION',
          actionId: candidate.actionId,
          effectId: candidate.effectId,
          targetPolicy: exactTargetPolicy,
          ...admission,
          compilation: {
            kind: 'COMPILED',
            resourceBinding: compiledResourceBinding(candidate),
            activeEffectPlans,
            ...resultTiers,
            zonePlacement: null,
            choice,
            executionPlan
          }
        }
      } catch (error) {
        if (error instanceof CharacterRuleActionUnsupportedCompilationError)
          return manual(candidate, exactTargetPolicy, 'NOT_NORMALIZED')
        throw error
      }
    })
  )
}

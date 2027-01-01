import { zoneMovementCostMultiplierSchema } from '@artificer-toolkit/schema/shared/spatial'
import type {
  CompiledEffectGroup,
  CompiledManifestComponent
} from '@artificer-toolkit/shared/compilers'
import { checksumCanonicalJson } from '@artificer-toolkit/shared/canonicalJson'
import type {
  CharacterRuleActionActiveEffectPlan,
  CharacterRuleActionZoneChoicePlan,
  CharacterRuleActionZonePlacementPlan
} from '../../characterRuleActionSystemAdapter.js'
import { encounterZoneChoiceTarget } from '../../encounterAreaAction.js'
import { castChoiceOptions } from '../../encounterCastChoice.js'
import {
  passiveMeleeRetaliationZone,
  placedSpaceZone,
  type PlacedSpaceZone
} from '../../encounterZonePlacement.js'
import { resultTierOf } from '../../resultTiers.js'
import { selectScalingRow } from '../../scalingRowSelection.js'
import { scaledShapeMeasurements } from '../../shapeMeasurement.js'
import { dnd5eAttackKind } from './attackKind.js'
import {
  DND5E_ACTIVE_EFFECT_SAVE_SUCCESS_IMMUNITY_FACT_KEY,
  DND5E_EFFECT_ACTION_CAPABILITY_CONTRACT_VERSION,
  UUID,
  damageMultiplier,
  damageTypeIdentity,
  unsupported,
  uuid,
  type EntryDiceDamageOutcome,
  type Outcome
} from './effectActionContracts.js'
import type { Dnd5eCompiledEffectActionSource } from './effectActionContracts.js'
import { diceGraphDefinition } from './effectActionDiceGraph.js'
import { fixedOutcomeGraphDefinition } from './effectActionFixedOutcomeGraph.js'
import { durationPublishedGraph, maintenancePlan } from './effectActionLifetime.js'
import { modifierGrantEntryPlan } from './effectActionModifierGrants.js'
import { repeatSaveFailureDamageRows } from './effectActionNestedSave.js'
import { publishedGraph } from './effectActionPublishedGraph.js'
import { repeatSaveEffectPlan } from './effectActionRepeatSavePlan.js'
import { repeatFollowUpSavePublishedGraph } from './effectActionRepeatSaveGraph.js'
import { boundedTestOutcome, specializedTestOutcome } from './effectActionTestOutcomes.js'
import { compileTestDefinition, withMovementInterruption } from './effectActionTestPhase.js'
import {
  conditionDurationTurns,
  dnd5eRepeatSave,
  overBoundDurationCampaignMinutes
} from './effectActionFollowUp.js'
import { dnd5eEventVocabularyCapabilityAdapter } from './eventVocabulary.js'
import { boundedDiceTerm } from './effectActionScalingFacts.js'

/**
 * The zone an action places (D140, D153–D156): a passive melee trait's retaliating zone, the zones a
 * cast picks one of, or a placed-space or source manifest's zone; null for any other action.
 */
export function compileDnd5eZonePlacement(
  action: Dnd5eCompiledEffectActionSource,
  label: string | undefined
): CharacterRuleActionZonePlacementPlan | CharacterRuleActionZoneChoicePlan | null {
  const zone = passiveMeleeRetaliationZone(action.compiledEffect, label, dnd5eAttackKind)
  return zone
    ? zoneComponentPlan(action, zone, zone.components[0]!)
    : (zoneChoicePlan(action) ?? zonePlacementPlan(action))
}

/**
 * The one authored row a placed zone deals on a save result: its only row, or, for damage that
 * scales by the level its action is cast at, the row that level reaches (compiled one row per level).
 */
function zoneDamageRow(
  rows: readonly CompiledEffectGroup['entries'][number][],
  spellCastLevel: number | undefined
): CompiledEffectGroup['entries'][number] {
  const [first] = rows
  if (!first || !('outcome' in first))
    unsupported('D&D test actions require direct authored outcomes.')
  const { outcome } = first
  if (
    outcome.effectKind !== 'DAMAGE' ||
    outcome.valueKind !== 'DICE' ||
    outcome.scalingKind === 'NONE'
  ) {
    if (rows.length !== 1) unsupported('A placed zone deals one damage outcome per save result.')
    return first
  }
  if (spellCastLevel === undefined)
    unsupported('A placed zone damage that scales needs the level its action is cast at.')
  const candidates = rows.flatMap((entry) =>
    'outcome' in entry &&
    entry.outcome.effectKind === 'DAMAGE' &&
    entry.outcome.valueKind === 'DICE' &&
    entry.outcome.scalingKind === 'PER_LEVEL' &&
    entry.outcome.scalingSource === 'SPELL_CAST_LEVEL'
      ? [{ level: entry.outcome.level, order: entry.outcome.order, entry }]
      : []
  )
  if (candidates.length !== rows.length)
    unsupported('A placed zone damage scales only by the level its action is cast at.')
  const selected = selectScalingRow(candidates, spellCastLevel)
  if (!selected) unsupported('A placed zone damage scaling does not select an authored value.')
  return selected.entry
}

/**
 * A placed zone's damage on one result: fixed, or one unmodified dice roll that the entry graph
 * rolls itself (D133). The failed save, or an outcome with no save, deals the roll in full; the made
 * save may deal half of it. Bonuses and other multipliers belong to the zone turn trigger.
 */
function zoneDamageOutcome(
  entry: CompiledEffectGroup['entries'][number],
  pathCode: 'ON_USE' | 'ON_SAVE_FAIL' | 'ON_SAVE_SUCCESS'
): Outcome | EntryDiceDamageOutcome {
  if (!('outcome' in entry)) unsupported('D&D test actions require direct authored outcomes.')
  const { outcome } = entry
  if (outcome.effectKind !== 'DAMAGE' || outcome.valueKind !== 'DICE')
    return boundedTestOutcome(entry)
  const authored = specializedTestOutcome(entry, null)
  if (authored.kind === 'DAMAGE') return authored
  const multiplier = damageMultiplier(outcome)
  if (
    outcome.bonuses?.length ||
    multiplier !== (pathCode === 'ON_SAVE_SUCCESS' ? 0.5 : 1) ||
    boundedDiceTerm(outcome.dice).modifier !== 0
  )
    unsupported(
      'A placed zone dice damage is one unmodified roll: in full with no save or a failed one, halved on a made one.'
    )
  uuid(outcome.damageTypeId, 'D&D damage type identity')
  return {
    kind: 'ENTRY_DICE_DAMAGE',
    diceConfig: outcome.dice,
    damageTypeId: outcome.damageTypeId,
    entryId: entry.entryId,
    multiplier
  }
}

/**
 * The zones an action lets its caster pick one of at cast (D140), one plan per option, or null when
 * it offers no zone pick. The options must agree on what is settled before the pick: where the zone
 * is anchored, whether the caster spares creatures, and the Concentration the cast opens; each may
 * have its own area, aimed after the pick (D154).
 */
function zoneChoicePlan(
  action: Dnd5eCompiledEffectActionSource
): CharacterRuleActionZoneChoicePlan | null {
  const choices = castChoiceOptions(action.compiledEffect)
  if (!choices) return null
  const options = choices.flatMap(({ optionId, label, compiledEffect }) => {
    const zone = zonePlacementPlan({ ...action, compiledEffect })
    return zone ? [{ optionId, label, zone }] : []
  })
  if (options.length !== choices.length) return null
  // Zones that use the caster's save DC share its save too, since the cast resolves one.
  const settled = ({ zone }: (typeof options)[number]) =>
    checksumCanonicalJson([
      zone.attachment,
      zone.choosesUnaffected ?? false,
      zone.maintenance,
      zone.entry.castSaveDcFactKey ? zone.entry.adapterFacts : null
    ])
  if (new Set(options.map(settled)).size !== 1)
    unsupported(
      'The zones a cast picks between share their anchor, the creatures they spare, their Concentration and any save at the caster’s DC.'
    )
  return { options }
}

/**
 * The zone a PLACED_SPACE or SOURCE manifest action places: its first component over the zone's
 * shape, each later one over a band beside its wall on the side the caster picks (D154), all
 * maintained by the Concentration the cast opens, and the grant its placer holds (D153).
 */
function zonePlacementPlan(
  action: Dnd5eCompiledEffectActionSource
): CharacterRuleActionZonePlacementPlan | null {
  const zone = placedSpaceZone(action.compiledEffect)
  if (!zone) return null
  const [first, ...later] = zone.components
  const { appearSave, layered } = zone
  if (!layered && later.length > 1) unsupported('A zone reaches at most one band beside its wall.')
  // Every layer of a layered zone (D223) covers its shape and acts on whoever meets it there.
  if (
    layered &&
    (zone.attachment !== 'PLACED_SPACE' ||
      zone.components.some(({ behavior, component }) => !behavior || component.perDistanceMoved))
  )
    unsupported('Each layer of a layered zone left where its cast places it acts where it reaches.')
  // A passive zone's radius scaled by class level is resolved when it is placed on its source's
  // token (D155); a cast's area is aimed before any source resolves it, and no other size scales.
  const passive = action.compiledEffect.invocation.kind === 'PASSIVE'
  if (
    scaledShapeMeasurements(zone.shape).some(
      ({ measurement, scalingSource }) =>
        !passive || measurement !== 'radius' || scalingSource !== 'CLASS_LEVEL'
    )
  )
    unsupported('A zone size scales only as a passive zone’s radius by class level.')
  const placementTarget = encounterZoneChoiceTarget(
    {
      ...zone,
      regionComponents: layered ? [] : later.map(({ component }) => ({ region: component.region! }))
    },
    action.compiledEffect.invocation.range.rangeKind
  )
  const placementKind = placementTarget?.kind
  // A directed area is aimed, not placed; a zone is left where its action is centered or its wall
  // is drawn (D154), and a source zone is centered on the caster. Only a wall has a side to reach.
  // A zone a failed save leaves around its target is a circle around the one creature the action
  // names, anchored to that creature's token.
  if (zone.attachment === 'PRIMARY_TARGET') {
    const { targeting } = action.compiledEffect.invocation
    if (
      targeting?.selectionKind !== 'CHOSEN_CREATURES' ||
      targeting.maxTargets !== 1 ||
      targeting.maxTargetsScaling ||
      placementTarget?.kind !== 'POINT' ||
      placementTarget.area.kind !== 'RADIUS'
    )
      unsupported('A zone left around its target is a circle around the one creature it encloses.')
  } else if (zone.attachment === 'SOURCE' ? placementKind !== 'CASTER_CENTERED' : !placementKind)
    unsupported(
      later.length && !layered
        ? 'A zone with a band beside it is a straight wall or a ring.'
        : zone.attachment === 'SOURCE'
          ? 'A source zone is centered on the caster.'
          : 'A placed zone takes a point, a wall or a ring within range, or the caster as its center.'
    )
  // A moved zone acts on creatures through its component, or only marks its area; terrain or a
  // condition its appear save holds stays where its cast left it.
  if (zone.move && (first ? !first.behavior : appearSave?.entries.length))
    unsupported(
      'Only a zone whose component acts on creatures, or that only marks its area, is moved by its source.'
    )
  // A zone that authors no component and no appear save outcome only marks its area for the table
  // (Darkness, Silence, or the sphere a failed save leaves around its target): placed with no
  // triggers, held for its duration like terrain placed with no save.
  if (!first && !appearSave?.entries.length)
    return withZoneSettings(inertZonePlacementPlan(action, zone), zone)
  // A zone no creature interacts with is placed with no triggers; its appear save, if any, is its
  // provenance and names the condition it holds (Entangle's restraint), and its one component, if
  // any, only prices movement there (Entangle's difficult terrain, or Plant Growth's with no save)
  // or stops creatures crossing its boundary (Wall of Force, or the sphere a failed save leaves
  // around its target, D227). A zone with components holds only theirs.
  const terrain =
    first &&
    !first.behavior &&
    !first.component.occupantSaveBonus &&
    !first.component.occupantConditionImmunity
      ? first.component
      : null
  if (terrain && later.length)
    unsupported('A zone whose component only prices movement has no band beside its wall.')
  if (
    first &&
    !terrain &&
    appearSave?.entries.some((entry) => 'lifecycle' in entry && entry.lifecycle?.heldBySource)
  )
    unsupported(
      'Only a zone no creature interacts with holds the condition its appear save applies.'
    )
  if (first && !first.behavior && !terrain)
    return withZoneSettings(occupantBonusZonePlacementPlan(action, zone, first.component), zone)
  const primary =
    first && (!terrain || !appearSave?.entries.length)
      ? zoneComponentPlan(action, zone, first, terrain ? { triggerModes: [] } : undefined)
      : zoneComponentPlan(
          action,
          zone,
          {
            component: { id: appearSave!.id, order: 1, label: zone.label, ...terrain },
            behavior: appearSave!
          },
          { triggerModes: [] }
        )
  if (primary.move && !primary.maintenance)
    unsupported('Only a zone its source maintains is moved by its source.')
  // Each band or later layer is a record of its own, sparing whom the zone spares.
  const laterRecord = (planned: PlacedSpaceZone['components'][number]) => {
    const { label } = planned.component
    if (!planned.behavior) unsupported('A zone’s band beside its wall acts where it reaches.')
    if (planned.component.choosesUnaffected)
      unsupported('A zone’s region component spares the creatures the zone spares.')
    if (planned.component.perDistanceMoved)
      unsupported('Only a zone’s own component acts per distance moved.')
    const { attachment, shape, ringThickness, maintenance, choosesUnaffected, ...component } =
      zoneComponentPlan(action, zone, planned)
    if (checksumCanonicalJson(maintenance) !== checksumCanonicalJson(primary.maintenance))
      unsupported('Every component of a zone depends on the Concentration its cast opens.')
    return { ...component, label }
  }
  const regionComponents = layered
    ? []
    : later.map((planned) => ({ region: planned.component.region!, ...laterRecord(planned) }))
  const layerComponents = layered ? later.map(laterRecord) : []
  // The halo around the zone, a record of its own that the rule's behavior acts through (D223).
  const proximityComponent = zone.proximity && {
    reach: zone.proximity.reach,
    ...laterRecord(zone.proximity.planned)
  }
  const sourceGrant = zone.sourceGrantEntry && sourceGrantPlan(action, zone.sourceGrantEntry)
  return withZoneSettings(
    {
      ...primary,
      ...(regionComponents.length ? { regionComponents } : {}),
      ...(layerComponents.length ? { layerComponents } : {}),
      ...(proximityComponent ? { proximityComponent } : {}),
      ...(zone.destructionInOrder ? { destructionInOrder: true as const } : {}),
      ...(sourceGrant ? { sourceGrant } : {})
    },
    zone
  )
}

/**
 * What every placed zone's plan carries from its manifest whatever its components: what an occupied
 * space does to its placement, the light it sheds and its lifetime. Only the zone's own record
 * carries these; its bands and layers are records of their own. A zone no Concentration holds lasts
 * its authored duration from its placement: its source's turns, or Campaign minutes past the turn
 * bound (D222). A maintained zone ends with its Concentration, and an untimed or scaled duration
 * leaves it until the Encounter ends. A zone that needs lighting counts its turns from its ignition (QUALITY-15.T3w).
 */
function withZoneSettings(
  planned: CharacterRuleActionZonePlacementPlan,
  { entry, occupiedPlacement, light }: PlacedSpaceZone
): CharacterRuleActionZonePlacementPlan {
  const plan = {
    ...planned,
    ...(occupiedPlacement ? { occupiedPlacement } : {}),
    ...(light ? { light } : {})
  }
  const duration = !plan.maintenance && 'duration' in entry ? entry.duration : undefined
  if (!duration) return plan
  const initialRemaining = conditionDurationTurns(duration)
  const minutes = overBoundDurationCampaignMinutes(duration)
  const expiration =
    initialRemaining !== null
      ? { kind: 'TICKS' as const, initialRemaining }
      : minutes !== null
        ? { kind: 'CAMPAIGN_MINUTES' as const, minutes }
        : null
  if (!expiration) return plan
  if (plan.requiresIgnition && expiration.kind !== 'TICKS')
    unsupported('A zone that needs lighting lasts a count of its source’s turns.')
  return {
    ...plan,
    duration: { startsAt: plan.requiresIgnition ? 'IGNITION' : 'PLACEMENT', expiration }
  }
}

/**
 * A zone that only lends its occupants a save bonus, a condition immunity or both (D155): an
 * untriggered source zone with one component and no other rule, whose entry is a lasting graph so
 * its spatial definition keeps the shape every zone has. Placement resolves a passive zone's amount
 * and class-level radius against its source.
 */
function occupantBonusZonePlacementPlan(
  action: Dnd5eCompiledEffectActionSource,
  zone: PlacedSpaceZone,
  component: PlacedSpaceZone['components'][number]['component']
): CharacterRuleActionZonePlacementPlan {
  const bonus = component.occupantSaveBonus
  const immunity = component.occupantConditionImmunity
  if (!bonus && !immunity) unsupported('A placed zone component needs exactly one behavior.')
  if (zone.attachment !== 'SOURCE')
    unsupported('An occupant benefit is lent by a zone centered on its source.')
  if (bonus && bonus.amountKind !== 'FIXED' && action.compiledEffect.invocation.kind !== 'PASSIVE')
    unsupported('A save bonus of its source’s modifier is lent by a passive zone.')
  if (
    zone.components.length !== 1 ||
    component.interactionKinds?.length ||
    component.bypassAtHalfSpeed ||
    component.choosesUnaffected ||
    zone.designatedCreatureImmunity ||
    component.maxApplicationsPerTurn !== undefined ||
    component.requiresFullyWithin ||
    component.requiresIgnition ||
    component.requiredSight?.length ||
    component.movementCostMultiplier !== undefined ||
    component.perDistanceMoved ||
    component.blockingRules?.length ||
    component.automaticSaveSuccessImmunityDamageTypeId !== undefined ||
    zone.ringThickness ||
    zone.sourceGrantEntry
  )
    unsupported('A zone lending its occupants a benefit has no trigger or other rule.')
  return {
    attachment: 'SOURCE',
    label: zone.label,
    shape: zone.shape,
    triggerModes: [],
    ...(bonus
      ? {
          occupantSaveBonus: {
            domain: bonus.domain,
            dispositionFilter: bonus.dispositionFilter,
            amount:
              bonus.amountKind === 'FIXED'
                ? { kind: 'FIXED', value: bonus.amount }
                : {
                    kind: 'SOURCE_ABILITY_MODIFIER',
                    ability: bonus.ability,
                    minimum: bonus.minimum ?? null
                  }
          }
        }
      : {}),
    ...(immunity
      ? {
          occupantConditionImmunity: {
            dispositionFilter: immunity.dispositionFilter,
            conditionTypeIds: [...immunity.conditionTypeIds]
          }
        }
      : {}),
    ...lastingZoneEntry(action, zone)
  }
}

function inertZonePlacementPlan(
  action: Dnd5eCompiledEffectActionSource,
  zone: PlacedSpaceZone
): CharacterRuleActionZonePlacementPlan {
  if (zone.sourceGrantEntry || zone.designatedCreatureImmunity)
    unsupported('A zone that marks its area holds no grant and spares no one.')
  const lasting = lastingZoneEntry(action, zone)
  if (zone.move && !lasting.maintenance)
    unsupported('Only a zone its source maintains is moved by its source.')
  return {
    attachment: zone.attachment,
    label: zone.label,
    shape: zone.shape,
    ...(zone.ringThickness ? { ringThickness: zone.ringThickness } : {}),
    ...(zone.move ? { move: zone.move } : {}),
    triggerModes: [],
    ...lasting
  }
}

/**
 * The entry of a zone that runs no rule of its own (an occupant save bonus, or terrain placed with
 * no appear save): a lasting graph from the zone's manifest entry, so its spatial definition keeps
 * the shape every zone has, maintained only by the Concentration its cast opens.
 */
function lastingZoneEntry(
  action: Dnd5eCompiledEffectActionSource,
  zone: PlacedSpaceZone
): Pick<CharacterRuleActionZonePlacementPlan, 'entry' | 'grant' | 'maintenance'> {
  const { entry } = zone
  if (!UUID.test(entry.entryId)) unsupported('A placed zone outcome needs a compiled identity.')
  const plan: Omit<CharacterRuleActionActiveEffectPlan, 'frozenGraph'> = {
    authoredEffectId: action.effectId,
    compiledEntryId: entry.entryId,
    frozenGraphNodeId: 'proposal-on_use',
    capabilityContractVersion: DND5E_EFFECT_ACTION_CAPABILITY_CONTRACT_VERSION,
    recurrenceStage: 'NONE',
    initialRemaining: null,
    adapterFacts: {},
    castSaveDcFactKey: null,
    perceptionContributions: [],
    maintenance: null,
    marginRiders: []
  }
  return {
    entry: {
      ...plan,
      frozenGraph: durationPublishedGraph({ effectId: action.effectId, plan })
    },
    grant: null,
    maintenance: maintenancePlan(action, entry)
  }
}

/**
 * What one component of a placed zone does where it reaches (D154). Its one entering behavior is a
 * saving throw against a fixed DC or the caster's save DC (stored when the zone is placed) whose
 * failure stops the mover, deals damage and may leave a grant that lasts until its authored end
 * event; or, for a zone that acts only at turn boundaries or on entry, damage dealt with no save
 * (D144). Anything else the behavior authors is refused rather than partly honored.
 */
function zoneComponentPlan(
  action: Dnd5eCompiledEffectActionSource,
  zone: PlacedSpaceZone,
  { component, behavior }: PlacedSpaceZone['components'][number],
  triggers = dnd5eEventVocabularyCapabilityAdapter.zoneSubscription(component.interactionKinds)
): Omit<
  CharacterRuleActionZonePlacementPlan,
  'regionComponents' | 'layerComponents' | 'proximityComponent' | 'sourceGrant'
> {
  if (
    !behavior &&
    !component.movementCostMultiplier &&
    !component.blockingRules?.includes('CREATURE_MOVEMENT')
  )
    unsupported('Only a zone’s own component lends an occupant save bonus.')
  const {
    requiresFullyWithin,
    requiredSight,
    movementCostMultiplier,
    perDistanceMoved,
    blockingRules,
    destructionCriteria,
    automaticSaveSuccessImmunityDamageTypeId: successImmunity
  } = component
  if (requiresFullyWithin && triggers?.triggerModes.length)
    unsupported('A zone that catches only creatures fully within it acts only at turn boundaries.')
  if (!triggers) unsupported('A placed zone behavior is a saving throw with direct save outcomes.')
  // Only a zone left at a Scene point has a place to see; a source zone follows its token.
  if (requiredSight?.includes('OCCUPANT_SEES_ZONE') && zone.attachment !== 'PLACED_SPACE')
    unsupported('A zone is seen only when it is left where its cast places it.')
  // A move reads only the mover's sight of the zone, from where it began (D223).
  if (
    requiredSight?.some((sight) => sight !== 'OCCUPANT_SEES_ZONE') &&
    triggers.triggerModes.length
  )
    unsupported('A zone that needs sight between its source and occupant acts at turn boundaries.')
  if (
    movementCostMultiplier !== undefined &&
    !zoneMovementCostMultiplierSchema.safeParse(movementCostMultiplier).success
  )
    unsupported('A zone movement cost multiplies the cost of moving by more than 1, up to 100.')
  if (triggers.retaliatesMeleeHits && zone.attachment !== 'SOURCE')
    unsupported('Only a zone centered on its source answers a melee hit on that source.')
  // Transitional (D156): per distance moved, a zone deals damage to whoever enters or moves within
  // it, until content needs a save, a turn boundary or a per-turn limit beside it.
  if (
    perDistanceMoved &&
    (!triggers.triggerModes.includes('ENTER') ||
      triggers.turnTriggers ||
      triggers.retaliatesMeleeHits ||
      component.maxApplicationsPerTurn !== undefined ||
      action.compiledEffect.invocation.triggerCode === 'SAVING_THROW')
  )
    unsupported('A zone acting per distance moved deals damage with no save to whoever enters it.')
  const placement = {
    attachment: zone.attachment,
    label: zone.label,
    shape: zone.shape,
    ...(zone.ringThickness ? { ringThickness: zone.ringThickness } : {}),
    ...(zone.camouflage ? { camouflage: zone.camouflage } : {}),
    ...(zone.move ? { move: zone.move } : {}),
    ...triggers,
    bypassAtHalfSpeed: component.bypassAtHalfSpeed === true,
    ...(component.choosesUnaffected || zone.designatedCreatureImmunity
      ? { choosesUnaffected: true }
      : {}),
    ...(component.maxApplicationsPerTurn
      ? { maxApplicationsPerTurn: component.maxApplicationsPerTurn }
      : {}),
    ...(requiresFullyWithin ? { requiresFullyWithin: true } : {}),
    ...(component.requiresIgnition ? { requiresIgnition: true as const } : {}),
    ...(requiredSight?.length ? { requiredSight: [...new Set(requiredSight)].sort() } : {}),
    ...(movementCostMultiplier ? { movementCostMultiplier } : {}),
    ...(perDistanceMoved
      ? { perDistanceMoved: { amount: perDistanceMoved.amount, unit: perDistanceMoved.unit } }
      : {}),
    ...(blockingRules?.length ? { blockingRules: [...new Set(blockingRules)] } : {}),
    ...(destructionCriteria?.length
      ? { destructionCriteria: [...destructionCriteria].sort((a, b) => a.order - b.order) }
      : {})
  }
  if (!behavior) return { ...placement, ...lastingZoneEntry(action, zone) }
  const { invocation, entries } = behavior
  const savingThrow = 'savingThrow' in invocation ? invocation.savingThrow : undefined
  const zoneSave =
    savingThrow &&
    dnd5eRepeatSave({
      abilityDefinitionId: savingThrow.abilityDefinitionId,
      savingThrow,
      actionEffect: action.compiledEffect,
      requestNodeId: 'd20'
    })
  if (requiredSight?.length && invocation.triggerCode !== 'SAVING_THROW')
    unsupported('A zone that needs sight of its source gates a saving throw.')
  if (invocation.triggerCode !== 'SAVING_THROW')
    return unsavedZonePlacementPlan(action, placement, entries, successImmunity)
  // A zone's saves are frozen when it is placed, before any creature that will make them is known.
  if (entries.some((entry) => 'restrictions' in entry && entry.restrictions))
    unsupported('A zone’s saving throw cannot limit a result to some targets.')
  if (
    invocation.triggerCode !== 'SAVING_THROW' ||
    !zoneSave ||
    entries.some(
      (entry) =>
        entry.resolutionKind !== 'DIRECT' ||
        !('outcome' in entry) ||
        // A zone's save freezes one failure, so no tier of its results can be picked when it is made.
        resultTierOf(entry) !== null ||
        (entry.pathCode !== 'ON_SAVE_FAIL' && entry.pathCode !== 'ON_SAVE_SUCCESS') ||
        entry.rangeOverride ||
        entry.targetingOverride
    )
  )
    unsupported('A placed zone behavior is a saving throw with direct save outcomes.')
  const failEntries = entries.filter((entry) => entry.pathCode === 'ON_SAVE_FAIL')
  const madeEntries = entries.filter((entry) => entry.pathCode === 'ON_SAVE_SUCCESS')
  if (requiredSight?.length && madeEntries.length)
    unsupported('A zone that needs sight of its source has no outcome for a made save.')
  // D142: a failed save composes damage rows with at most one of each other outcome kind.
  const outcomeEntries = (effectKind: string, ruleKind?: string) =>
    failEntries.filter(
      (entry) =>
        'outcome' in entry &&
        entry.outcome.effectKind === effectKind &&
        (ruleKind === undefined ||
          ('ruleKind' in entry.outcome && entry.outcome.ruleKind === ruleKind))
    )
  const damageRows = outcomeEntries('DAMAGE')
  const singles = {
    stop: outcomeEntries('MOVEMENT_RULE', 'STOP_CURRENT_MOVEMENT'),
    grant: outcomeEntries('APPLY_GRANT'),
    condition: outcomeEntries('CONDITION'),
    lostAction: outcomeEntries('ACTION_ECONOMY_RULE', 'LOSE_ACTION')
  }
  const [stop] = singles.stop
  const [grant] = singles.grant
  const [condition] = singles.condition
  const [lostAction] = singles.lostAction
  const repeats = outcomeEntries('FOLLOW_UP_SAVE')
  const composed =
    Object.values(singles).reduce((count, list) => count + list.length, 0) + repeats.length
  if (
    failEntries.length === 0 ||
    Object.values(singles).some((list) => list.length > 1) ||
    repeats.length > 1 ||
    damageRows.length + composed !== failEntries.length ||
    madeEntries.some((entry) => !('outcome' in entry) || entry.outcome.effectKind !== 'DAMAGE')
  )
    unsupported(
      'A placed zone failure composes damage with at most one stop, grant, condition, lost action and repeated save; a made save only deals damage.'
    )
  // The repeated save is the one its failure's condition runs on its holder (D146), alone.
  if (
    repeats.length > 0 &&
    (!condition ||
      damageRows.length + singles.stop.length + singles.grant.length + singles.lostAction.length >
        0 ||
      madeEntries.length > 0)
  )
    unsupported('A placed zone repeated save repeats the one condition its failure holds.')
  if (
    condition &&
    'outcome' in condition &&
    condition.outcome.effectKind === 'CONDITION' &&
    !(action.conditionDefinitionIds ?? []).includes(condition.outcome.conditionId)
  )
    unsupported('A placed zone condition is not in the pinned System vocabulary.')
  // The Action is lost for the turn just starting, after its allowances refresh.
  if (
    lostAction &&
    (triggers.triggerModes.length > 0 ||
      triggers.turnTriggers?.length !== 1 ||
      triggers.turnTriggers[0] !== 'START_OF_TURN')
  )
    unsupported('A placed zone failure that costs the Action acts only at the start of a turn.')
  // The graph proposes the damage, else the condition; a condition beside damage has a proposal of
  // its own, and a failure without either binds the save itself.
  const proposed =
    damageRows.length > 0 ? zoneDamageRow(damageRows, action.spellCastLevel) : condition
  const besideDamage = damageRows.length > 0 ? condition : undefined
  const heldCondition = condition
    ? zoneHeldCondition(
        condition,
        repeats.length > 0 ? zoneHeldRepeatSave(action, failEntries, condition.entryId) : null
      )
    : null
  const primary = proposed ?? lostAction ?? grant ?? stop
  const madeDamageRows =
    madeEntries.length > 0 ? [zoneDamageRow(madeEntries, action.spellCastLevel)] : []
  if (!primary || !UUID.test(primary.entryId))
    unsupported('A placed zone outcome needs a compiled identity.')
  const entryPlan: Omit<CharacterRuleActionActiveEffectPlan, 'frozenGraph'> = {
    authoredEffectId: action.effectId,
    compiledEntryId: primary.entryId,
    frozenGraphNodeId: proposed ? 'proposal-on_save_fail' : 'test',
    capabilityContractVersion: DND5E_EFFECT_ACTION_CAPABILITY_CONTRACT_VERSION,
    recurrenceStage: 'NONE',
    initialRemaining: null,
    adapterFacts: {
      ...zoneSave.adapterFacts,
      ...(successImmunity
        ? {
            [DND5E_ACTIVE_EFFECT_SAVE_SUCCESS_IMMUNITY_FACT_KEY]:
              damageTypeIdentity(successImmunity)
          }
        : {})
    },
    castSaveDcFactKey: zoneSave.castSaveDcFactKey,
    perceptionContributions: [],
    maintenance: null,
    marginRiders: []
  }
  const saveGraph = compileTestDefinition(
    action,
    {
      kind: 'SAVE',
      branches: new Map([
        ...(proposed
          ? [['ON_SAVE_FAIL', zoneDamageOutcome(proposed, 'ON_SAVE_FAIL')] as const]
          : []),
        ...madeDamageRows.map(
          (row) => ['ON_SAVE_SUCCESS', zoneDamageOutcome(row, 'ON_SAVE_SUCCESS')] as const
        )
      ]),
      branchEntryIds: new Map(madeDamageRows.map((row) => ['ON_SAVE_SUCCESS', row.entryId])),
      ...(besideDamage
        ? {
            conditions: new Map([
              [
                'ON_SAVE_FAIL',
                { outcome: boundedTestOutcome(besideDamage), entryId: besideDamage.entryId }
              ]
            ])
          }
        : {})
    },
    entryPlan
  )
  const lingeringPlan = grant
    ? modifierGrantEntryPlan({
        action,
        entry: grant,
        resultGated: false,
        untilEndEvent: true
      })
    : null
  const lingering = lingeringPlan?.modifierGrantContribution
  // The grant is read only for its modifiers and end events; one that is also consumed, ended by a
  // structured trigger or maintained would silently lose that behavior on a creature.
  if (
    grant &&
    (!lingering ||
      lingering.endTriggers.some(
        (trigger) => trigger.event !== 'LIFECYCLE' || trigger.timing !== 'END'
      ) ||
      lingeringPlan?.maintenance)
  )
    unsupported('A placed zone grant must last until its end event.')
  const maintenance = maintenancePlan(action, primary)
  // A held condition ends with its zone through the zone's maintenance, which nothing else ends,
  // unless its holder's turns or its repeated save end it. A zone with no duration stands until the
  // Encounter ends, so it holds until the escape or leaving.
  const timedZone = 'duration' in zone.entry && zone.entry.duration !== undefined
  if (
    heldCondition &&
    !heldCondition.holderTurns &&
    !heldCondition.repeatSave &&
    !maintenance &&
    timedZone
  )
    unsupported('A zone-held condition needs a Concentration-maintained or untimed zone.')
  if (heldCondition?.escape && !zone.label)
    unsupported('A zone-held condition escape names its zone.')
  return {
    ...placement,
    // A creature leaving the area is released there: the exit ends its holder effect, never a save.
    ...(heldCondition?.endsOnLeavingArea
      ? {
          triggerModes: (['ENTER', 'EXIT', 'CROSS'] as const).filter(
            (trigger) => trigger === 'EXIT' || placement.triggerModes.includes(trigger)
          )
        }
      : {}),
    ...(lostAction ? { failedSaveLosesAction: true } : {}),
    ...(heldCondition ? { heldCondition } : {}),
    entry: {
      ...entryPlan,
      frozenGraph: stop ? withMovementInterruption(saveGraph, 'ON_SAVE_FAIL') : saveGraph
    },
    grant: lingering
      ? {
          applyGrantOutcomeId: lingering.applyGrantOutcomeId,
          modifiers: [...lingering.modifiers],
          senses: [...lingering.senses],
          endTriggers: [...lingering.endTriggers]
        }
      : null,
    maintenance
  }
}

type ZoneHeldCondition = NonNullable<CharacterRuleActionZonePlacementPlan['heldCondition']>

/**
 * The save a zone-held condition repeats on its holder (Prismatic Wall's Indigo and Violet layers):
 * the effect the repeated save plans for any failed save's condition, frozen with its graph. Its
 * failure may only continue, end the effect on a condition, or leave GM rulings; failure damage or
 * repeat triggers would need a graph the zone does not freeze.
 */
function zoneHeldRepeatSave(
  action: Dnd5eCompiledEffectActionSource,
  failEntries: CompiledEffectGroup['entries'],
  conditionEntryId: string
): NonNullable<ZoneHeldCondition['repeatSave']> {
  // A zone's result blocks carry no compiled identity of their own; its condition entry does.
  const plan = repeatSaveEffectPlan(action, failEntries, 'SAVING_THROW', conditionEntryId)
  const save = failEntries.flatMap((entry) =>
    'outcome' in entry && entry.outcome.effectKind === 'FOLLOW_UP_SAVE' ? [entry.outcome] : []
  )[0]
  if (
    !plan ||
    !save ||
    plan.recurrenceStage === 'NONE' ||
    plan.initialRemaining === null ||
    plan.lifecycle ||
    plan.conditionContributions?.length !== 1 ||
    plan.conditionContributions[0]?.fleesSource ||
    repeatSaveFailureDamageRows(save) !== null
  )
    unsupported('A placed zone repeated save holds one condition and deals no damage.')
  return {
    compiledEntryId: plan.compiledEntryId,
    frozenGraphNodeId: plan.frozenGraphNodeId,
    frozenGraph: repeatFollowUpSavePublishedGraph({ action, plan }),
    capabilityContractVersion: plan.capabilityContractVersion,
    adapterFacts: plan.adapterFacts,
    castSaveDcFactKey: plan.castSaveDcFactKey ?? null,
    recurrenceStage: plan.recurrenceStage,
    anchor: plan.tickAnchor ?? 'HOLDER',
    initialRemaining: plan.initialRemaining,
    ...(plan.saveThresholds ? { saveThresholds: plan.saveThresholds } : {})
  }
}

/**
 * The condition a zone holds on a creature failing its save (D146), or null when it is unheld. An
 * unheld condition carries none of the held terms (the result's other lifecycle is its grant's); a
 * held one ends with its zone, and when authored on leaving the area or through its escape. One
 * whose holder repeats a save ends through that save, and nothing else it authors.
 */
function zoneHeldCondition(
  entry: CompiledEffectGroup['entries'][number],
  repeatSave: ZoneHeldCondition['repeatSave'] | null
): ZoneHeldCondition | null {
  if (!('outcome' in entry) || entry.outcome.effectKind !== 'CONDITION')
    unsupported('A placed zone condition is a direct condition outcome.')
  const {
    heldBySource,
    endTriggers = [],
    escape,
    turnAnchor,
    ...otherLifecycle
  } = entry.lifecycle ?? {}
  const leavingArea = endTriggers.map(
    (trigger) =>
      trigger.event === 'LIFECYCLE' &&
      trigger.timing === 'END' &&
      trigger.code === 'ON_LEAVING_AREA'
  )
  const leavesArea = leavingArea.some(Boolean)
  const unread =
    turnAnchor !== undefined || Object.values(otherLifecycle).some((value) => value !== undefined)
  if (repeatSave) {
    if (heldBySource || unread || escape || endTriggers.length > 0 || entry.duration)
      unsupported(
        'A placed zone condition its holder repeats a save against has no other lifecycle.'
      )
    return {
      conditionId: entry.outcome.conditionId,
      repeatSave,
      ...(entry.outcome.recordsSource ? { recordsSource: true as const } : {})
    }
  }
  if (!heldBySource) {
    if (leavesArea || escape)
      unsupported('A placed zone condition that its zone does not hold has no leave or escape.')
    const durationTurns = entry.duration ? conditionDurationTurns(entry.duration) : null
    if (!turnAnchor && durationTurns === null) return null
    // The timed form counts the holder's own turn ends (D146), so the condition neither outlasts
    // its duration nor depends on the zone's lifetime. A turn-anchored one ends at the end of the
    // holder's turn; an unanchored one lasts its authored duration.
    if (
      (turnAnchor &&
        (turnAnchor.actor !== 'TARGET' ||
          turnAnchor.boundary !== 'END_OF_TURN' ||
          durationTurns !== 1)) ||
      durationTurns === null ||
      endTriggers.length > 0 ||
      Object.values(otherLifecycle).some((value) => value !== undefined)
    )
      unsupported(
        'A placed zone condition that its zone does not hold lasts until the end of its holder turn.'
      )
    return {
      conditionId: entry.outcome.conditionId,
      holderTurns: durationTurns,
      ...(entry.duration?.durationKind === 'TURN' ? { includesCurrentTurn: true as const } : {}),
      ...(entry.maintenanceDefinitionId ? { maintained: true as const } : {}),
      ...(entry.outcome.recordsSource ? { recordsSource: true as const } : {})
    }
  }
  if (unread || !leavingArea.every(Boolean))
    unsupported(
      'A zone-held condition ends only with its zone, on leaving the area, or through its escape.'
    )
  return {
    conditionId: entry.outcome.conditionId,
    ...(leavesArea ? { endsOnLeavingArea: true as const } : {}),
    ...(escape
      ? { escape: { activation: escape.activation, checks: escape.checks, dc: escape.dc } }
      : {})
  }
}

/**
 * The timed grant a zone's placer receives when the zone is placed (D153), counted on its own
 * active-effect clock rather than the zone's, compiled as any timed modifier grant. A grant that is not one is refused rather than dropped.
 */
function sourceGrantPlan(
  action: Dnd5eCompiledEffectActionSource,
  entry: CompiledEffectGroup['entries'][number]
): CharacterRuleActionActiveEffectPlan {
  const plan = modifierGrantEntryPlan({
    action,
    entry,
    resultGated: false,
    untilEndEvent: false
  })
  if (!plan) unsupported('A zone’s placer holds a timed modifier grant.')
  return {
    ...plan,
    frozenGraph: durationPublishedGraph({ effectId: action.effectId, plan })
  }
}

/**
 * A zone whose outcome needs no save (D144, D154): it deals one fixed damage row, or rolls one
 * unmodified damage dice row, in full with no test node, at a turn boundary or when a mover enters
 * it; its source rolls the dice.
 */
function unsavedZonePlacementPlan(
  action: Dnd5eCompiledEffectActionSource,
  placement: Omit<CharacterRuleActionZonePlacementPlan, 'entry' | 'grant' | 'maintenance'>,
  entries: readonly CompiledEffectGroup['entries'][number][],
  successImmunity: CompiledManifestComponent['automaticSaveSuccessImmunityDamageTypeId']
): CharacterRuleActionZonePlacementPlan {
  if (
    successImmunity ||
    entries.length === 0 ||
    entries.some(
      (entry) =>
        entry.resolutionKind !== 'DIRECT' ||
        entry.pathCode !== 'ON_USE' ||
        entry.rangeOverride ||
        entry.targetingOverride
    )
  )
    unsupported('A zone outcome with no save is direct damage on use.')
  const row = zoneDamageRow(entries, action.spellCastLevel)
  const outcome = zoneDamageOutcome(row, 'ON_USE')
  if (
    (outcome.kind !== 'ENTRY_DICE_DAMAGE' && outcome.kind !== 'DAMAGE') ||
    !UUID.test(row.entryId)
  )
    unsupported('A zone outcome with no save deals one fixed or dice damage row.')
  const entryPlan: Omit<CharacterRuleActionActiveEffectPlan, 'frozenGraph'> = {
    authoredEffectId: action.effectId,
    compiledEntryId: row.entryId,
    frozenGraphNodeId: 'proposal-on_use',
    capabilityContractVersion: DND5E_EFFECT_ACTION_CAPABILITY_CONTRACT_VERSION,
    recurrenceStage: 'NONE',
    initialRemaining: null,
    adapterFacts: {},
    castSaveDcFactKey: null,
    perceptionContributions: [],
    maintenance: null,
    marginRiders: []
  }
  const definition =
    outcome.kind === 'ENTRY_DICE_DAMAGE'
      ? diceGraphDefinition({
          action,
          entry: row,
          diceConfig: outcome.diceConfig,
          recurring: entryPlan
        })
      : fixedOutcomeGraphDefinition({ action, entry: row, outcome })
  return {
    ...placement,
    entry: {
      ...entryPlan,
      frozenGraph: publishedGraph(definition)
    },
    grant: null,
    maintenance: maintenancePlan(action, row)
  }
}

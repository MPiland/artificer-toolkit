import type { FeatureDto, FeatureGrantsDto } from '@artificer-toolkit/schema/features'
import type {
  AttackSlotConditionDto,
  AttackSlotDto,
  AttackSlotFillerDto,
  AttackSlotSetDto
} from '@artificer-toolkit/schema/features/attackSlots'
import type { FeatureRollDefinitionDto } from '@artificer-toolkit/schema/features/reference'
import type { SpellSlotTableDto } from '@artificer-toolkit/schema/grants/spellSlots'
import type {
  StartingEquipmentCurrencyDto,
  StartingEquipmentGroupDto,
  StartingEquipmentOptionDto,
  StartingEquipmentSetDto
} from '@artificer-toolkit/schema/shared/startingEquipment'
import type { ChargeBonusDto, ChargeDto } from '@artificer-toolkit/schema/shared/charge'
import type { DetailDto } from '@artificer-toolkit/schema/shared/detail'
import type { DiceExpressionDto } from '@artificer-toolkit/schema/shared/dice'
import type {
  CapacityDto,
  ClassHitpointDto,
  ClassMulticlassDto,
  ClassPrepareLimitDto,
  ClassResourceDto,
  ClassSpecializationDto,
  ClassSpellLimitDto,
  ClassSpellSlotDto,
  ClassStartingGoldDto,
  ContainsDto,
  CostDto,
  ItemCapacityDto,
  WeightDto
} from '@artificer-toolkit/schema/subjects/shared'
import type { ClassSpellcastingDto } from '@artificer-toolkit/schema/subjects/class'
import type {
  CreatureCompanionProfileDto,
  CreatureEquipmentLoadoutEntryDto,
  CreatureMountProfileDto,
  CreatureNpcProfileDto,
  CreatureQualifiedDamageDefenseDto,
  CreatureSenseDto
} from '@artificer-toolkit/schema/subjects/creature'
import type {
  BreakpointScalingAuthored,
  ModifierAttackDecoysAuthored,
  ModifierDamageDieAuthored,
  ModifierRolledDieAuthored,
  ModifierDamageInterceptionAuthored,
  ModifierIncomingAttackGateAuthored,
  ModifierScalarValueAuthored,
  NumericExpr
} from '@artificer-toolkit/shared/core'
import type {
  ActorRelationshipAuthored,
  CastModifierAuthored,
  CastModifierParameterAuthored,
  ApplyGrantAuthored,
  ActorRelationshipModuleAuthored,
  CastingTimeAuthored,
  CheckAuthored,
  CheckChoiceAuthored,
  ChargeLimitPayload,
  DamageBreakpointProgressionLevel,
  DamageBonusAuthored,
  DegradeEquipmentDestroyWhenAuthored,
  DurationAuthored,
  EndEffectsSelectorAuthored,
  EquipmentEffectAuthored,
  ExistsConditionAuthored,
  FacetAuthored,
  FacetBodyAuthored,
  FacetBodyGroupAuthored,
  FacetContextAuthored,
  FacetGroupAuthored,
  FailureMarginRiderAuthored,
  FeatGrantAuthored,
  FeatureGrantedSpellCastAuthored,
  FeatureOptionActionReferenceAuthored,
  FeatureSpellCastAuthored,
  FeatureWeaponAttackAuthored,
  FollowUpSaveAuthored,
  FollowUpSaveBranchAuthored,
  FollowUpSaveRepeatAttemptGateAuthored,
  FollowUpSaveRepeatPerceptionAuthored,
  FollowUpSaveRepeatRollInfluenceAuthored,
  FollowUpSaveRepeatTriggerAuthored,
  ForcedMovementAuthored,
  ForcedMovementCollisionAuthored,
  GrantProgression,
  GrantProgressionLevel,
  HealAuthored,
  HeldEscapeDcAuthored,
  HitPointMaximumReductionAuthored,
  ManifestBehaviorAuthored,
  ManifestComponentAuthored,
  ManifestCreatureFormAuthored,
  ManifestCreatureFormFilterAuthored,
  ManifestDestructionCriterionAuthored,
  ManifestCamouflageAuthored,
  ManifestLightAuthored,
  ManifestOccupantConditionImmunityAuthored,
  ManifestOccupantSaveBonusAuthored,
  ManifestProximityRuleAuthored,
  ManifestZoneMoveAuthored,
  ManualAdjudicationAuthored,
  RangeMeasurementAuthored,
  ModifierGrantAuthoredFor,
  OptionalOnHitAuthored,
  PathChoiceOptionAuthored,
  PathChosenItemAuthored,
  PathHitPointTierRowAuthored,
  PathLifecycleAuthored,
  PathRollTableRowAuthored,
  PredicateConditionAuthored,
  ProficiencyGrantAuthored,
  RaceAncestryAuthored,
  RaceAncestryOptionAuthored,
  RangeAuthored,
  ReactionHigherLevelCheckAuthored,
  ReactionTriggerBindingAuthored,
  ResourceUseAuthored,
  ResultBlockAuthored,
  ResultBlockGateAuthored,
  SavingThrowAuthored,
  SizeRangeAuthored,
  SparesCreaturesAuthored,
  SavingThrowDcBonusAuthored,
  ScalarReductionAuthored,
  SenseGrantAuthored,
  ShapeAuthored,
  SpeedAuthored,
  SpellGrantAuthored,
  SpellSlotExchangeAuthored,
  SummonAttackAuthored,
  SummonStatBlockAuthored,
  TargetingAuthored,
  TargetRequirementAuthored,
  TelepathicLinkAbilityFloorAuthored
} from '@artificer-toolkit/shared/authored'
import type {
  NodeRuntimeArrayGroupNodeDto,
  NodeRuntimeObjectGroupNodeDto
} from '@artificer-toolkit/schema/api/nodeRuntime'
import { getAuthoringDefaultKind } from './authoringNodeDefaultRegistry'
import {
  createEmptyStartingEquipment,
  createEmptyStartingEquipmentItem
} from './startingEquipmentDefaults'

export type AuthoringGroupValues = Record<string, unknown>

/** A new part before its author has filled it in: the contract's shape with every value optional. */
type Unfinished<T> = T extends (infer TItem)[]
  ? Unfinished<TItem>[]
  : T extends object
    ? { [TKey in keyof T]?: Unfinished<T[TKey]> }
    : T

type BreakpointOf<TScaling extends { breakpoints: unknown[] } | undefined> =
  NonNullable<TScaling>['breakpoints'][number]
type ScalingGrantAuthored = FeatGrantAuthored | SenseGrantAuthored | SpellGrantAuthored
type AreaContentsTargeting = Extract<TargetingAuthored, { selectionKind: 'AREA_CONTENTS' }>
type DurationScalingBreakpoint = BreakpointOf<
  Extract<DurationAuthored, { amount: number }>['scaling']
>
type ChallengeRatingGateScaling = NonNullable<
  Extract<ResultBlockGateAuthored, { kind: 'TARGET_CHALLENGE_RATING_AT_MOST' }>['scaling']
>
type OutcomeBreakpoint =
  | DamageBreakpointProgressionLevel<{ amount: number }>
  | DamageBreakpointProgressionLevel<{ diceConfig: string }>
type RollTableRepeat = Extract<
  PathRollTableRowAuthored,
  { resolutionKind: 'REPEAT_TABLE' }
>['repeat']
type PathEffectOffer = NonNullable<PathLifecycleAuthored['effectOffers']>[number]

export function createDefaultAuthoringArrayItem(
  node: NodeRuntimeArrayGroupNodeDto,
  currentLength: number
): AuthoringGroupValues {
  return createDefaultAuthoringNodeValue(node.childMapId, currentLength + 1)
}

export function createDefaultAuthoringObjectItem(
  node: Pick<NodeRuntimeObjectGroupNodeDto, 'childMapId'>
): AuthoringGroupValues {
  return createDefaultAuthoringNodeValue(node.childMapId, 1)
}

function createDefaultAuthoringNodeValue(childMapId: string, order = 1): AuthoringGroupValues {
  const defaultKind = getAuthoringDefaultKind(childMapId)

  switch (defaultKind) {
    case 'abilityScores':
      return {}
    case 'capacity':
      return {} satisfies Unfinished<CapacityDto>
    case 'activation':
      return {} satisfies Unfinished<CastingTimeAuthored>
    case 'applyGrants':
      return {
        modifiers: [],
        proficiencies: [],
        senses: []
      } satisfies ApplyGrantAuthored['grants']
    case 'actorRelationshipModule':
      return { id: crypto.randomUUID(), order } satisfies Unfinished<
        Extract<ActorRelationshipModuleAuthored, { kind: 'SOURCE_FOLLOWS_TARGET' }>
      >
    case 'actorRelationshipRecurrence':
      return { outcome: createRecurrenceOutcome() } satisfies Unfinished<
        NonNullable<ActorRelationshipAuthored['recurrence']>
      >
    case 'actorRelationshipRecurrenceOutcome':
      return createRecurrenceOutcome()
    case 'check':
      return {
        checks: createCheckChoice(),
        dc: {}
      } satisfies Unfinished<CheckAuthored>
    case 'checkChoice':
      return createCheckChoice()
    case 'checkDc':
      return {}
    case 'heldEscapeDc':
      return {} satisfies Unfinished<HeldEscapeDcAuthored>
    case 'spellCast':
      return {} satisfies Unfinished<FeatureSpellCastAuthored>
    case 'featureGrantedSpellCast':
      return {} satisfies Unfinished<FeatureGrantedSpellCastAuthored>
    case 'featureWeaponAttack':
      return {} satisfies FeatureWeaponAttackAuthored
    case 'chargeBonus':
      return createChargeBonus(order)
    case 'chargeLevelScaling':
      return {} satisfies Unfinished<
        Partial<Extract<ChargeDto, { levels: unknown }>['levels'][number]>
      >
    case 'charges':
      return createChargeRules()
    case 'classDetail':
      return createDetail(order)
    case 'classHitpoint':
      return {} satisfies Unfinished<ClassHitpointDto>
    case 'classMulticlass':
      return {
        id: crypto.randomUUID(),
        requirementGroups: { groups: [] },
        proficiencies: []
      } satisfies ClassMulticlassDto
    case 'classMulticlassRequirement':
      return { id: crypto.randomUUID(), ability: '' } satisfies Unfinished<
        ClassMulticlassDto['requirementGroups']['groups'][number]['requirements'][number]
      >
    case 'classMulticlassRequirementGroup':
      return {
        id: crypto.randomUUID(),
        requirements: []
      } satisfies ClassMulticlassDto['requirementGroups']['groups'][number]
    case 'classMulticlassRequirementGroups':
      return { groups: [] } satisfies ClassMulticlassDto['requirementGroups']
    case 'classPrepareLimit':
      return {
        methodKinds: [],
        perLevel: []
      } satisfies Partial<ClassPrepareLimitDto>
    case 'classPrepareLimitPerLevel':
      return {} satisfies Unfinished<NonNullable<ClassPrepareLimitDto['perLevel']>[number]>
    case 'classResource':
      return {
        id: crypto.randomUUID(),
        label: '',
        description: '',
        charges: createChargeRules()
      } satisfies Unfinished<Partial<ClassResourceDto>>
    case 'classSpecialization':
      return {
        id: crypto.randomUUID(),
        label: '',
        order
      } satisfies ClassSpecializationDto
    case 'classSpellcasting':
      return {
        spellLimits: [],
        details: [],
        attributes: [],
        charges: createChargeRules()
      } satisfies Unfinished<Partial<ClassSpellcastingDto>>
    case 'classSpellLimits':
      return { slots: [] } satisfies Unfinished<Partial<ClassSpellLimitDto>>
    case 'classSpellSlot':
      return {} satisfies Unfinished<ClassSpellSlotDto>
    case 'classStartingGold':
      return { currencyId: '' } satisfies Unfinished<ClassStartingGoldDto>
    case 'contains':
      return { equipmentId: '' } satisfies Unfinished<ContainsDto>
    case 'itemCapacity':
      return { equipmentIds: [] } satisfies Unfinished<ItemCapacityDto>
    case 'cost':
      return { currencyId: '' } satisfies Unfinished<CostDto>
    case 'creatureCompanionProfile':
      return { notes: '' } satisfies Unfinished<CreatureCompanionProfileDto>
    case 'creatureEquipmentLoadout':
      return {
        id: crypto.randomUUID(),
        equipmentId: '',
        attuned: false,
        actionFeatureIds: []
      } satisfies Unfinished<CreatureEquipmentLoadoutEntryDto>
    case 'creatureHitDice':
      return {} satisfies Unfinished<DiceExpressionDto>
    case 'creatureQualifiedDamageDefense':
      return {
        damageTypeIds: [],
        bypassedBy: []
      } satisfies Unfinished<CreatureQualifiedDamageDefenseDto>
    case 'creatureSense':
      return { senseDefinitionId: '' } satisfies Unfinished<Partial<CreatureSenseDto>>
    case 'creatureMountProfile':
      return { notes: '' } satisfies Unfinished<CreatureMountProfileDto>
    case 'creatureNpcProfile':
      return {
        bonds: [],
        flaws: [],
        ideals: [],
        personalityTraits: []
      } satisfies CreatureNpcProfileDto
    case 'effect':
      return createDefaultEffect(order)
    case 'equipmentEffect':
      // The default effect is ACTIVATED, not a weapon attack, so it has no grip.
      return {
        ...createDefaultEffect(order),
        grip: null
      } satisfies Unfinished<EquipmentEffectAuthored>
    case 'effectPath':
      return createDefaultPath(order)
    case 'duration':
      return { id: crypto.randomUUID() } satisfies Unfinished<
        Extract<DurationAuthored, { durationKind: 'INSTANTANEOUS' }>
      >
    case 'durationScalingBreakpoint':
      return {
        id: crypto.randomUUID(),
        order,
        value: {}
      } satisfies Unfinished<DurationScalingBreakpoint>
    case 'durationValue':
      return {} satisfies Unfinished<DurationScalingBreakpoint['value']>
    case 'hitPointPool':
      return {} satisfies Unfinished<NonNullable<AreaContentsTargeting['hitPointPool']>>
    case 'sizeLimit':
      return {} satisfies Unfinished<
        NonNullable<Extract<TargetingAuthored, { selectionKind: 'SINGLE_TARGET' }>['sizeLimit']>
      >
    case 'hitPointPoolScalingBreakpoint':
      return { id: crypto.randomUUID(), order, value: {} } satisfies Unfinished<
        BreakpointOf<AreaContentsTargeting['hitPointPoolScaling']>
      >
    case 'diceExpression':
      return {} satisfies Unfinished<DiceExpressionDto>
    case 'facet':
      return {
        id: crypto.randomUUID(),
        groups: [createFacetGroup(1)]
      } satisfies Unfinished<FacetAuthored>
    case 'facetBody':
      return {
        authoringModeKind: 'ALL',
        groups: [createFacetBodyGroup(1)]
      } satisfies Unfinished<FacetBodyAuthored>
    case 'facetBodyGroup':
      return createFacetBodyGroup(order)
    case 'facetCondition':
      return createFacetCondition(order)
    case 'facetContext':
      return createFacetContext(order)
    case 'facetExists':
      return {
        id: crypto.randomUUID(),
        order,
        kind: 'EXISTS',
        authoringModeKind: 'ALL'
      } satisfies Unfinished<Partial<Extract<ExistsConditionAuthored, { relationCode: 'FEATURE' }>>>
    case 'facetGroup':
      return createFacetGroup(order)
    case 'feature':
      return createFeatureLike(order)
    case 'featureRollDefinition':
      return {
        id: crypto.randomUUID(),
        label: '',
        expression: {},
        chargeCost: null,
        order
      } satisfies Unfinished<FeatureRollDefinitionDto>
    case 'option':
      return createOption(order)
    case 'featureGrants':
      return createFeatureGrants()
    case 'featureOptionChoice':
      return {} satisfies Unfinished<NonNullable<FeatureDto['optionChoices']>[number]>
    case 'featGrant':
      return createScalingGrant('FEAT_GRANT', order)
    case 'featGrantLevel':
      return createGrantLevel(order)
    case 'featGrantProgression':
      return createGrantProgression()
    case 'modifierAttackDecoyArmorClass':
      return { abilities: [] } satisfies Unfinished<ModifierAttackDecoysAuthored['armorClass']>
    case 'modifierAttackDecoyThreshold':
      return { id: crypto.randomUUID() } satisfies Unfinished<
        ModifierAttackDecoysAuthored['thresholds'][number]
      >
    case 'modifierChargeLimitLevel':
      return { id: crypto.randomUUID() } satisfies Unfinished<
        Extract<ChargeLimitPayload, { scalingKind: 'PER_LEVEL' }>['levels'][number]
      >
    case 'damageInterceptionExcludes':
      return {
        damageTypeIds: [],
        critical: false
      } satisfies NonNullable<ModifierDamageInterceptionAuthored['excludes']>
    case 'damageInterceptionSave':
      return {
        ability: '',
        dc: { plusDamageTaken: false },
        spendsUseOnFailure: false
      } satisfies Unfinished<NonNullable<ModifierDamageInterceptionAuthored['save']>>
    case 'damageInterceptionSaveDc':
      return { plusDamageTaken: false } satisfies Unfinished<
        NonNullable<ModifierDamageInterceptionAuthored['save']>['dc']
      >
    case 'telepathicLinkAbilityFloor':
      return { ability: '' } satisfies Unfinished<TelepathicLinkAbilityFloorAuthored>
    case 'incomingGateSuccessImmunity':
      return { duration: { id: crypto.randomUUID() } } satisfies Unfinished<
        NonNullable<ModifierIncomingAttackGateAuthored['successImmunity']>
      >
    case 'modifierGrant':
      return createModifierGrant(order)
    case 'modifierGrantDomain':
      return {} satisfies Partial<ModifierGrantAuthoredFor<'HIT_POINTS_MAX'>['domain']>
    case 'modifierGrantPayload':
      return {} satisfies Unfinished<ModifierScalarValueAuthored>
    case 'invocation':
      return { ...PLAIN_INVOCATION_SHAPE }
    case 'manifestBehavior':
      return {
        id: crypto.randomUUID(),
        order,
        invocation: { ...PLAIN_INVOCATION_SHAPE },
        paths: []
      } satisfies Unfinished<ManifestBehaviorAuthored>
    case 'manifestComponent':
      return {
        id: crypto.randomUUID(),
        order,
        label: '',
        behaviors: [],
        blockingRules: [],
        destructionCriteria: []
      } satisfies ManifestComponentAuthored
    case 'manifestComponentRegion':
      return { distance: {} } satisfies Unfinished<NonNullable<ManifestComponentAuthored['region']>>
    case 'manifestCreatureForm':
      return {
        id: crypto.randomUUID(),
        order,
        label: '',
        creatureId: ''
      } satisfies Unfinished<ManifestCreatureFormAuthored>
    case 'manifestCreatureFormFilter':
      return {
        id: crypto.randomUUID(),
        excludedSpeedIds: []
      } satisfies Unfinished<ManifestCreatureFormFilterAuthored>
    case 'creatureFormFilterScaledCap':
      return {
        maxChallengeRatingId: ''
      } satisfies BreakpointOf<ManifestCreatureFormFilterAuthored['scaling']>['value']
    case 'creatureFormFilterScalingBreakpoint':
      return {
        id: crypto.randomUUID(),
        order,
        value: { maxChallengeRatingId: '' }
      } satisfies Unfinished<BreakpointOf<ManifestCreatureFormFilterAuthored['scaling']>>
    case 'resultBlockGateChallengeRatingCap':
      return {} satisfies Unfinished<BreakpointOf<ChallengeRatingGateScaling>['value']>
    case 'resultBlockGateChallengeRatingScalingBreakpoint':
      return { id: crypto.randomUUID(), order, value: {} } satisfies Unfinished<
        BreakpointOf<ChallengeRatingGateScaling>
      >
    case 'manifestDestructionCriterion':
      return { id: crypto.randomUUID(), order, damageTypeId: '' } satisfies Unfinished<
        Extract<ManifestDestructionCriterionAuthored, { kind: 'DAMAGE_THRESHOLD' }>
      >
    case 'manifestLight':
      return { bright: {}, dimAdditional: {} } satisfies Unfinished<ManifestLightAuthored>
    case 'manifestCamouflage':
      return { spotDc: {} } satisfies Unfinished<ManifestCamouflageAuthored>
    case 'manifestZoneMove':
      return { maxDistance: {} } satisfies Unfinished<ManifestZoneMoveAuthored>
    case 'manifestOccupantConditionImmunity':
      return {
        id: crypto.randomUUID(),
        conditionTypeIds: [],
        dispositionFilter: 'ALLIES_AND_SOURCE'
      } satisfies ManifestOccupantConditionImmunityAuthored
    case 'manifestOccupantSaveBonus':
      return {
        id: crypto.randomUUID(),
        domain: 'EVERY_SAVING_THROW',
        dispositionFilter: 'ALLIES_AND_SOURCE'
      } satisfies Unfinished<Extract<ManifestOccupantSaveBonusAuthored, { amountKind: 'FIXED' }>>
    case 'manifestProximityRule':
      return {
        id: crypto.randomUUID(),
        events: [],
        distance: {},
        behavior: {
          id: crypto.randomUUID(),
          order: 1,
          invocation: {
            kind: 'PASSIVE',
            triggerCode: 'SAVING_THROW',
            savingThrow: { id: crypto.randomUUID(), abilityDefinitionId: '' }
          },
          paths: []
        }
      } satisfies Unfinished<ManifestProximityRuleAuthored>
    case 'measurement':
      return {} satisfies Unfinished<RangeMeasurementAuthored>
    case 'measurementScalingBreakpoint':
      return { id: crypto.randomUUID(), order, value: {} } satisfies Unfinished<
        BreakpointOf<NonNullable<Extract<RangeAuthored, { rangeKind: 'DISTANCE' }>['scaling']>>
      >
    case 'outcome':
      return {
        id: crypto.randomUUID(),
        label: '',
        instructions: ''
      } satisfies Unfinished<ManualAdjudicationAuthored>
    case 'outcomeBreakpoint':
      return { id: crypto.randomUUID(), order, value: {} } satisfies Unfinished<OutcomeBreakpoint>
    case 'outcomeBreakpointValue':
      return {} satisfies Unfinished<OutcomeBreakpoint['value']>
    case 'outcomeBonus':
      return { id: crypto.randomUUID(), order } satisfies Unfinished<
        Extract<DamageBonusAuthored, { bonusKind: 'PROFICIENCY_BONUS' }>
      >
    case 'forcedMovement':
      return {
        id: crypto.randomUUID(),
        effectKind: 'FORCED_MOVEMENT'
      } satisfies Unfinished<ForcedMovementAuthored>
    case 'forcedMovementCollision':
      return {
        id: crypto.randomUUID(),
        damageTypeId: '',
        savingThrow: createSavingThrow(),
        conditionId: ''
      } satisfies Unfinished<Partial<ForcedMovementCollisionAuthored>>
    case 'followUpSaveBranch':
      return {} satisfies Unfinished<FollowUpSaveBranchAuthored>
    case 'followUpSaveAttempts':
      return {} satisfies Unfinished<FollowUpSaveAuthored['attempts']>
    case 'followUpSaveFailureMarginRider':
      return {
        id: crypto.randomUUID(),
        outcomes: [],
        lifecycle: { endTriggers: [] }
      } satisfies Unfinished<FailureMarginRiderAuthored>
    case 'followUpSaveFailureMarginRiderLifecycle':
      return { endTriggers: [] } satisfies FailureMarginRiderAuthored['lifecycle']
    case 'followUpSaveRepeatRollInfluence':
      return {
        when: createFollowUpSaveRepeatPerception()
      } satisfies Unfinished<FollowUpSaveRepeatRollInfluenceAuthored>
    case 'followUpSaveRepeatAttemptGate':
      return {
        when: createFollowUpSaveRepeatPerception()
      } satisfies Unfinished<FollowUpSaveRepeatAttemptGateAuthored>
    case 'followUpSaveRepeatTrigger':
      return { kind: 'DAMAGE_TAKEN' } satisfies Unfinished<FollowUpSaveRepeatTriggerAuthored>
    case 'followUpSaveRepeatPerception':
      return createFollowUpSaveRepeatPerception()
    case 'degradeEquipmentDestroyWhen':
      return {} satisfies Unfinished<DegradeEquipmentDestroyWhenAuthored>
    case 'healFraction':
      return {} satisfies Unfinished<
        Extract<HealAuthored, { valueKind: 'DAMAGE_DEALT' }>['fraction']
      >
    case 'hitPointMaximumReductionAmountSource':
      return {
        kind: 'DAMAGE_TAKEN',
        damageOutcomeId: ''
      } satisfies HitPointMaximumReductionAuthored['amountSource']
    case 'pathChoiceOption':
      return {
        id: crypto.randomUUID(),
        order,
        label: '',
        description: '',
        resultBlocks: [createEmptyResultBlock(1)]
      } satisfies Unfinished<PathChoiceOptionAuthored>
    case 'pathChoiceOptionRequiredRule':
      return { definitionId: '' } satisfies PathChoiceOptionAuthored['requiresOptionalRule']
    case 'resultBlock':
      return createEmptyResultBlock(order)
    case 'numericExpr':
      return {} satisfies Unfinished<NumericExpr>
    case 'pathChosenItem':
      return {} satisfies PathChosenItemAuthored
    case 'pathLifecycle':
      return {} satisfies PathLifecycleAuthored
    case 'pathLifecycleEffectOffer':
      return {} satisfies Unfinished<PathEffectOffer>
    case 'pathLifecycleEffectOfferRange':
      return {} satisfies Unfinished<NonNullable<PathEffectOffer['range']>>
    case 'pathLifecycleEndTrigger':
      return {} satisfies Unfinished<NonNullable<PathLifecycleAuthored['endTriggers']>[number]>
    case 'pathLifecycleEscape':
      return { checks: createCheckChoice(), dc: {} } satisfies Unfinished<
        NonNullable<PathLifecycleAuthored['escape']>
      >
    case 'pathLifecycleHolderEnd':
      return {} satisfies Unfinished<NonNullable<PathLifecycleAuthored['holderEnd']>>
    case 'pathLifecycleGrantedAction':
      return { actionDefinitionIds: [] } satisfies Unfinished<
        NonNullable<PathLifecycleAuthored['grantedActions']>[number]
      >
    case 'pathLifecycleOnEnd':
      return { modifiers: [] } satisfies Unfinished<NonNullable<PathLifecycleAuthored['onEnd']>>
    case 'pathLifecycleTurnAnchor':
      return {} satisfies Unfinished<NonNullable<PathLifecycleAuthored['turnAnchor']>>
    case 'pathLifecycleTurnEndGate':
      return {} satisfies Unfinished<NonNullable<PathLifecycleAuthored['turnEndGate']>>
    case 'pathHitPointTierRow':
      return {
        id: crypto.randomUUID(),
        order,
        resultBlocks: [createEmptyResultBlock(1)]
      } satisfies Unfinished<PathHitPointTierRowAuthored>
    case 'pathRollTableRow':
      return {
        id: crypto.randomUUID(),
        order,
        resultBlocks: [createEmptyResultBlock(1)]
      } satisfies Unfinished<Extract<PathRollTableRowAuthored, { resolutionKind: 'RESULT' }>>
    case 'rollTableRerollValue':
      return { id: crypto.randomUUID(), order } satisfies Unfinished<
        RollTableRepeat['rerollValues'][number]
      >
    case 'rollTableRepeat':
      return { rerollValues: [] } satisfies Unfinished<RollTableRepeat>
    case 'resultBlockGate':
      return {} satisfies Unfinished<ResultBlockGateAuthored>
    case 'perTargetLockout':
      return { until: 'SOURCE_LONG_REST' } satisfies NonNullable<
        SpellGrantAuthored['perTargetLockout']
      >
    case 'slotCost':
      return { poolCode: '' } satisfies NonNullable<SpellGrantAuthored['slotCost']>
    case 'proficiencyGrant':
      return createProficiencyGrant(order)
    case 'raceAncestry':
      return {
        id: crypto.randomUUID(),
        label: '',
        description: '',
        options: []
      } satisfies RaceAncestryAuthored
    case 'raceAncestryOption':
      return {
        id: crypto.randomUUID(),
        label: '',
        description: '',
        order,
        features: []
      } satisfies RaceAncestryOptionAuthored
    case 'range':
      return { id: crypto.randomUUID() }
    case 'reactionTrigger':
      return {} satisfies Unfinished<Partial<ReactionTriggerBindingAuthored>>
    case 'higherLevelCheck':
      return {} satisfies Unfinished<ReactionHigherLevelCheckAuthored>
    case 'attackerSize':
    case 'sizeRange':
      return {} satisfies SizeRangeAuthored
    case 'optionalOnHit':
      return {} satisfies Unfinished<OptionalOnHitAuthored>
    case 'sparesCreatures':
      return {} satisfies Unfinished<SparesCreaturesAuthored>
    case 'castModifier':
      return { chargeId: '' } satisfies Unfinished<CastModifierAuthored>
    case 'castModifierParameter':
      return {} satisfies Unfinished<CastModifierParameterAuthored>
    case 'castModifierTargets':
      return {} satisfies Unfinished<NonNullable<CastModifierAuthored['targets']>>
    case 'castModifierDamageRerolls':
      return {} satisfies Unfinished<NonNullable<CastModifierAuthored['damageRerolls']>>
    case 'resourceUse':
      return { chargeId: '' } satisfies Unfinished<ResourceUseAuthored>
    case 'featureOptionActionReference':
      return { featureId: '' } satisfies Unfinished<FeatureOptionActionReferenceAuthored>
    case 'attackSlotFiller':
      return {} satisfies Unfinished<AttackSlotFillerDto>
    case 'attackSlotCondition':
      return {} satisfies Unfinished<AttackSlotConditionDto>
    case 'attackSlot':
      return { fillers: [{}] } satisfies Unfinished<AttackSlotDto>
    case 'attackSlotAlternative':
      return { slots: [{ fillers: [{}] }] } satisfies Unfinished<
        AttackSlotSetDto['alternatives'][number]
      >
    case 'attackSlotSet':
      return {
        alternatives: [{ slots: [{ fillers: [{}] }] }]
      } satisfies Unfinished<AttackSlotSetDto>
    case 'scaling':
      return { breakpoints: [] } satisfies Unfinished<BreakpointScalingAuthored>
    case 'savingThrow':
      return createSavingThrow()
    case 'savingThrowDcBonus':
      return { id: crypto.randomUUID() } satisfies Unfinished<
        Extract<SavingThrowDcBonusAuthored, { bonusKind: 'PROFICIENCY_BONUS' }>
      >
    case 'scalarReductionAmount':
      return {} satisfies Unfinished<ScalarReductionAuthored['amount']>
    case 'senseGrant':
      return createScalingGrant('SENSE_GRANT', order)
    case 'senseGrantLevel':
      return createGrantLevel(order)
    case 'senseGrantProgression':
      return createGrantProgression()
    case 'speed':
      return { speedId: '' } satisfies Unfinished<SpeedAuthored>
    case 'spellSlotCost':
      return {} satisfies Unfinished<
        Extract<SpellSlotExchangeAuthored, { mode: 'RESOURCE_TO_SLOT' }>['costs'][number]
      >
    case 'spellSlotLevelBudget':
      return { classId: '' } satisfies Unfinished<
        Extract<SpellSlotExchangeAuthored, { mode: 'RECOVER_SLOTS' }>['levelBudget']
      >
    case 'shape':
      return { id: crypto.randomUUID() } satisfies Unfinished<
        Extract<ShapeAuthored, { shapeKind: 'SPHERE' }>
      >
    case 'spellGrant':
      return createScalingGrant('SPELL_GRANT', order)
    case 'spellGrantLevel':
      return createGrantLevel(order)
    case 'spellGrantProgression':
      return createGrantProgression()
    case 'spellSlotTable':
      return { id: crypto.randomUUID(), levels: [] } satisfies Unfinished<SpellSlotTableDto>
    case 'startingEquipment':
      return createEmptyStartingEquipment()
    case 'startingEquipmentCurrency':
      return { currencyId: '' } satisfies Unfinished<StartingEquipmentCurrencyDto>
    case 'startingEquipmentGroup':
      return {
        id: crypto.randomUUID(),
        order,
        options: []
      } satisfies StartingEquipmentGroupDto
    case 'startingEquipmentItem':
      return createEmptyStartingEquipmentItem(order)
    case 'startingEquipmentOption':
      return {
        id: crypto.randomUUID(),
        order,
        items: []
      } satisfies StartingEquipmentOptionDto
    case 'startingEquipmentSet':
      return {
        id: crypto.randomUUID(),
        order,
        groups: []
      } satisfies StartingEquipmentSetDto
    case 'string':
      return { value: '' }
    case 'summonAttack':
      return {
        id: crypto.randomUUID(),
        order,
        label: '',
        damageTypeId: '',
        diceConfig: ''
      } satisfies Unfinished<SummonAttackAuthored>
    case 'summonStatBlock':
      return {} satisfies SummonStatBlockAuthored
    case 'targetCount':
      return {}
    case 'targetRequirement':
      return {} satisfies Unfinished<TargetRequirementAuthored>
    case 'targeting':
      return {}
    case 'damageDieCastLevelScaling':
      return {} satisfies Unfinished<
        NonNullable<ModifierDamageDieAuthored['countPerCastLevelAbove']>
      >
    case 'rolledDieFacesScaling':
      return { classId: '', levels: [] } satisfies Unfinished<
        NonNullable<ModifierRolledDieAuthored['facesScaling']>
      >
    case 'rolledDieFacesScalingLevel':
      return {} satisfies Unfinished<
        NonNullable<ModifierRolledDieAuthored['facesScaling']>['levels'][number]
      >
    case 'damageLevelScalingEntry':
      return { id: crypto.randomUUID(), order }
    case 'endEffectsSelector':
      return {} satisfies Unfinished<EndEffectsSelectorAuthored>
    case 'weight':
      return {} satisfies Unfinished<WeightDto>
    default:
      return assertUnreachableDefaultKind(defaultKind)
  }
}

function assertUnreachableDefaultKind(kind: never): never {
  throw new Error(`Unsupported authoring default kind: ${String(kind)}`)
}

function createFollowUpSaveRepeatPerception() {
  return {
    kind: 'PERCEPTION',
    observer: 'TARGET',
    subject: 'SOURCE',
    requirement: 'SEE'
  } satisfies FollowUpSaveRepeatPerceptionAuthored
}

export function createEmptyResultBlock(order: number) {
  return { id: crypto.randomUUID(), order, outcomes: [] } satisfies Unfinished<ResultBlockAuthored>
}

// Record shape, not rules content: the node maps keep these quiet, and without them a new
// record offers no activation and nowhere to add an outcome. Everything else starts blank.
const PLAIN_INVOCATION_SHAPE = { kind: 'ACTION' } as const
const PLAIN_PATH_SHAPE = { groupType: 'SINGLE', selectionKind: 'FIXED' } as const

/** A new effect is identity and empty containers: every rules value waits for the author. */
export function createDefaultEffect(order: number) {
  return {
    id: crypto.randomUUID(),
    order,
    invocation: { ...PLAIN_INVOCATION_SHAPE },
    paths: [createDefaultPath(1)]
  }
}

function createDefaultPath(order: number) {
  return {
    id: crypto.randomUUID(),
    order,
    ...PLAIN_PATH_SHAPE,
    results: [createEmptyResultBlock(1)]
  }
}

function createChargeBonus(order: number) {
  return { id: crypto.randomUUID(), order } satisfies Unfinished<
    Extract<ChargeBonusDto, { bonusKind: 'PROFICIENCY_BONUS' }>
  >
}

function createChargeRules() {
  return { id: crypto.randomUUID(), bonuses: [] } satisfies Unfinished<
    Extract<ChargeDto, { limitKind: 'FIXED_AMOUNT'; scalingKind: 'NONE' }>
  >
}

function createDetail(order: number) {
  return {
    id: crypto.randomUUID(),
    label: '',
    description: '',
    order
  } satisfies DetailDto
}

function createFeatureLike(order: number) {
  return {
    id: crypto.randomUUID(),
    label: '',
    description: '',
    order,
    details: [],
    effects: [],
    optionChoices: [],
    options: []
  } satisfies Partial<FeatureDto>
}

function createOption(order: number) {
  return {
    id: crypto.randomUUID(),
    label: '',
    description: '',
    order,
    details: [],
    effects: []
  } satisfies Partial<NonNullable<FeatureDto['options']>[number]>
}

function createFeatureGrants() {
  return {
    feats: [],
    modifiers: [],
    proficiencies: [],
    senses: [],
    spells: []
  } satisfies FeatureGrantsDto
}

function createGrantLevel(order: number) {
  return {
    id: crypto.randomUUID(),
    level: order,
    order,
    authoringModeKind: 'ALL'
  } satisfies GrantProgressionLevel<{ authoringModeKind: 'ALL' }>
}

function createGrantProgression() {
  return {
    scalingSource: 'CHARACTER_LEVEL',
    levels: []
  } satisfies GrantProgression
}

function createModifierGrant(order: number) {
  return {
    id: crypto.randomUUID(),
    order,
    grantKind: 'MODIFIER_GRANT',
    selectionKind: 'GRANTED',
    domain: {},
    payload: {}
  } satisfies Unfinished<Partial<ModifierGrantAuthoredFor<'HIT_POINTS_MAX'>>>
}

function createProficiencyGrant(order: number) {
  return {
    grantKind: 'PROFICIENCY_GRANT',
    id: crypto.randomUUID(),
    order,
    scalingKind: 'NONE',
    authoringModeKind: 'ALL'
  } satisfies Unfinished<Partial<ProficiencyGrantAuthored>>
}

function createScalingGrant(grantKind: ScalingGrantAuthored['grantKind'], order: number) {
  return { grantKind, id: crypto.randomUUID(), order, authoringModeKind: 'ALL' }
}

function createCheckChoice() {
  return { skillIds: [], abilityDefinitionIds: [] } satisfies CheckChoiceAuthored
}

function createRecurrenceOutcome() {
  return {
    id: crypto.randomUUID(),
    effectKind: 'DAMAGE',
    damageTypeId: '',
    valueKind: 'DICE',
    scalingKind: 'NONE'
  } satisfies Unfinished<NonNullable<ActorRelationshipAuthored['recurrence']>['outcome']>
}

function createSavingThrow() {
  return { id: crypto.randomUUID(), abilityDefinitionId: '', bonuses: [] } satisfies Unfinished<
    Extract<SavingThrowAuthored, { dcMethod: 'FIXED_DC' }>
  >
}

// A restriction says nothing until it has a subject with a condition, so each level starts with
// its first entry.
function createFacetGroup(order: number) {
  return {
    id: crypto.randomUUID(),
    order,
    contexts: [createFacetContext(1)]
  } satisfies Unfinished<FacetGroupAuthored>
}

function createFacetContext(order: number) {
  return {
    id: crypto.randomUUID(),
    order,
    // The character context map offers no other subject.
    subject: 'CHARACTER',
    conditions: [createFacetCondition(1)]
  } satisfies Unfinished<
    Partial<Omit<FacetContextAuthored<'CHARACTER'>, 'conditions'>> & {
      conditions: object[]
    }
  >
}

function createFacetBodyGroup(order: number) {
  return {
    id: crypto.randomUUID(),
    order,
    conditions: [createFacetCondition(1)]
  } satisfies Unfinished<FacetBodyGroupAuthored>
}

function createFacetCondition(order: number) {
  return { id: crypto.randomUUID(), order, kind: 'PREDICATE' } satisfies Unfinished<
    Partial<PredicateConditionAuthored>
  >
}

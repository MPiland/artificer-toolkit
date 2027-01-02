import {
  FACET_PLACE_CODES,
  facetPlaceSubjects,
  facetPlaceMapIds,
  OUTCOME_BONUS_PLACE_CODES,
  outcomeBonusMapId,
  type NodeSubjectCode
} from '@artificer-toolkit/shared/core'

type AuthoringDefaultKind =
  | 'abilityScores'
  | 'activation'
  | 'applyGrants'
  | 'summonGrants'
  | 'actorRelationshipModule'
  | 'actorRelationshipRecurrence'
  | 'actorRelationshipRecurrenceOutcome'
  | 'capacity'
  | 'check'
  | 'checkChoice'
  | 'checkDc'
  | 'heldEscapeDc'
  | 'chargeLevelScaling'
  | 'charges'
  | 'classDetail'
  | 'classHitpoint'
  | 'classMulticlass'
  | 'classMulticlassRequirement'
  | 'classMulticlassRequirementGroup'
  | 'classMulticlassRequirementGroups'
  | 'classPrepareLimit'
  | 'classPrepareLimitPerLevel'
  | 'classResource'
  | 'classSpecialization'
  | 'classSpellcasting'
  | 'classSpellLimits'
  | 'classSpellSlot'
  | 'classStartingGold'
  | 'contains'
  | 'attackSlot'
  | 'attackSlotAlternative'
  | 'attackSlotCondition'
  | 'attackSlotFiller'
  | 'attackSlotSet'
  | 'cost'
  | 'creatureCompanionProfile'
  | 'creatureEquipmentLoadout'
  | 'creatureMountProfile'
  | 'creatureNpcProfile'
  | 'creatureSense'
  | 'duration'
  | 'durationScalingBreakpoint'
  | 'durationValue'
  | 'effect'
  | 'effectPath'
  | 'equipmentEffect'
  | 'facet'
  | 'facetBody'
  | 'facetBodyGroup'
  | 'facetCondition'
  | 'facetContext'
  | 'facetExists'
  | 'facetGroup'
  | 'feature'
  | 'featureRollDefinition'
  | 'option'
  | 'featureGrants'
  | 'featureOptionChoice'
  | 'featureOptionActionReference'
  | 'featGrant'
  | 'featGrantLevel'
  | 'featGrantProgression'
  | 'followUpSaveAttempts'
  | 'followUpSaveBranch'
  | 'followUpSaveFailedByRow'
  | 'forcedMovement'
  | 'forcedMovementCollision'
  | 'followUpSaveRepeatAttemptGate'
  | 'followUpSaveRepeatPerception'
  | 'followUpSaveRepeatRollInfluence'
  | 'followUpSaveRepeatTrigger'
  | 'healFraction'
  | 'higherLevelCheck'
  | 'attackerSize'
  | 'sizeRange'
  | 'degradeEquipmentDestroyWhen'
  | 'hitPointMaximumReductionAmountSource'
  | 'invocation'
  | 'itemCapacity'
  | 'manifestBehavior'
  | 'manifestComponent'
  | 'manifestComponentRegion'
  | 'manifestCreatureForm'
  | 'manifestCreatureFormFilter'
  | 'creatureFormFilterScaledCap'
  | 'creatureFormFilterScalingBreakpoint'
  | 'resultBlockGateChallengeRatingCap'
  | 'resultBlockGateChallengeRatingScalingBreakpoint'
  | 'manifestCamouflage'
  | 'manifestDestructionCriterion'
  | 'manifestLight'
  | 'manifestOccupantConditionImmunity'
  | 'manifestOccupantSaveBonus'
  | 'manifestProximityRule'
  | 'manifestZoneMove'
  | 'measurement'
  | 'measurementScalingBreakpoint'
  | 'damageInterceptionExcludes'
  | 'damageInterceptionSave'
  | 'damageInterceptionSaveDc'
  | 'incomingGateSuccessImmunity'
  | 'targetAbilityFloor'
  | 'modifierAttackDecoyArmorClass'
  | 'modifierAttackDecoyThreshold'
  | 'modifierGrant'
  | 'modifierGrantDomain'
  | 'modifierGrantPayload'
  | 'numericExpr'
  | 'optionalOnHit'
  | 'outcome'
  | 'outcomeBreakpoint'
  | 'outcomeBreakpointValue'
  | 'outcomeBonus'
  | 'pathChoiceOption'
  | 'pathChoiceOptionRequiredRule'
  | 'pathChosenItem'
  | 'pathLifecycle'
  | 'pathLifecycleEffectOffer'
  | 'pathLifecycleEffectOfferRange'
  | 'pathLifecycleEndTrigger'
  | 'pathLifecycleEscape'
  | 'pathLifecycleGrantedAction'
  | 'pathLifecycleHolderEnd'
  | 'pathLifecycleOnEnd'
  | 'pathLifecycleTurnAnchor'
  | 'pathLifecycleTurnEndGate'
  | 'pathFailedByTierRow'
  | 'pathHitPointTierRow'
  | 'pathRollTableRow'
  | 'perTargetLockout'
  | 'proficiencyGrant'
  | 'raceAncestry'
  | 'raceAncestryOption'
  | 'range'
  | 'slotCost'
  | 'reactionTrigger'
  | 'castModifier'
  | 'castModifierParameter'
  | 'castModifierTargets'
  | 'castModifierDamageRerolls'
  | 'resourceUse'
  | 'resultBlockGate'
  | 'scaling'
  | 'resultBlock'
  | 'rollTableRepeat'
  | 'rollTableRerollValue'
  | 'savingThrow'
  | 'sparesCreatures'
  | 'scalarReductionAmount'
  | 'senseGrant'
  | 'senseGrantLevel'
  | 'senseGrantProgression'
  | 'shape'
  | 'sizeLimit'
  | 'speed'
  | 'spellSlotCost'
  | 'spellSlotLevelBudget'
  | 'spellGrant'
  | 'spellGrantLevel'
  | 'spellGrantProgression'
  | 'spellSlotTable'
  | 'startingEquipment'
  | 'startingEquipmentCurrency'
  | 'startingEquipmentGroup'
  | 'spellCast'
  | 'featureGrantedSpellCast'
  | 'featureWeaponAttack'
  | 'startingEquipmentItem'
  | 'startingEquipmentOption'
  | 'startingEquipmentSet'
  | 'string'
  | 'summonAttack'
  | 'summonStatBlock'
  | 'targetCount'
  | 'targetRequirement'
  | 'hitPointPool'
  | 'hitPointPoolScalingBreakpoint'
  | 'targeting'
  | 'damageDieCastLevelScaling'
  | 'rolledDiceScaling'
  | 'rolledDiceScalingLevel'
  | 'damageLevelScalingEntry'
  | 'endEffectsSelector'
  | 'weight'

const facetMapIds = FACET_PLACE_CODES.map(facetPlaceMapIds)

const AUTHORING_DEFAULT_MAP_IDS: Readonly<Record<AuthoringDefaultKind, readonly string[]>> = {
  abilityScores: ['abilityScores', 'summonAbilityScores'],
  activation: ['activation', 'castingTime'],
  applyGrants: ['applyGrants'],
  summonGrants: ['summonGrants'],
  actorRelationshipModule: ['actorRelationshipModule'],
  actorRelationshipRecurrence: ['actorRelationshipRecurrence'],
  actorRelationshipRecurrenceOutcome: ['actorRelationshipRecurrenceOutcome'],
  capacity: ['capacity', 'creatureCapacity'],
  check: ['check'],
  checkChoice: ['checkChoice'],
  checkDc: ['checkDc', 'escapeDc'],
  heldEscapeDc: ['heldEscapeDc'],
  chargeLevelScaling: ['levels', 'spellSlotLevels'],
  charges: ['charges'],
  classDetail: [
    'authoredDetail',
    'backgroundDetail',
    'classDetail',
    'creatureDetail',
    'raceDetail',
    'vehicleDetail'
  ],
  classHitpoint: ['classHitpoint'],
  classMulticlass: ['classMulticlass'],
  classMulticlassRequirement: ['classMulticlassRequirement'],
  classMulticlassRequirementGroup: ['classMulticlassRequirementGroup'],
  classMulticlassRequirementGroups: ['classMulticlassRequirementGroups'],
  classPrepareLimit: ['classPrepareLimit'],
  classPrepareLimitPerLevel: ['classPrepareLimitPerLevel'],
  classResource: ['classResource'],
  classSpecialization: ['classSpecialization'],
  classSpellcasting: ['classSpellcasting'],
  classSpellLimits: ['classSpellLimits'],
  classSpellSlot: ['classSpellSlot'],
  classStartingGold: ['classStartingGold'],
  contains: ['contains'],
  cost: ['cost', 'creatureCost'],
  creatureCompanionProfile: ['creatureCompanionProfile'],
  creatureEquipmentLoadout: ['creatureEquipmentLoadout'],
  creatureMountProfile: ['creatureMountProfile'],
  creatureNpcProfile: ['creatureNpcProfile'],
  attackSlot: ['attackSlot'],
  attackSlotAlternative: ['attackSlotAlternative'],
  attackSlotCondition: ['attackSlotCondition'],
  attackSlotFiller: ['attackSlotFiller'],
  attackSlotSet: ['attackSlotSet'],
  creatureSense: ['creatureSense'],
  duration: ['duration'],
  durationScalingBreakpoint: ['durationScalingBreakpoint', 'targetCountScalingBreakpoint'],
  hitPointPool: ['hitPointPool'],
  hitPointPoolScalingBreakpoint: ['hitPointPoolScalingBreakpoint'],
  durationValue: ['durationValue'],
  effect: ['effect', 'featureEffect', 'spellEffect', 'vehicleEffect'],
  effectPath: ['effectPath', 'creatureEffectPath', 'vehicleEffectPath', 'manifestBehaviorPath'],
  equipmentEffect: ['equipmentEffect'],
  facet: ['characterFacet', ...facetMapIds.map(({ facet }) => facet)],
  facetBody: ['facetBody'],
  facetBodyGroup: ['facetBodyGroup'],
  facetCondition: [
    'characterFacetCondition',
    'facetBodyCondition',
    ...facetMapIds.map(({ condition }) => condition)
  ],
  facetContext: ['characterFacetContext', ...facetMapIds.map(({ context }) => context)],
  facetExists: ['facetExists'],
  facetGroup: ['characterFacetGroup', ...facetMapIds.map(({ group }) => group)],
  feature: ['feature', 'featureBasics', 'creatureFeature', 'vehicleFeature'],
  featureRollDefinition: ['featureRollDefinition'],
  option: ['option', 'creatureOption', 'vehicleOption'],
  featureGrants: ['featureGrants', 'creatureFeatureGrants'],
  featureOptionChoice: ['featureOptionChoice'],
  featureOptionActionReference: ['featureOptionActionReference'],
  featGrant: ['featGrant'],
  featGrantLevel: ['featGrantLevel'],
  featGrantProgression: ['featGrantProgression'],
  followUpSaveAttempts: ['followUpSaveAttempts'],
  followUpSaveBranch: ['followUpSaveBranch', 'followUpSaveFailure'],
  followUpSaveFailedByRow: ['followUpSaveFailedByRow'],
  forcedMovement: ['forcedMovement'],
  forcedMovementCollision: ['forcedMovementCollision'],
  followUpSaveRepeatAttemptGate: ['followUpSaveRepeatAttemptGate'],
  followUpSaveRepeatPerception: ['followUpSaveRepeatPerception'],
  followUpSaveRepeatRollInfluence: ['followUpSaveRepeatRollInfluence'],
  followUpSaveRepeatTrigger: ['followUpSaveRepeatTrigger'],
  healFraction: ['healFraction'],
  higherLevelCheck: ['higherLevelCheck'],
  attackerSize: ['attackerSize'],
  sizeRange: ['sizeRange'],
  degradeEquipmentDestroyWhen: ['degradeEquipmentDestroyWhen'],
  hitPointMaximumReductionAmountSource: ['hitPointMaximumReductionAmountSource'],
  invocation: ['invocation', 'spellInvocation'],
  itemCapacity: ['itemCapacity'],
  manifestBehavior: ['manifestBehavior'],
  manifestComponent: ['manifestComponent'],
  manifestComponentRegion: ['manifestComponentRegion'],
  manifestCreatureForm: ['manifestCreatureForm'],
  manifestCreatureFormFilter: ['manifestCreatureFormFilter'],
  creatureFormFilterScaledCap: ['creatureFormFilterScaledCap'],
  creatureFormFilterScalingBreakpoint: ['creatureFormFilterScalingBreakpoint'],
  resultBlockGateChallengeRatingCap: ['resultBlockGateChallengeRatingCap'],
  resultBlockGateChallengeRatingScalingBreakpoint: [
    'resultBlockGateChallengeRatingScalingBreakpoint'
  ],
  manifestCamouflage: ['manifestCamouflage'],
  manifestDestructionCriterion: ['manifestDestructionCriterion'],
  manifestLight: ['manifestLight'],
  manifestOccupantConditionImmunity: ['manifestOccupantConditionImmunity'],
  manifestOccupantSaveBonus: ['manifestOccupantSaveBonus'],
  manifestProximityRule: ['manifestProximityRule'],
  manifestZoneMove: ['manifestZoneMove'],
  measurement: ['measurement', 'shapeMeasurement'],
  measurementScalingBreakpoint: ['rangeScalingBreakpoint', 'shapeMeasurementScalingBreakpoint'],
  damageInterceptionExcludes: ['damageInterceptionExcludes'],
  damageInterceptionSave: ['damageInterceptionSave'],
  damageInterceptionSaveDc: ['damageInterceptionSaveDc'],
  incomingGateSuccessImmunity: ['incomingGateSuccessImmunity'],
  targetAbilityFloor: ['targetAbilityFloor'],
  modifierAttackDecoyArmorClass: ['modifierAttackDecoyArmorClass'],
  modifierAttackDecoyThreshold: ['modifierAttackDecoyThreshold'],
  modifierGrant: ['modifierGrant'],
  modifierGrantDomain: ['modifierGrantDomain'],
  modifierGrantPayload: ['modifierGrantPayload'],
  numericExpr: ['numericAtom', 'numericExpr'],
  optionalOnHit: ['optionalOnHit'],
  outcome: ['failedSaveOutcome', 'nonManifestOutcome', 'outcome'],
  outcomeBreakpoint: ['outcomeBreakpoint'],
  outcomeBreakpointValue: ['outcomeBreakpointValue'],
  outcomeBonus: OUTCOME_BONUS_PLACE_CODES.map(outcomeBonusMapId),
  pathChoiceOption: ['choiceOption', 'nonManifestChoiceOption'],
  pathChoiceOptionRequiredRule: ['choiceOptionRequiredRule'],
  pathChosenItem: ['pathChosenItem'],
  pathLifecycle: ['pathLifecycle'],
  pathLifecycleEffectOffer: ['pathLifecycleEffectOffer'],
  pathLifecycleEffectOfferRange: ['pathLifecycleEffectOfferRange'],
  pathLifecycleEndTrigger: ['pathLifecycleEndTrigger'],
  pathLifecycleEscape: ['pathLifecycleEscape'],
  pathLifecycleGrantedAction: ['pathLifecycleGrantedAction'],
  pathLifecycleHolderEnd: ['pathLifecycleHolderEnd'],
  pathLifecycleOnEnd: ['pathLifecycleOnEnd'],
  pathLifecycleTurnAnchor: ['pathLifecycleTurnAnchor'],
  pathLifecycleTurnEndGate: ['pathLifecycleTurnEndGate'],
  pathFailedByTierRow: ['failedByTierRow'],
  pathHitPointTierRow: ['hitPointTierRow', 'nonManifestHitPointTierRow'],
  pathRollTableRow: ['rollTableRow', 'nonManifestRollTableRow'],
  perTargetLockout: ['perTargetLockout'],
  proficiencyGrant: ['proficiencyGrant'],
  raceAncestry: ['raceAncestry'],
  raceAncestryOption: ['raceAncestryOption'],
  range: ['range', 'senseRange'],
  slotCost: ['slotCost'],
  reactionTrigger: ['reactionTrigger'],
  castModifier: ['castModifier'],
  castModifierParameter: ['castModifierParameter'],
  castModifierTargets: ['castModifierTargets'],
  castModifierDamageRerolls: ['castModifierDamageRerolls'],
  resourceUse: ['resourceUse'],
  resultBlockGate: ['resultBlockGate'],
  scaling: [
    'durationScaling',
    'rangeScaling',
    'shapeMeasurementScaling',
    'targetCountScaling',
    'hitPointPoolScaling',
    'creatureFormFilterScaling',
    'resultBlockGateChallengeRatingScaling'
  ],
  resultBlock: ['nonManifestResultBlock', 'resultBlock'],
  rollTableRepeat: ['rollTableRepeat'],
  rollTableRerollValue: ['rollTableRerollValue'],
  savingThrow: ['savingThrow'],
  sparesCreatures: ['sparesCreatures'],
  scalarReductionAmount: ['scalarReductionAmount'],
  senseGrant: ['senseGrant'],
  senseGrantLevel: ['senseGrantLevel'],
  senseGrantProgression: ['senseGrantProgression'],
  shape: ['shape'],
  sizeLimit: ['sizeLimit'],
  speed: ['speed'],
  spellSlotCost: ['spellSlotCost'],
  spellSlotLevelBudget: ['spellSlotLevelBudget'],
  spellGrant: ['spellGrant'],
  spellGrantLevel: ['spellGrantLevel'],
  spellGrantProgression: ['spellGrantProgression'],
  spellSlotTable: ['spellSlotTable'],
  startingEquipment: ['startingEquipment'],
  startingEquipmentCurrency: ['startingEquipmentCurrency'],
  startingEquipmentGroup: ['startingEquipmentGroup'],
  spellCast: ['spellCast'],
  featureGrantedSpellCast: ['featureGrantedSpellCast'],
  featureWeaponAttack: ['featureWeaponAttack'],
  startingEquipmentItem: ['startingEquipmentItem'],
  startingEquipmentOption: ['startingEquipmentOption'],
  startingEquipmentSet: ['startingEquipmentSet'],
  string: ['effectId', 'vehicleString', 'string', 'logisticsNote', 'regionalEffect', 'tag'],
  summonAttack: ['summonAttack'],
  summonStatBlock: ['summonStatBlock'],
  targetCount: ['targetCount'],
  targetRequirement: ['targetRequirement'],
  targeting: ['targeting'],
  damageDieCastLevelScaling: ['damageDieCastLevelScaling'],
  rolledDiceScaling: ['rolledDiceScaling'],
  rolledDiceScalingLevel: ['rolledDiceScalingLevel'],
  damageLevelScalingEntry: ['damageLevelScalingEntry'],
  endEffectsSelector: ['endEffectsSelector'],
  weight: ['weight']
}

const defaultKindByMapId = Object.entries(AUTHORING_DEFAULT_MAP_IDS).reduce<
  Record<string, AuthoringDefaultKind>
>((result, [kind, mapIds]) => {
  for (const mapId of mapIds) {
    result[mapId] = kind as AuthoringDefaultKind
  }

  return result
}, {})

export function getAuthoringDefaultKind(mapId: string): AuthoringDefaultKind {
  const kind = defaultKindByMapId[mapId]
  if (kind === undefined) {
    throw new Error(`No authoring default factory is registered for child map: ${mapId}`)
  }
  return kind
}

const soleSubjectByFacetMapId = new Map<string, NodeSubjectCode>([
  ['characterFacet', 'CHARACTER'],
  ['characterFacetGroup', 'CHARACTER'],
  ['characterFacetContext', 'CHARACTER'],
  ...FACET_PLACE_CODES.flatMap((place): [string, NodeSubjectCode][] => {
    const [subject, ...others] = facetPlaceSubjects(place)
    const { facet, group, context } = facetPlaceMapIds(place)
    return others.length === 0 ? [facet, group, context].map((mapId) => [mapId, subject]) : []
  })
])

/**
 * The subject a new facet context starts with: the only one its place offers, or none. The place is
 * named by the context's map or by the facet or group map that holds it.
 */
export function getSoleFacetSubject(facetMapId: string): NodeSubjectCode | undefined {
  return soleSubjectByFacetMapId.get(facetMapId)
}

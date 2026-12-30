import type { NodeMapBuilder } from '#utils'
import { EFFECT_FIELD_SECTIONS } from './effectFieldSections.js'

/**
 * The groups of an outcome's optional fields. The fields that say what the outcome does (its
 * conditions, damage type, distance, grants, forms and so on) are left out, so they stay under details.
 */
const OUTCOME_SECTION_NODES = {
  amount: ['amountKind', 'damageMultiplier', 'multiplier', 'bonuses'],
  reach: [
    'applicationTargetKind',
    'applicationCount',
    'maximumTargetSize',
    'excludesFormlessTargets',
    'endEffectsOriginCreatureTypeIds',
    'qualifyingDamageTypeIds',
    'anyDistance',
    'crossesPlanes',
    'samePlaneOnly',
    'destinationMustBeSeenOrTouched',
    'requiresSharedLanguage',
    'requiresInanimatePlant'
  ],
  ending: [
    'duration',
    'temporary',
    'onDurationComplete',
    'endsWithOutcomeId',
    'actorRelationshipRecurrence',
    'turnTiming',
    'keepsTurn',
    'turnsHostileOnRelease',
    'followUpSaveRepeatRollInfluence',
    'followUpSaveRepeatAttemptGate',
    'followUpSaveRepeatTriggers',
    'repeatTiming',
    'repeatable'
  ],
  special: [
    'followUpSaveFailureMarginRider',
    'actorRelationshipAppliesWhen',
    'usesTriggeringWeaponDamageType',
    'recordsSource',
    'fleesSource',
    'endEffectsLevelCheck',
    'healSplitKind',
    'healSplitCeiling',
    'bindsChosenItem',
    'unlessChosenItemReleased',
    'creatureTypeIds',
    'cannotAttack',
    'formFilter',
    'excessDamageCarriesOver',
    'retainedAbilityDefinitionIds',
    'retainsProficiencies',
    'collision',
    'skillId',
    'toolEquipmentId',
    'requiresZeroHitPoints',
    'degradeSubject',
    'degradeNonmagical',
    'degradeMaterials',
    'componentsMustResolveInOrder',
    'camouflage',
    'move',
    'destructionMustResolveInOrder',
    'destroyedComponentsRemainDestroyed',
    'placementMustBeUnoccupied',
    'invalidPlacementConsumesInvocation',
    'designatedCreatureImmunity',
    'light',
    'hollow',
    'wallThickness',
    'spreadsAroundCorners',
    'obscurementKind',
    'properties',
    'proximityRule',
    'destructionCriteria',
    'suppressionImmunities'
  ]
} as const

const { details, amount, reach, ending, special } = EFFECT_FIELD_SECTIONS

/** Which group each optional field of the effect path's maps sits in; the rest stay under details. */
export const PathSections = {
  outcome: <L extends object>(map: NodeMapBuilder<L>) =>
    map
      .sectionRest(details)
      .inSection(amount, OUTCOME_SECTION_NODES.amount)
      .inSection(reach, OUTCOME_SECTION_NODES.reach)
      .inSection(ending, OUTCOME_SECTION_NODES.ending)
      .inSection(special, OUTCOME_SECTION_NODES.special),
  followUpSaveBranch: <L extends object>(map: NodeMapBuilder<L>) =>
    map.sectionRest(details).inSection(ending, ['endCurrent']).inSection(special, ['gate']),
  resultBlock: <L extends object>(map: NodeMapBuilder<L>) =>
    map
      .sectionRest(details)
      .inSection(ending, ['duration', 'lifecycle'])
      .inSection(special, ['gate', 'failureMarginRider', 'suppressedByDamageTypeIds']),
  choiceOption: <L extends object>(map: NodeMapBuilder<L>) =>
    map
      .sectionRest(details)
      .inSection(special, ['initiatorCheckInfluence', 'requiresOptionalRule']),
  path: <L extends object>(map: NodeMapBuilder<L>) =>
    map
      .sectionRest(details)
      .inSection(reach, ['rangeOverride', 'targetingOverride'])
      .inSection(special, ['groupType', 'restrictions', 'usage'])
}

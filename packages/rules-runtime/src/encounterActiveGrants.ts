import { v5 as uuidv5 } from 'uuid'
import { innateConditionIds } from './encounterInnateConditions.js'
import type {
  CharacterGrantFoldModifier,
  CharacterGrantFoldOutput,
  GrantSourceQualifier
} from '@artificer-toolkit/schema/api/characterGrantFoldRules'
import {
  incomingDamagePayloadDtoSchema,
  type IncomingDamageProfileDto
} from '@artificer-toolkit/schema/grants/modifier'
import type { ActiveRuleEffectRecord } from '@artificer-toolkit/schema/projections/activeRuleEffectPersistence'
import type { D20AddedDieDto } from '@artificer-toolkit/schema/shared/d20AddedDice'
import { attackDomainCodeSchema } from '@artificer-toolkit/schema/shared/enums'
import { speedDtoSchema, type SpeedDto } from '@artificer-toolkit/schema/shared/speed'
import { createCharacterMechanicSourceKey } from '@artificer-toolkit/shared/character'
import {
  feetInLengthUnit,
  NO_HELD_CONDITIONS,
  modifierHeldTargetApplies,
  modifierRollInfluence,
  type AttackDomainCode,
  type AttackOccasionCode,
  type ValueDomainCode
} from '@artificer-toolkit/shared/core'
import { rollModeContributorSourceOfMechanicSource } from '@artificer-toolkit/shared/rules'

import {
  activeAttackRollDice,
  activeFixedGrantTotal,
  activeGlobalAmounts,
  activeAfterRollSavingThrowDice,
  activeSavingThrowDice,
  activeSpeedGrantFeet,
  countingModifierGrants,
  listActiveEffectGrants,
  record
} from './character/activeEffectGrantTotals.js'
import {
  foldedGrant,
  foldGrantedDefenses,
  immuneConditionTypeIds,
  isDamageDefenseDomain,
  type DamageDefense,
  type HeldGrant,
  type SourceDamageDefense
} from './grantedDefenses.js'
import {
  hasHolderStateRestriction,
  hasSourceRestriction,
  holderStateRestrictionsHold,
  holderStateSourceQualifier,
  sourceQualifierAdmits,
  type EncounterHolderState,
  type GrantSource,
  type ModifierRestrictions
} from './grantRestrictions.js'
import type { EffectActionCapabilityDescriptor } from './characterActionCapabilityDiscovery.js'
import { snapshotAbilityScores } from './encounterActorState.js'
import { snapshotCreatureEquipmentItems } from './encounterCreatureEquipmentSources.js'
import {
  effectEventScope,
  isInEffectEventScope,
  type EffectEventScope
} from './events/encounterEventHooks.js'
import {
  mergeCanonicalD20Contributors,
  type EncounterRelationshipD20Contributor
} from './encounterRelationshipActionFacts.js'
import { lengthInUnit, speedAfterFractions, widestLengthByKey } from './modifierLength.js'
import {
  attackProfileCapabilityRegistry,
  modifierScopeCapabilityRegistry
} from './platformEncounterPolicy.js'
import {
  abilityScoreCapabilityRegistry,
  actionEconomyCapabilityRegistry,
  rollModeCapabilityRegistry
} from './platformPolicyModules.js'

// Namespaces the per-instance identity of an active grant's suppression contribution.
const grantSuppressionNamespace = '5b0c4e0a-7a52-4d2b-9a0e-3c1f6d8b2e47'

/**
 * The capabilities a holder's active grants switch off: an `ACTION_COUNT`, `BONUS_ACTION_COUNT` or
 * `REACTION_COUNT` `SET_VALUE 0` grant (Shocking Grasp's "can't take reactions", Haste's lethargy)
 * suppresses that allowance, so the holder is offered none of that kind while the grant lasts (D99).
 * A suppression is keyed by the grant instance, the active effect and its authored grant, because
 * several effects of one authored grant (or a grant id that is no UUID) would otherwise collide in
 * the availability resolver.
 */
export function encounterActiveGrantCapabilitySuppressions(
  gameSystemId: string,
  effects: readonly Pick<ActiveRuleEffectRecord, 'id' | 'definition'>[]
) {
  const { allowanceDefinitionIdByCountDomain } =
    actionEconomyCapabilityRegistry.require(gameSystemId)
  return listActiveEffectGrants(effects).flatMap(({ effectId, modifiers }) =>
    modifiers.flatMap((modifier) => {
      const allowanceId = allowanceDefinitionIdByCountDomain[modifier.valueDomainCode]
      return allowanceId !== undefined &&
        modifier.modifierKind === 'SET_VALUE' &&
        modifier.payload !== undefined &&
        'amount' in modifier.payload &&
        modifier.payload.amount === 0
        ? [
            {
              activeEffectId: effectId,
              contributionId: uuidv5(`${effectId}:${modifier.grantId}`, grantSuppressionNamespace),
              capabilityDefinitionIds: [allowanceId]
            }
          ]
        : []
    })
  )
}

/** The d20 contributor an active effect's advantage or disadvantage grant adds for its holder. */
function activeGrantContributor(
  effectId: string,
  holderActorId: string,
  grantId: string,
  influence: EncounterRelationshipD20Contributor['influence']
): EncounterRelationshipD20Contributor {
  return {
    sourceId: createCharacterMechanicSourceKey({ kind: 'ACTIVE_EFFECT', activeEffectId: effectId }),
    grantId,
    domainKey: `active-grant:${holderActorId}`,
    influence,
    source: { kind: 'ACTIVE_EFFECT', id: effectId, holderActorId }
  }
}

/** The authored Effects active on a holder that bind one of its items, sorted. */
export function itemBindingEffectIds(
  effects: readonly ActiveRuleEffectRecord[],
  itemInstanceId: string
): string[] {
  return [
    ...new Set(
      listActiveEffectGrants(effects).flatMap(({ authoredEffectId, boundItem }) =>
        boundItem?.itemInstanceId === itemInstanceId ? [authoredEffectId] : []
      )
    )
  ].sort()
}

/**
 * Folds a Creature holder's active saving-throw advantage and disadvantage grants into its save
 * rows. A grant scoped to a condition (Antitoxin against poison) adds a condition-scoped row beside
 * the base ones, so a save against that condition reads it. A grant scoped to no condition or rule
 * (Weakening Breath's Strength saves) joins every row of its ability. Each row's modifier takes the
 * flat bonuses and penalties its Active Effects give that ability's saves (Warding Bond's +1), from
 * the Creature's `abilityScores` by ability code. A Character folds the same grants through its
 * own policy instead.
 */
export function withCreatureActiveGrantSaves(
  gameSystemId: string,
  unadjustedSavingThrowDefinitions: readonly unknown[],
  holderActorId: string,
  effects: readonly ActiveRuleEffectRecord[],
  featureModifiers: CharacterGrantFoldOutput['modifiers'],
  abilityScores: Readonly<Record<string, number>>
): unknown[] {
  const scoped = new Map<
    string,
    {
      abilityDefinitionId: string
      conditionTypeId: string
      contributors: EncounterRelationshipD20Contributor[]
    }
  >()
  const plain = new Map<string, EncounterRelationshipD20Contributor[]>()
  const { abilityDefinitionIdByCode } = abilityScoreCapabilityRegistry.require(gameSystemId)
  const scope = modifierScopeCapabilityRegistry.require(gameSystemId)
  const activeBonuses = scope.creatureActiveBonuses({ abilityScores, effects })
  const savingThrowDefinitions = unadjustedSavingThrowDefinitions.map((definition) => {
    const row = record(definition)
    const abilityCode = Object.keys(abilityDefinitionIdByCode).find(
      (code) => abilityDefinitionIdByCode[code] === row?.abilityDefinitionId
    )
    const modifier = row?.modifier
    if (abilityCode === undefined || typeof modifier !== 'number') return definition
    const bonus = activeBonuses.savingThrow(abilityCode)
    return bonus === 0 ? definition : { ...row, modifier: modifier + bonus }
  })
  const grants = [
    ...listActiveEffectGrants(effects).flatMap(({ effectId, modifiers }) =>
      modifiers.map((modifier) => ({
        modifier,
        restrictions: modifier.restrictions,
        contributor: (influence: EncounterRelationshipD20Contributor['influence']) =>
          activeGrantContributor(effectId, holderActorId, modifier.grantId, influence)
      }))
    ),
    ...featureModifiers.map((modifier) => ({
      modifier,
      restrictions: modifier.deferredRequirements,
      contributor: (influence: EncounterRelationshipD20Contributor['influence']) => ({
        sourceId: modifier.sourceId,
        grantId: modifier.grantId,
        domainKey: modifier.domainKey,
        influence,
        source: rollModeContributorSourceOfMechanicSource(modifier.source, holderActorId)
      })
    }))
  ]
  for (const { modifier, restrictions, contributor: contributorOf } of grants) {
    const { domain } = modifier
    const abilityDefinitionId = abilityDefinitionIdByCode[String(domain.ability)]
    const { conditionTypeId } = domain
    const influence = modifierRollInfluence(modifier)
    if (
      influence === null ||
      modifier.valueDomainCode !== 'SAVING_THROW_MODIFIER' ||
      abilityDefinitionId === undefined ||
      modifier.scope !== 'GLOBAL'
    )
      continue
    // A grant that holds only against some sources (Magic Resistance) is decided per save.
    if (hasSourceRestriction(restrictions)) continue
    const contributor = contributorOf(influence)
    if (conditionTypeId !== undefined) {
      const key = `${abilityDefinitionId}:${conditionTypeId}`
      const entry = scoped.get(key) ?? { abilityDefinitionId, conditionTypeId, contributors: [] }
      entry.contributors.push(contributor)
      scoped.set(key, entry)
    } else if (
      domain.ruleDefinitionId === undefined &&
      !hasHolderStateRestriction(restrictions) &&
      !scope.saveRequiresSourceSight(modifier)
    ) {
      plain.set(abilityDefinitionId, [...(plain.get(abilityDefinitionId) ?? []), contributor])
    }
  }
  const rows = [
    ...savingThrowDefinitions,
    ...[...scoped.values()].flatMap(({ abilityDefinitionId, conditionTypeId, contributors }) => {
      const base = savingThrowDefinitions.find((definition) => {
        const row = record(definition)
        return (
          row?.abilityDefinitionId === abilityDefinitionId &&
          row.conditionTypeId === undefined &&
          row.ruleDefinitionId === undefined
        )
      })
      const row = record(base)
      if (!row || typeof row.modifier !== 'number' || !Array.isArray(row.contributors)) return []
      return [
        {
          abilityDefinitionId,
          conditionTypeId,
          modifier: row.modifier,
          ...mergedRollContributors(
            gameSystemId,
            row.contributors as EncounterRelationshipD20Contributor[],
            contributors
          )
        }
      ]
    })
  ]
  return plain.size === 0 ? rows : withSaveRowContributors(gameSystemId, rows, plain)
}

/**
 * Whether a restriction on a grant's source waits for the holder's state to be read. A damage
 * defense's does not: its source is decided where the damage is dealt.
 */
const readsSourceWithHolderState = (
  modifier: Pick<CharacterGrantFoldModifier, 'valueDomainCode'>,
  restrictions: ModifierRestrictions
): boolean => !isDamageDefenseDomain(modifier.valueDomainCode) && hasSourceRestriction(restrictions)

/** Whether the holder carries an `ATTACKS_AGAINST` grant or a holder-state-restricted one. */
export function hasEncounterDefensiveGrants(
  effects: readonly Pick<ActiveRuleEffectRecord, 'id' | 'definition'>[]
): boolean {
  return listActiveEffectGrants(effects).some(({ modifiers }) =>
    modifiers.some(
      (modifier) =>
        modifier.valueDomainCode === 'ATTACKS_AGAINST' ||
        hasHolderStateRestriction(modifier.restrictions) ||
        readsSourceWithHolderState(modifier, modifier.restrictions)
    )
  )
}

/**
 * Whether an active grant switches on a flag domain (`ENABLE`): Disengage's
 * `OPPORTUNITY_ATTACK_IMMUNITY` makes the holder's movement provoke no opportunity attacks, a
 * System's maintenance `barringDomain` bars the holder from holding its maintained effects, and
 * `ACTION_BONUS_ACTION_EXCLUSIVITY` lets it take an Action or a Bonus Action on a turn, not both, and
 * `HEALING_RECEIVED` makes every die of healing the holder receives take its maximum.
 */
export function encounterGrantsEnabledDomain(
  effects: readonly Pick<ActiveRuleEffectRecord, 'id' | 'definition'>[],
  domain: ValueDomainCode
): boolean {
  return listActiveEffectGrants(effects).some(({ modifiers }) =>
    modifiers.some(
      (modifier) => modifier.valueDomainCode === domain && modifier.modifierKind === 'ENABLE'
    )
  )
}

/**
 * Whether the holder's active effects let this reactor make an opportunity reaction against it
 * without its reaction (`FREE_OPPORTUNITY_REACTION`), on the reactors and turns each effect's event
 * scope admits: only the source of an effect limited to its source (a Mark), anyone otherwise.
 */
export function encounterGrantsFreeOpportunityReaction(input: {
  holderActorId: string
  effects: readonly Pick<ActiveRuleEffectRecord, 'id' | 'definition' | 'lifecycle'>[]
  reactorActorId: string
  turnActorId: string | null
}): boolean {
  return input.effects.some((effect) => {
    const scope = effectEventScope(effect, input.holderActorId)
    return (
      scope !== null &&
      isInEffectEventScope(scope, {
        actorId: input.reactorActorId,
        turnActorId: input.turnActorId
      }) &&
      encounterGrantsEnabledDomain([effect], 'FREE_OPPORTUNITY_REACTION')
    )
  })
}

/**
 * What a holder's amount bonuses read; null where the holder has no such value (a Creature has no
 * class levels or proficiency bonus in its facts), and such a bonus adds nothing.
 */
export type IncomingDamageHolder = {
  abilityModifier(ability: string): number | null
  proficiencyBonus: number | null
  classLevel(classId: string): number | null
}

/**
 * How a holder takes damage, from its held modifiers (a Character's fold, or a Creature's features
 * and active grants): any `INCOMING_DAMAGE` `HALVE` halves each damage application, each
 * `SAVE_FOR_HALF` replaces what a save-for-half effect deals it on a save of its abilities, and each
 * `REDUCE` takes its die plus its bonuses, resolved for the holder now, from an attack's damage.
 */
export function incomingDamageProfile(
  modifiers: readonly {
    modifierKind: string
    valueDomainCode: string
    payload?: object | undefined
  }[],
  holder: IncomingDamageHolder
): IncomingDamageProfileDto {
  const payloads = modifiers
    .filter(
      ({ modifierKind, valueDomainCode }) =>
        modifierKind === 'ENABLE' && valueDomainCode === 'INCOMING_DAMAGE'
    )
    .map(({ payload }) => incomingDamagePayloadDtoSchema.parse(payload))
  return {
    halved: payloads.some(({ incomingDamageKind }) => incomingDamageKind === 'HALVE'),
    saveForHalf: payloads.flatMap((payload) =>
      payload.incomingDamageKind === 'SAVE_FOR_HALF' ? [payload] : []
    ),
    reductions: payloads.flatMap((payload) => {
      if (payload.incomingDamageKind !== 'REDUCE') return []
      const flat = payload.bonuses.reduce((sum, bonus) => {
        const value =
          bonus.bonusKind === 'ABILITY_BONUS'
            ? holder.abilityModifier(bonus.ability)
            : bonus.bonusKind === 'CLASS_LEVEL'
              ? holder.classLevel(bonus.classId)
              : holder.proficiencyBonus
        if (value === null) return sum
        const scaled = value * (bonus.multiplier ?? 1)
        return sum + Math.min(bonus.max ?? scaled, Math.max(bonus.min ?? scaled, scaled))
      }, 0)
      const { count, faces } = payload
      return [
        {
          die: count === undefined || faces === undefined ? null : { count, faces },
          flat: Math.max(0, Math.floor(flat))
        }
      ]
    })
  }
}

/** An `ATTACKS_AGAINST` grant the target holds, for attacks of one attack domain against it. */
export type EncounterAttackAgainstContributor = {
  attackDomain: AttackDomainCode
  /** Holds only while the holder can see the attacker (D100). */
  requiresHolderSeesAttacker: boolean
  /** System Senses through which an attacker that sees the holder is unaffected. */
  exemptAttackerSenseDefinitionIds: readonly string[]
  /** Holds only for attacks made on this occasion (an opportunity attack); absent for every attack. */
  attackOccasion?: AttackOccasionCode
  /** The attackers, and the turn, the grant's effect admits; a feature's grant admits every one. */
  eventScope: EffectEventScope
  /** The attacker types the grant admits (Protection from Evil and Good); empty: every attacker. */
  sourceQualifier: GrantSourceQualifier
  /** The influence the grant gives, or null when it suppresses one instead (Elusive). */
  contributor: EncounterRelationshipD20Contributor | null
  /** The System roll-influence code the grant takes from the attack, whatever its source. */
  suppressedInfluence: string | null
}

type AttacksAgainstModifier = Pick<
  CharacterGrantFoldModifier,
  'valueDomainCode' | 'modifierKind' | 'domain' | 'payload'
>

/** The grant's part of an attacks-against entry, or null when it is no `ATTACKS_AGAINST` grant. */
function attacksAgainstEntry(
  modifier: AttacksAgainstModifier,
  contributor: (
    influence: EncounterRelationshipD20Contributor['influence']
  ) => EncounterRelationshipD20Contributor
): Omit<EncounterAttackAgainstContributor, 'eventScope' | 'sourceQualifier'> | null {
  const { attackDomain, requiresHolderSeesAttacker, exemptAttackerSenseDefinitionIds } =
    modifier.domain
  const influence = modifierRollInfluence(modifier)
  const suppressedInfluence = modifierRollInfluence(modifier, 'SUPPRESS_ROLL_INFLUENCE')
  if (
    modifier.valueDomainCode !== 'ATTACKS_AGAINST' ||
    attackDomain === undefined ||
    (influence === null && suppressedInfluence === null)
  )
    return null
  return {
    attackDomain,
    requiresHolderSeesAttacker: requiresHolderSeesAttacker === true,
    exemptAttackerSenseDefinitionIds: exemptAttackerSenseDefinitionIds ?? [],
    ...(modifier.domain.attackOccasion && { attackOccasion: modifier.domain.attackOccasion }),
    contributor: influence === null ? null : contributor(influence),
    suppressedInfluence
  }
}

/** A Character feature's grants admit every attacker, on every turn. */
const EVERY_EVENT: EffectEventScope = { actorId: null, turnActorId: null }

/**
 * The `ATTACKS_AGAINST` grants a holder's active effects and, for a Character, its own features
 * (Elusive) apply to attack rolls made against it, for the grants whose holder-state restrictions
 * hold now. The Character fold also carries its active effects' grants; those are read from the
 * effects, which scope them to their attackers and turns.
 */
export function encounterAttackAgainstContributors(input: {
  holderActorId: string
  effects: readonly Pick<ActiveRuleEffectRecord, 'id' | 'definition' | 'lifecycle'>[]
  grantFold: Pick<CharacterGrantFoldOutput, 'modifiers' | 'modifierGroups'> | null
  holderState: EncounterHolderState
}): EncounterAttackAgainstContributor[] {
  const { holderActorId, effects, grantFold, holderState } = input
  const fromFeatures = (grantFold?.modifierGroups ?? []).flatMap(({ contributions }) =>
    contributions.flatMap(({ acceptedModifierIndex, grantId }) => {
      const modifier = grantFold!.modifiers[acceptedModifierIndex]!
      const sourceQualifier =
        modifier.source.kind === 'ACTIVE_EFFECT'
          ? null
          : holderStateSourceQualifier(modifier.deferredRequirements, holderState)
      const entry =
        sourceQualifier === null
          ? null
          : attacksAgainstEntry(modifier, (influence) => ({
              sourceId: modifier.sourceId,
              grantId,
              domainKey: modifier.domainKey,
              influence,
              source: rollModeContributorSourceOfMechanicSource(modifier.source, holderActorId)
            }))
      return entry && sourceQualifier
        ? [{ ...entry, eventScope: EVERY_EVENT, sourceQualifier }]
        : []
    })
  )
  const fromEffects = listActiveEffectGrants(effects).flatMap(({ effectId, modifiers }) => {
    const effect = effects.find(({ id }) => id === effectId)
    const eventScope = effect ? effectEventScope(effect, holderActorId) : null
    if (eventScope === null) return []
    return modifiers.flatMap((modifier) => {
      const sourceQualifier =
        modifier.scope === 'GLOBAL'
          ? holderStateSourceQualifier(modifier.restrictions, holderState)
          : null
      const entry =
        sourceQualifier === null
          ? null
          : attacksAgainstEntry(modifier, (influence) =>
              activeGrantContributor(effectId, holderActorId, modifier.grantId, influence)
            )
      return entry && sourceQualifier ? [{ ...entry, eventScope, sourceQualifier }] : []
    })
  })
  return [...fromFeatures, ...fromEffects]
}

/** A Character feature's skill-check advantage or disadvantage that holds only by holder state. */
function featureHolderStateSkillGrants(
  grantFold: Pick<CharacterGrantFoldOutput, 'modifiers' | 'modifierGroups'> | null
) {
  return (grantFold?.modifierGroups ?? []).flatMap(({ contributions }) =>
    contributions.flatMap(({ acceptedModifierIndex, grantId }) => {
      const modifier = grantFold!.modifiers[acceptedModifierIndex]!
      const influence = modifierRollInfluence(modifier)
      return modifier.valueDomainCode === 'SKILL_MODIFIER' &&
        influence !== null &&
        modifier.scope === 'GLOBAL' &&
        modifier.source.kind !== 'ACTIVE_EFFECT' &&
        hasHolderStateRestriction(modifier.deferredRequirements)
        ? [{ modifier, grantId, influence }]
        : []
    })
  )
}

/** Whether a Character's own features carry a skill-check grant its holder state decides (Supreme Sneak). */
export function hasFeatureHolderStateSkillGrants(
  grantFold: Pick<CharacterGrantFoldOutput, 'modifiers' | 'modifierGroups'> | null
): boolean {
  return featureHolderStateSkillGrants(grantFold).length > 0
}

/**
 * The advantage and disadvantage contributors a Character's features give a skill check while
 * their holder-state restrictions hold now (Supreme Sneak's half-speed movement). The Character
 * fold fails those grants closed, so this is their only path. `skillAliases` are the ids the
 * check's skill is granted under.
 */
export function encounterFeatureSkillCheckContributors(input: {
  holderActorId: string
  grantFold: Pick<CharacterGrantFoldOutput, 'modifiers' | 'modifierGroups'> | null
  holderState: EncounterHolderState
  skillAliases: readonly string[]
}): EncounterRelationshipD20Contributor[] {
  return featureHolderStateSkillGrants(input.grantFold).flatMap(
    ({ modifier, grantId, influence }) =>
      input.skillAliases.includes(String(modifier.domain.skillId)) &&
      holderStateRestrictionsHold(modifier.deferredRequirements, input.holderState)
        ? [
            {
              sourceId: modifier.sourceId,
              grantId,
              domainKey: modifier.domainKey,
              influence,
              source: rollModeContributorSourceOfMechanicSource(
                modifier.source,
                input.holderActorId
              )
            }
          ]
        : []
  )
}

/** A holder's restricted condition immunity: against the sources its qualifier admits (all when empty). */
export type EncounterSourceConditionImmunity = {
  conditionTypeId: string
  sourceQualifier: GrantSourceQualifier
}

/**
 * The condition immunities a holder's active effects and own features (a Character's folded
 * features, a Creature's feature modifiers) give only against some sources (Protection from Evil
 * and Good, Purity of Spirit, Fey Ancestry's magical sleep) or only in some holder state (Mindless
 * Rage while raging), whose holder restrictions hold now. Unqualified immunities fold as plain ones.
 */
export function encounterSourceConditionImmunities(input: {
  effects: readonly Pick<ActiveRuleEffectRecord, 'id' | 'definition'>[]
  grantFold: Pick<CharacterGrantFoldOutput, 'modifiers'> | null
  holderState: EncounterHolderState
}): EncounterSourceConditionImmunity[] {
  const grants = [
    ...listActiveEffectGrants(input.effects).flatMap(({ modifiers }) =>
      modifiers.flatMap((modifier) =>
        modifier.scope === 'GLOBAL' ? [{ modifier, restrictions: modifier.restrictions }] : []
      )
    ),
    ...(input.grantFold?.modifiers ?? []).flatMap((modifier) =>
      modifier.source.kind === 'ACTIVE_EFFECT'
        ? []
        : [{ modifier, restrictions: modifier.deferredRequirements }]
    )
  ]
  return grants.flatMap(({ modifier, restrictions }) => {
    const conditionTypeIds = immuneConditionTypeIds(modifier)
    if (
      conditionTypeIds.length === 0 ||
      modifier.modifierKind !== 'ADD_OPTION' ||
      !(hasSourceRestriction(restrictions) || hasHolderStateRestriction(restrictions))
    )
      return []
    const sourceQualifier = holderStateSourceQualifier(restrictions, input.holderState)
    return sourceQualifier
      ? conditionTypeIds.map((conditionTypeId) => ({ conditionTypeId, sourceQualifier }))
      : []
  })
}

/**
 * An effect's source with the traits its System gives every effect of a spell cast when
 * `spellCastSystemId` names the System of the spell it comes from. Condition immunities and saves
 * against a source both read it, so a source trait has one home.
 */
function sourceWithSpellCastTraits(source: GrantSource, spellCastSystemId: string | null) {
  return spellCastSystemId === null
    ? source
    : {
        ...source,
        traits: [
          ...(source.traits ?? []),
          ...attackProfileCapabilityRegistry.require(spellCastSystemId).spellCastSourceTraits
        ]
      }
}

/**
 * The condition immunities that hold against a condition's source: its creature types and traits,
 * plus its spell-cast traits (Freedom of Movement against a magical restraint). Every path that
 * applies a condition resolves its immunities here.
 */
export function conditionImmunityIdsAgainstSource(
  conditionImmunityIds: readonly string[],
  sourceConditionImmunities: readonly EncounterSourceConditionImmunity[],
  source: GrantSource,
  spellCastSystemId: string | null
): readonly string[] {
  if (sourceConditionImmunities.length === 0) return conditionImmunityIds
  const conditionSource = sourceWithSpellCastTraits(source, spellCastSystemId)
  const admitted = sourceConditionImmunities.filter(({ sourceQualifier }) =>
    sourceQualifierAdmits(sourceQualifier, conditionSource)
  )
  return admitted.length === 0
    ? conditionImmunityIds
    : [
        ...new Set([
          ...conditionImmunityIds,
          ...admitted.map(({ conditionTypeId }) => conditionTypeId)
        ])
      ]
}

/** Whether any active effect carries a global grant that holds only against certain source creatures. */
export function hasEffectSourceRestrictedGrants(
  effects: readonly Pick<ActiveRuleEffectRecord, 'id' | 'definition'>[]
): boolean {
  return listActiveEffectGrants(effects).some(({ modifiers }) =>
    modifiers.some(
      (modifier) =>
        modifier.scope === 'GLOBAL' && readsSourceWithHolderState(modifier, modifier.restrictions)
    )
  )
}

/** Whether a holder's own features carry a grant that holds only against some sources. */
export function hasFeatureSourceRestrictedGrants(
  grantFold: Pick<CharacterGrantFoldOutput, 'modifiers'> | null
): boolean {
  return (grantFold?.modifiers ?? []).some(
    (modifier) =>
      modifier.source.kind !== 'ACTIVE_EFFECT' &&
      readsSourceWithHolderState(modifier, modifier.deferredRequirements)
  )
}

/** Whether a Character's own features carry a condition immunity its holder state decides (Mindless Rage). */
export function hasFeatureHolderStateConditionImmunities(
  grantFold: Pick<CharacterGrantFoldOutput, 'modifiers'> | null
): boolean {
  return (grantFold?.modifiers ?? []).some(
    (modifier) =>
      modifier.valueDomainCode === 'CONDITION_IMMUNITY' &&
      modifier.source.kind !== 'ACTIVE_EFFECT' &&
      hasHolderStateRestriction(modifier.deferredRequirements)
  )
}

/** Whether a Character's own features carry an `ATTACKS_AGAINST` grant. */
export function hasFeatureAttacksAgainstGrants(
  grantFold: Pick<CharacterGrantFoldOutput, 'modifiers'> | null
): boolean {
  return (grantFold?.modifiers ?? []).some(
    (modifier) =>
      modifier.valueDomainCode === 'ATTACKS_AGAINST' && modifier.source.kind !== 'ACTIVE_EFFECT'
  )
}

/**
 * Adds a holder's active saving-throw advantage and disadvantage grants that carry holder-state
 * restrictions (Dodge's Dexterity advantage) to the saving-throw rows of their ability, while the
 * restrictions hold. The Character fold fails those grants closed, so this is their only path; a
 * Creature and a Character read the same rows.
 */
export function withHolderStateGrantSaves(
  gameSystemId: string,
  savingThrowDefinitions: readonly unknown[],
  holderActorId: string,
  effects: readonly Pick<ActiveRuleEffectRecord, 'id' | 'definition'>[],
  holderState: EncounterHolderState
): unknown[] {
  const byAbility = new Map<string, EncounterRelationshipD20Contributor[]>()
  const { abilityDefinitionIdByCode } = abilityScoreCapabilityRegistry.require(gameSystemId)
  const scope = modifierScopeCapabilityRegistry.require(gameSystemId)
  for (const { effectId, modifiers } of listActiveEffectGrants(effects)) {
    for (const modifier of modifiers) {
      const abilityDefinitionId = abilityDefinitionIdByCode[String(modifier.domain.ability)]
      const influence = modifierRollInfluence(modifier)
      if (
        influence === null ||
        modifier.valueDomainCode !== 'SAVING_THROW_MODIFIER' ||
        abilityDefinitionId === undefined ||
        modifier.scope !== 'GLOBAL' ||
        scope.saveRequiresSourceSight(modifier) ||
        !hasHolderStateRestriction(modifier.restrictions) ||
        !holderStateRestrictionsHold(modifier.restrictions, holderState)
      )
        continue
      byAbility.set(abilityDefinitionId, [
        ...(byAbility.get(abilityDefinitionId) ?? []),
        activeGrantContributor(effectId, holderActorId, modifier.grantId, influence)
      ])
    }
  }
  return withSaveRowContributors(gameSystemId, savingThrowDefinitions, byAbility)
}

/** The saving-throw rows with each ability's contributors merged into every row of that ability. */
function withSaveRowContributors(
  gameSystemId: string,
  savingThrowDefinitions: readonly unknown[],
  byAbility: ReadonlyMap<string, readonly EncounterRelationshipD20Contributor[]>
): unknown[] {
  return savingThrowDefinitions.map((definition) => {
    const row = record(definition)
    const added = byAbility.get(String(row?.abilityDefinitionId))
    return row && added && Array.isArray(row.contributors)
      ? {
          ...row,
          ...mergedRollContributors(
            gameSystemId,
            row.contributors as EncounterRelationshipD20Contributor[],
            added
          )
        }
      : definition
  })
}

/**
 * A saving-throw advantage or disadvantage that holds only while the saver sees the effect's
 * source (Danger Sense, D100). Preparation decides it per save from the Scene's sight.
 */
export type EncounterSourceSightSave = {
  abilityDefinitionId: string
  contributor: EncounterRelationshipD20Contributor
}

/**
 * The holder's source-sight saving-throw grants with their holder-state restrictions, which the
 * caller checks against the holder's state. A Character reads them from its folded grants (which
 * already carry its Active Effects); a Creature from its Active Effects.
 */
export function encounterSourceSightSaveGrants(input: {
  gameSystemId: string
  holderActorId: string
  effects: readonly Pick<ActiveRuleEffectRecord, 'id' | 'definition'>[]
  grantFold: Pick<CharacterGrantFoldOutput, 'modifiers' | 'modifierGroups'> | null
}): (EncounterSourceSightSave & { restrictions: ModifierRestrictions })[] {
  const { grantFold } = input
  const { abilityDefinitionIdByCode } = abilityScoreCapabilityRegistry.require(input.gameSystemId)
  const scope = modifierScopeCapabilityRegistry.require(input.gameSystemId)
  if (grantFold)
    return grantFold.modifierGroups.flatMap(({ contributions }) =>
      contributions.flatMap(({ acceptedModifierIndex, grantId }) => {
        const modifier = grantFold.modifiers[acceptedModifierIndex]!
        const abilityDefinitionId = abilityDefinitionIdByCode[String(modifier.domain.ability)]
        const influence = modifierRollInfluence(modifier)
        return influence !== null &&
          scope.saveRequiresSourceSight(modifier) &&
          abilityDefinitionId !== undefined
          ? [
              {
                abilityDefinitionId,
                restrictions: modifier.deferredRequirements,
                contributor: {
                  sourceId: modifier.sourceId,
                  grantId,
                  domainKey: modifier.domainKey,
                  influence,
                  source: rollModeContributorSourceOfMechanicSource(
                    modifier.source,
                    input.holderActorId
                  )
                }
              }
            ]
          : []
      })
    )
  return listActiveEffectGrants(input.effects).flatMap(({ effectId, modifiers }) =>
    modifiers.flatMap((modifier) => {
      const abilityDefinitionId = abilityDefinitionIdByCode[String(modifier.domain.ability)]
      const influence = modifierRollInfluence(modifier)
      return influence !== null &&
        scope.saveRequiresSourceSight(modifier) &&
        modifier.scope === 'GLOBAL' &&
        abilityDefinitionId !== undefined
        ? [
            {
              abilityDefinitionId,
              restrictions: modifier.restrictions,
              contributor: activeGrantContributor(
                effectId,
                input.holderActorId,
                modifier.grantId,
                influence
              )
            }
          ]
        : []
    })
  )
}

/** The target's facts with roll-mode contributors merged into its saves of one ability; unchanged without an ability or contributors. */
export function withSaveContributors(
  gameSystemId: string,
  targetDerivedFacts: Readonly<Record<string, unknown>>,
  abilityDefinitionId: string | null | undefined,
  contributors: readonly EncounterRelationshipD20Contributor[]
): Readonly<Record<string, unknown>> {
  const { savingThrowDefinitions } = targetDerivedFacts
  if (!abilityDefinitionId || !Array.isArray(savingThrowDefinitions) || contributors.length === 0)
    return targetDerivedFacts
  return {
    ...targetDerivedFacts,
    savingThrowDefinitions: withSaveRowContributors(
      gameSystemId,
      savingThrowDefinitions,
      new Map([[abilityDefinitionId, contributors]])
    )
  }
}

/**
 * A saving-throw advantage or disadvantage that holds only against some sources (Magic
 * Resistance's spells and magical effects, D179). Preparation decides it per save from the
 * effect's source.
 */
export type EncounterSourceSave = EncounterSourceSightSave & {
  sourceQualifier: GrantSourceQualifier
}

/**
 * The saving-throw grants a holder's active effects and own features (a Character's folded
 * features, a Creature's feature modifiers) give only against some sources, whose holder
 * restrictions hold now. A grant scoped to a condition or a rule is not one of them.
 */
export function encounterSourceSaves(input: {
  gameSystemId: string
  holderActorId: string
  effects: readonly Pick<ActiveRuleEffectRecord, 'id' | 'definition'>[]
  featureGrants: Pick<CharacterGrantFoldOutput, 'modifiers'> | null
  holderState: EncounterHolderState
}): EncounterSourceSave[] {
  const { abilityDefinitionIdByCode } = abilityScoreCapabilityRegistry.require(input.gameSystemId)
  const scope = modifierScopeCapabilityRegistry.require(input.gameSystemId)
  const grants = [
    ...listActiveEffectGrants(input.effects).flatMap(({ effectId, modifiers }) =>
      modifiers.flatMap((modifier) =>
        modifier.scope === 'GLOBAL'
          ? [
              {
                modifier,
                restrictions: modifier.restrictions,
                contributor: (influence: EncounterRelationshipD20Contributor['influence']) =>
                  activeGrantContributor(effectId, input.holderActorId, modifier.grantId, influence)
              }
            ]
          : []
      )
    ),
    ...(input.featureGrants?.modifiers ?? []).flatMap((modifier) =>
      modifier.source.kind === 'ACTIVE_EFFECT' || modifier.scope !== 'GLOBAL'
        ? []
        : [
            {
              modifier,
              restrictions: modifier.deferredRequirements,
              contributor: (influence: EncounterRelationshipD20Contributor['influence']) => ({
                sourceId: modifier.sourceId,
                grantId: modifier.grantId,
                domainKey: modifier.domainKey,
                influence,
                source: rollModeContributorSourceOfMechanicSource(
                  modifier.source,
                  input.holderActorId
                )
              })
            }
          ]
    )
  ]
  return grants.flatMap(({ modifier, restrictions, contributor }) => {
    const abilityDefinitionId = abilityDefinitionIdByCode[String(modifier.domain.ability)]
    const influence = modifierRollInfluence(modifier)
    if (
      influence === null ||
      modifier.valueDomainCode !== 'SAVING_THROW_MODIFIER' ||
      abilityDefinitionId === undefined ||
      modifier.domain.conditionTypeId !== undefined ||
      modifier.domain.ruleDefinitionId !== undefined ||
      scope.saveRequiresSourceSight(modifier) ||
      !hasSourceRestriction(restrictions)
    )
      return []
    const sourceQualifier = holderStateSourceQualifier(restrictions, input.holderState)
    return sourceQualifier
      ? [{ abilityDefinitionId, sourceQualifier, contributor: contributor(influence) }]
      : []
  })
}

/**
 * The target's facts with the source-qualified saving-throw grants its effect's source admits
 * merged into the save rows of their abilities; the source gains its spell-cast traits when
 * `spellCastSystemId` names the System of the spell it comes from.
 */
export function withSourceSaves(
  gameSystemId: string,
  targetDerivedFacts: Readonly<Record<string, unknown>>,
  sourceSaves: readonly EncounterSourceSave[],
  source: GrantSource,
  spellCastSystemId: string | null
): Readonly<Record<string, unknown>> {
  const { savingThrowDefinitions } = targetDerivedFacts
  if (!Array.isArray(savingThrowDefinitions) || sourceSaves.length === 0) return targetDerivedFacts
  const saveSource = sourceWithSpellCastTraits(source, spellCastSystemId)
  const byAbility = new Map<string, EncounterRelationshipD20Contributor[]>()
  for (const { abilityDefinitionId, sourceQualifier, contributor } of sourceSaves) {
    if (!sourceQualifierAdmits(sourceQualifier, saveSource)) continue
    byAbility.set(abilityDefinitionId, [...(byAbility.get(abilityDefinitionId) ?? []), contributor])
  }
  return byAbility.size === 0
    ? targetDerivedFacts
    : {
        ...targetDerivedFacts,
        savingThrowDefinitions: withSaveRowContributors(
          gameSystemId,
          savingThrowDefinitions,
          byAbility
        )
      }
}

/** The canonical contributors of a d20 with `added` merged in, and the roll mode the System resolves them to. */
export function mergedRollContributors(
  gameSystemId: string,
  existing: readonly EncounterRelationshipD20Contributor[],
  added: readonly EncounterRelationshipD20Contributor[]
) {
  const contributors = mergeCanonicalD20Contributors(existing, added)
  return {
    contributors,
    rollMode: rollModeCapabilityRegistry.resolveRollMode({ gameSystemId, contributors }).rollMode
  }
}

/** The modifiers a holder's active effects grant, as held grants. */
export function activeEffectGrants(
  effects: readonly Pick<ActiveRuleEffectRecord, 'id' | 'definition'>[]
): HeldGrant<CharacterGrantFoldModifier>[] {
  return listActiveEffectGrants(effects).flatMap(({ modifiers }) =>
    modifiers.map((modifier) => ({ modifier, restrictions: modifier.restrictions }))
  )
}

/**
 * A Creature holder's damage defenses and its condition and spell school immunities with those its
 * features and then its active grants add or remove (Protection from Energy's resistance, Heroism's
 * immunity to Frightened). A Character folds the same grants through its own policy instead.
 */
export function withCreatureGrantProtection<
  TProtection extends {
    defenses: readonly DamageDefense[]
    sourceDefenses: readonly SourceDamageDefense[]
    conditionImmunityIds: readonly string[]
    spellSchoolImmunityIds: readonly string[]
  }
>(input: {
  protection: TProtection
  effects: readonly ActiveRuleEffectRecord[]
  featureModifiers: CharacterGrantFoldOutput['modifiers']
  /** What the holder is, which needs no Encounter read. */
  holder: Pick<EncounterHolderState, 'kind' | 'creatureTypeIds'>
}): TProtection {
  const grants: HeldGrant[] = [
    ...input.featureModifiers.map(foldedGrant),
    ...activeEffectGrants(input.effects)
  ]
  return {
    ...input.protection,
    ...foldGrantedDefenses({
      grants,
      holderState: input.holder,
      describe: () => ({}),
      held: input.protection
    })
  }
}

/** The condition types a Creature holder always has: its features' and active grants' innate conditions. */
export function creatureInnateConditionIds(
  effects: readonly ActiveRuleEffectRecord[],
  featureModifiers: CharacterGrantFoldOutput['modifiers']
): string[] {
  return innateConditionIds([
    ...featureModifiers,
    ...listActiveEffectGrants(effects).flatMap(({ modifiers }) => modifiers)
  ])
}

/**
 * The ability a Creature's attack is made with: the one its first damage adds (a stat block names
 * no other), or null when that damage adds none.
 */
export function creatureAttackAbility(outcomes: readonly unknown[]): string | null {
  const damage = outcomes.map(record).find((outcome) => outcome?.kind === 'DAMAGE')
  const bonuses = Array.isArray(damage?.bonuses) ? damage.bonuses.map(record) : []
  const ability = bonuses.find((bonus) => bonus?.bonusKind === 'ABILITY_BONUS')?.ability
  return typeof ability === 'string' ? ability : null
}

/**
 * A holder's added attack-roll dice (D156) by attack domain, for attacks made with `attackAbility`:
 * the `attackAddedDice` source fact its attack graphs read. Domains with no dice are omitted.
 */
export function encounterAttackAddedDice(
  effects: readonly Pick<ActiveRuleEffectRecord, 'id' | 'definition'>[],
  attackAbility: string | null
): Record<string, D20AddedDieDto[]> {
  return Object.fromEntries(
    attackDomainCodeSchema.options.flatMap((attackDomain) => {
      const dice = activeAttackRollDice(effects, attackDomain, attackAbility)
      return dice.length > 0 ? [[attackDomain, dice]] : []
    })
  )
}

/**
 * A holder's added saving-throw dice (D156) by ability definition id: the
 * `savingThrowAddedDice` target fact its save graphs read. Abilities with no dice are omitted.
 */
export function encounterSavingThrowAddedDice(
  gameSystemId: string,
  effects: readonly Pick<ActiveRuleEffectRecord, 'id' | 'definition'>[]
): Record<string, D20AddedDieDto[]> {
  return Object.fromEntries(
    Object.entries(
      abilityScoreCapabilityRegistry.require(gameSystemId).abilityDefinitionIdByCode
    ).flatMap(([ability, abilityDefinitionId]) => {
      const dice = activeSavingThrowDice(effects, ability)
      return dice.length > 0 ? [[abilityDefinitionId, dice]] : []
    })
  )
}

/**
 * A holder's after-roll saving-throw dice (D168) by ability definition id: the
 * `savingThrowAfterRollDice` target fact a window-capable save graph reads to allow for a die the
 * holder may spend once the d20 is seen. Abilities with no held dice are omitted.
 */
export function encounterSavingThrowAfterRollDice(
  gameSystemId: string,
  effects: readonly Pick<ActiveRuleEffectRecord, 'id' | 'definition'>[]
): Record<string, D20AddedDieDto[]> {
  return Object.fromEntries(
    Object.entries(
      abilityScoreCapabilityRegistry.require(gameSystemId).abilityDefinitionIdByCode
    ).flatMap(([ability, abilityDefinitionId]) => {
      const dice = activeAfterRollSavingThrowDice(effects, ability).map(
        ({ label, count, faces, sign }) => ({ label, count, faces, sign })
      )
      return dice.length > 0 ? [[abilityDefinitionId, dice]] : []
    })
  )
}

/** The dice a holder's effects hold for after its d20 of a save with one ability (D168), with their holders. */
export function encounterHeldSavingThrowDice(
  gameSystemId: string,
  effects: readonly Pick<ActiveRuleEffectRecord, 'id' | 'definition'>[],
  abilityDefinitionId: string
) {
  return activeAfterRollSavingThrowDice(
    effects,
    abilityScoreCapabilityRegistry.require(gameSystemId).abilityCode(abilityDefinitionId)
  )
}

/**
 * A Creature holder's active advantage and disadvantage grants on its own attack rolls of one
 * attack domain (Vicious Mockery's disadvantage), as roll contributors. A grant naming an ability
 * covers only attacks made with it (`attackAbility`). A Character folds the same grants through its
 * own policy instead. A grant limited to held creatures (Grappler) holds while the conditions the
 * holder holds its target with, `heldConditionTypeIds`, include the one it names.
 */
export function creatureActiveGrantAttackContributors(
  holderActorId: string,
  attackDomain: string,
  attackAbility: string | null,
  effects: readonly ActiveRuleEffectRecord[],
  heldConditionTypeIds: ReadonlySet<string> = NO_HELD_CONDITIONS
): EncounterRelationshipD20Contributor[] {
  return listActiveEffectGrants(effects).flatMap(({ effectId, modifiers }) =>
    modifiers.flatMap((modifier) => {
      const grantAbility = modifier.domain.ability ?? null
      const influence = modifierRollInfluence(modifier)
      return influence !== null &&
        modifier.valueDomainCode === 'ATTACK_ROLL' &&
        modifier.domain.attackDomain === attackDomain &&
        modifier.domain.againstEffectSource !== true &&
        modifierHeldTargetApplies(modifier, heldConditionTypeIds) &&
        (grantAbility === null || grantAbility === attackAbility) &&
        modifier.scope === 'GLOBAL'
        ? [activeGrantContributor(effectId, holderActorId, modifier.grantId, influence)]
        : []
    })
  )
}

/**
 * A Creature attack's roll and damage bonuses with the flat bonuses and penalties its Active Effects
 * give that attack (RULES-7), read as a Character's attack is: by attack kind, the ability it
 * attacks with, its activation and its bound loadout weapon. Another actor's attack, and an action
 * that makes no attack roll, is returned as it is.
 */
export function withCreatureActiveGrantAttackBonuses(input: {
  capability: Pick<EffectActionCapabilityDescriptor, 'gameSystemId' | 'mechanicFacts'> & {
    attackMechanic?: { attackBonus: number; damageBonus?: number; rollMode: string } | null
    grip?: 'ONE_HANDED' | 'TWO_HANDED' | null
    equipmentBinding?: { loadoutEntryId: string } | null
  }
  actor: Parameters<typeof snapshotCreatureEquipmentItems>[0] &
    Parameters<typeof snapshotAbilityScores>[0]
  effects: readonly ActiveRuleEffectRecord[]
}) {
  const { capability, actor, effects } = input
  const mechanic = capability.attackMechanic ?? null
  const abilityScores = snapshotAbilityScores(actor)
  const { invocation, outcomes } = capability.mechanicFacts
  const attackKind = attackProfileCapabilityRegistry
    .require(capability.gameSystemId)
    .attackKind(invocation.triggerCode)
  if (mechanic === null || abilityScores === null || attackKind === null) return mechanic
  const bonuses = modifierScopeCapabilityRegistry
    .require(capability.gameSystemId)
    .creatureActiveBonuses({ abilityScores, effects })
    .attack({
      attackKind,
      attackAbility: creatureAttackAbility(outcomes),
      activation: invocation.activation?.code ?? null,
      grip: capability.grip ?? null,
      equipment: snapshotCreatureEquipmentItems(actor).map(({ entry, source }) => ({
        id: entry.id,
        useState: entry.useState,
        compiled: source.compiled
      })),
      loadoutEntryId: capability.equipmentBinding?.loadoutEntryId ?? null
    })
  return bonuses.attack === 0 && bonuses.damage === 0
    ? mechanic
    : {
        ...mechanic,
        attackBonus: mechanic.attackBonus + bonuses.attack,
        damageBonus: (mechanic.damageBonus ?? 0) + bonuses.damage
      }
}

type FeatureModifiers = CharacterGrantFoldOutput['modifiers']

type DeferredGroup = FeatureModifiers[number]['deferredRequirements'][number]

function conditionsOfKind(group: DeferredGroup, kind: DeferredGroup['conditions'][number]['kind']) {
  return group.conditions.filter((condition) => condition.kind === kind)
}

/** Whether a Creature's feature grants ask how near an enemy stands to an attack's target (Pack Tactics). */
export function featureModifiersReadEnemyProximity(modifiers: FeatureModifiers): boolean {
  return modifiers.some(({ deferredRequirements }) =>
    deferredRequirements.some((group) => conditionsOfKind(group, 'ENEMY_NEAR_TARGET').length > 0)
  )
}

/** Whether a Creature's feature grants ask if an attack's target has yet to take a turn (Assassinate). */
export function featureModifiersReadTargetTurn(modifiers: FeatureModifiers): boolean {
  return modifiers.some(({ deferredRequirements }) =>
    deferredRequirements.some(
      (group) => conditionsOfKind(group, 'TARGET_HAS_NOT_TAKEN_TURN').length > 0
    )
  )
}

/** The light on the holder's square: bright, and whether the Scene's daylight reaches it (D189). */
export type EncounterHolderLight = { brightLight: boolean; daylight: boolean }

/** Whether a Creature's feature grants ask how the holder is lit (Sunlight Sensitivity). */
export function featureModifiersReadHolderLight(modifiers: FeatureModifiers): boolean {
  return modifiers.some(({ deferredRequirements }) =>
    deferredRequirements.some(
      (group) => conditionsOfKind(group, 'HOLDER_IN_BRIGHT_LIGHT').length > 0
    )
  )
}

/**
 * Whether a deferred requirement group holds: every condition is an INCLUDE check of the Encounter
 * state this attack read, and each of those holds. Any other condition fails closed.
 */
function deferredGroupMet(
  group: DeferredGroup,
  nearestEnemyFeet: number | null,
  targetHasNotTakenTurn: boolean,
  holderLight: EncounterHolderLight | null
): boolean {
  return (
    group.conditions.length > 0 &&
    group.conditions.every((condition) => {
      if (condition.constraint !== 'INCLUDE') return false
      if (condition.kind === 'ENEMY_NEAR_TARGET')
        return (
          nearestEnemyFeet !== null && condition.max !== null && nearestEnemyFeet <= condition.max
        )
      if (condition.kind === 'HOLDER_IN_BRIGHT_LIGHT')
        return (
          holderLight !== null &&
          holderLight.brightLight &&
          (!condition.requiresDaylight || holderLight.daylight)
        )
      return condition.kind === 'TARGET_HAS_NOT_TAKEN_TURN' && targetHasNotTakenTurn
    })
  )
}

/**
 * A Creature holder's feature advantage and disadvantage grants on its own attack rolls of one
 * attack domain (Pack Tactics), as roll contributors. A grant holds when it has no deferred
 * requirement or some requirement group asks only for an enemy of the target within a distance
 * `nearestEnemyFeet` meets (Pack Tactics) or a target that has yet to take a turn (Assassinate); any
 * other deferred requirement fails closed. `nearestEnemyFeet` is null when no enemy stands near the
 * target or there is no Scene to measure on. `holderLight` is the light on the holder's square
 * (Sunlight Sensitivity), null without a Scene. `heldConditionTypeIds` are the conditions the holder
 * holds the target with (Grappler's advantage against a creature it grapples).
 */
export function creatureFeatureAttackContributors(
  holderActorId: string,
  attackDomain: string,
  attackAbility: string | null,
  modifiers: FeatureModifiers,
  nearestEnemyFeet: number | null,
  targetHasNotTakenTurn = false,
  holderLight: EncounterHolderLight | null = null,
  heldConditionTypeIds: ReadonlySet<string> = NO_HELD_CONDITIONS
): EncounterRelationshipD20Contributor[] {
  return modifiers.flatMap((modifier) => {
    const grantAbility = modifier.domain.ability ?? null
    const influence = modifierRollInfluence(modifier)
    const requirementsMet =
      modifier.deferredRequirements.length === 0 ||
      modifier.deferredRequirements.some((group) =>
        deferredGroupMet(group, nearestEnemyFeet, targetHasNotTakenTurn, holderLight)
      )
    return influence !== null &&
      modifier.valueDomainCode === 'ATTACK_ROLL' &&
      modifier.scope === 'GLOBAL' &&
      modifier.source.kind !== 'ACTIVE_EFFECT' &&
      modifier.domain.attackDomain === attackDomain &&
      modifier.domain.againstEffectSource !== true &&
      modifierHeldTargetApplies(modifier, heldConditionTypeIds) &&
      (grantAbility === null || grantAbility === attackAbility) &&
      requirementsMet
      ? [
          {
            sourceId: modifier.sourceId,
            grantId: modifier.grantId,
            domainKey: modifier.domainKey,
            influence,
            source: rollModeContributorSourceOfMechanicSource(modifier.source, holderActorId)
          }
        ]
      : []
  })
}

/**
 * The advantage and disadvantage an attacker's active grants give only its attacks against the
 * source of the effect holding them (Bestow Curse's disadvantage against the caster), for a
 * Character and a Creature alike.
 */
export function activeEffectSourceAttackContributors(input: {
  attackerActorId: string
  targetActorId: string
  attackDomain: string
  effects: readonly ActiveRuleEffectRecord[]
}): EncounterRelationshipD20Contributor[] {
  const fromTarget = input.effects.filter(
    ({ definition }) =>
      definition.origin.kind === 'ENCOUNTER' &&
      definition.origin.sourceActorId === input.targetActorId
  )
  return listActiveEffectGrants(fromTarget).flatMap(({ effectId, modifiers }) =>
    modifiers.flatMap((modifier) => {
      const influence = modifierRollInfluence(modifier)
      return influence !== null &&
        modifier.valueDomainCode === 'ATTACK_ROLL' &&
        modifier.domain.attackDomain === input.attackDomain &&
        modifier.domain.againstEffectSource === true
        ? [activeGrantContributor(effectId, input.attackerActorId, modifier.grantId, influence)]
        : []
    })
  )
}

/**
 * A Creature's active ability-check advantage and disadvantage grants (Help), as roll
 * contributors. A grant with no ability covers every check; one that names an ability applies
 * only when that ability is the check's `abilityCode`. A Character folds the same grants through
 * its own policy instead.
 */
export function creatureActiveGrantCheckContributors(
  holderActorId: string,
  abilityCode: string | null,
  effects: readonly ActiveRuleEffectRecord[]
): EncounterRelationshipD20Contributor[] {
  return listActiveEffectGrants(effects).flatMap(({ effectId, modifiers }) =>
    modifiers.flatMap((modifier) => {
      const grantAbility = modifier.domain.ability ?? null
      const influence = modifierRollInfluence(modifier)
      return influence !== null &&
        modifier.valueDomainCode === 'ABILITY_CHECK' &&
        (grantAbility === null || grantAbility === abilityCode) &&
        modifier.scope === 'GLOBAL'
        ? [activeGrantContributor(effectId, holderActorId, modifier.grantId, influence)]
        : []
    })
  )
}

/**
 * A Creature holder's armor class with its active fixed armor-class bonuses and penalties
 * (Shimmering Shield's +2) added to its stat block value, then floored by its highest active
 * minimum (Barkskin's 16). A Character folds the same grants through its own policy instead.
 */
export function withCreatureActiveGrantArmorClass(
  armorClass: number | null,
  effects: readonly ActiveRuleEffectRecord[]
): number | null {
  return armorClass === null
    ? null
    : Math.max(
        armorClass + activeFixedGrantTotal(effects, 'ARMOR_CLASS'),
        ...activeGlobalAmounts(effects, 'ARMOR_CLASS', 'MINIMUM_VALUE')
      )
}

/**
 * A Creature holder's skill total with its active fixed bonuses and penalties to that skill (Pass
 * without Trace's +10 Stealth) added to its stat block total. A Character folds the same grants
 * through its own policy instead.
 */
export function withCreatureActiveGrantSkillTotal(
  total: number | undefined,
  skillId: string,
  effects: readonly ActiveRuleEffectRecord[]
): number | undefined {
  return total === undefined
    ? undefined
    : total +
        activeFixedGrantTotal(effects, 'SKILL_MODIFIER', (domain) => domain.skillId === skillId)
}

/**
 * A holder's typed speeds with its active speed grants applied the way the Character policy folds
 * them: the best "your speed is X" grant replaces a speed's base (adding a speed the holder lacked,
 * as Fly does, in the grant's own unit), then bonuses and penalties add (Longstrider, Ray of Frost),
 * never below 0. Grant lengths convert into the speed's unit through the shared conversion; a speed
 * or grant that is not a typed length is an invariant failure.
 */
export function withActiveGrantSpeeds(
  speeds: readonly unknown[],
  effects: readonly Pick<ActiveRuleEffectRecord, 'id' | 'definition'>[]
): SpeedDto[] {
  const base = speeds.map((entry) => speedDtoSchema.parse(entry))
  const replacements = widestLengthByKey(
    listActiveEffectGrants(effects).flatMap(({ modifiers }) =>
      modifiers.flatMap((modifier) => {
        const { speedId } = modifier.domain
        return modifier.valueDomainCode === 'SPEED' &&
          modifier.modifierKind === 'SET_VALUE' &&
          modifier.scope === 'GLOBAL' &&
          speedId !== undefined
          ? [{ key: speedId, payload: modifier.payload }]
          : []
      })
    ),
    (speedId) => base.find((speed) => speed.speedId === speedId)
  )
  return [
    ...base,
    ...[...replacements]
      .filter(([speedId]) => !base.some((speed) => speed.speedId === speedId))
      .map(([speedId, { amount, unit }]) => ({ speedId, amount, unit }))
  ].map((speed) => {
    const replacement = replacements.get(speed.speedId)
    const bonusFeet = activeSpeedGrantFeet(effects, (domain) => domain.speedId === speed.speedId)
    const multiplies = (modifier: CharacterGrantFoldModifier) =>
      modifier.valueDomainCode === 'SPEED' &&
      modifier.modifierKind === 'MULTIPLY' &&
      modifier.scope === 'GLOBAL' &&
      (modifier.domain.speedId === undefined || modifier.domain.speedId === speed.speedId)
    const fractions = countingModifierGrants(effects, multiplies).flatMap(({ modifiers }) =>
      modifiers.filter(multiplies).map(({ payload }) => payload)
    )
    return {
      ...speed,
      amount: speedAfterFractions(
        Math.max(
          0,
          (replacement === undefined ? speed.amount : lengthInUnit(replacement, speed.unit)) +
            (bonusFeet === 0 ? 0 : feetInLengthUnit(bonusFeet, speed.unit))
        ),
        fractions
      )
    }
  })
}

import type { CharacterActionCandidate } from '@artificer-toolkit/schema/api/characterActionRules'
import type { CharacterGrantFoldOutput } from '@artificer-toolkit/schema/api/characterGrantFoldRules'
import type { CharacterRulePolicyOutput } from '@artificer-toolkit/schema/api/characterRules'
import type { AttackCriticalRulesDto } from '@artificer-toolkit/schema/shared/attackCriticalRules'
import type { AttackKind } from '@artificer-toolkit/schema/shared/enums'
import type { AttackDomainCode, DamageDefenseBypassCode } from '@artificer-toolkit/shared/core'
import type { CompiledEffectGroup } from '@artificer-toolkit/shared/compilers'

import type { CreatureArmorClassEquipment } from './armorClassCapability.js'

type RollContributor = CharacterRulePolicyOutput['rollContributorEvidence']['initiative'][number]

/** The traits an attack carries that a qualified damage defense is bypassed by. */
export type AttackTraits = Readonly<Record<'magical' | 'silvered' | 'adamantine', boolean>>

export type AttackDamageDefense = {
  kind: 'RESISTANCE' | 'IMMUNITY' | 'VULNERABILITY'
  damageTypeId: string
  /** Applies only to damage from actions owned by this authored content; absent or empty: any. */
  sourceEffectIds?: readonly string[]
}

/** A defense such as "bludgeoning, piercing, and slashing from nonmagical attacks". */
export type QualifiedDamageDefense = {
  readonly kind: 'RESISTANCE' | 'IMMUNITY'
  readonly damageTypeId: string
  readonly bypassedBy: readonly DamageDefenseBypassCode[]
}

/**
 * Settles a compiled attack Effect's path restrictions against the item it is made with, so only
 * the circumstance checks remain when it rolls. A Creature's attack has no item.
 */
export interface AttackRestrictionCapabilityAdapter {
  readonly gameSystemId: string
  reduceAttackRestrictions<TEffect extends CompiledEffectGroup>(
    effect: TEffect,
    equipment: CharacterActionCandidate['equipment']
  ): TEffect
}

/** One Character attack: the action it is made with, the ammunition it fires and its ability. */
export type CharacterAttack = {
  readonly candidate: Pick<
    CharacterActionCandidate,
    'sourceId' | 'equipment' | 'mechanicsOwner' | 'mechanicFacts' | 'activationSourceKind'
  >
  /** The ammunition drawn for this attack, a source of this attack alone. */
  readonly ammunition: { itemInstanceId: string; equipmentId: string } | null
  readonly attackAbility: string | null
}

/**
 * How a System classifies an attack and evaluates what its attacker's grants and its target's
 * defenses make of it. A compiled Effect is the System's own document, so only it reads one.
 */
export interface AttackProfileCapabilityAdapter {
  readonly gameSystemId: string
  /** The attack an action's trigger makes; null for a trigger that makes none. */
  attackKind(triggerCode: string): AttackKind | null
  /** The modifier attack domain an attack reads. */
  attackDomain(kind: AttackKind): AttackDomainCode
  /** The attack traits a holder's accepted grant-fold modifiers give every attack it makes. */
  grantedAttackTraits(
    modifiers: CharacterGrantFoldOutput['modifiers']
  ): readonly DamageDefenseBypassCode[]
  /** The source traits every effect of a spell cast carries, whether or not it is an attack. */
  readonly spellCastSourceTraits: readonly DamageDefenseBypassCode[]
  /** The traits a non-Character-action attack has: its kind's own and its holder's granted ones. */
  featureAttackTraits(kind: AttackKind, granted: readonly DamageDefenseBypassCode[]): AttackTraits
  /** The traits a Character attack has from its item and the grants that apply to it. */
  characterAttackTraits(input: {
    candidate: CharacterAttack['candidate']
    attackKind: AttackKind | null
    policy: CharacterRulePolicyOutput
  }): AttackTraits
  /** The critical-hit rules a Character's grants give one attack. */
  characterAttackCriticalRules(
    policy: CharacterRulePolicyOutput,
    domain: AttackDomainCode,
    attack: CharacterAttack
  ): AttackCriticalRulesDto
  /**
   * The attack-roll contributors of one domain that apply to a Character attack, canonically
   * ordered. `heldConditionTypeIds` are the conditions the Character holds the target with.
   */
  characterAttackRollContributors(
    policy: CharacterRulePolicyOutput,
    domain: AttackDomainCode,
    attack: CharacterAttack,
    heldConditionTypeIds?: ReadonlySet<string>
  ): RollContributor[]
  /** The defenses one damage roll meets; `traits` is null for damage that is not from an attack. */
  attackDamageDefenses(
    defenses: readonly AttackDamageDefense[],
    qualified: readonly QualifiedDamageDefense[],
    traits: AttackTraits | null,
    sourceId: string | null
  ): { kind: AttackDamageDefense['kind']; damageTypeId: string }[]
  /**
   * What a Creature's attack with one of its loadout weapons adds to its authored roll and damage:
   * the bonuses its folded loadout applies to that weapon, as for a Character's attack (ATTACK-6.3).
   */
  creatureWeaponBonuses(input: {
    abilityScores: Readonly<Record<string, number>>
    equipment: readonly CreatureArmorClassEquipment[]
    loadoutEntryId: string
    attackKind: AttackKind
    grip: 'ONE_HANDED' | 'TWO_HANDED' | null
    activation: string | null
  }): { attack: number; damage: number }
  /**
   * The dice one normalized Creature damage outcome rolls, with its ability and weapon bonuses; null
   * when the outcome is not dice the stat block can resolve.
   */
  creatureDamageExpression(input: {
    outcome: Record<string, unknown>
    sourceDerivedFacts: Record<string, unknown>
    sourceHitPoints: { current: number; maximum: number } | null
  }): string | null
  /** A Creature's spell attack bonus and spell save DC from the spell save DC its grant states. */
  creatureSpellcasting(input: { spellSaveDc: number }): { attackBonus: number; saveDc: number }
  /** The circumstances a compiled attack Effect's paths ask about when it rolls. */
  compiledAttackReads(compiledEffect: unknown): {
    readonly enemyProximity: boolean
    readonly moveToward: boolean
    readonly turnUses: boolean
  }
  /** The once-per-turn uses an attack spent: those of its entries whose damage was dealt. */
  spentTurnUses(compiledEffect: unknown, dealtEntryIds: ReadonlySet<string>): string[]
}

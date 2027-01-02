import type {
  CheckAuthored,
  OutcomeAuthored,
  SavingThrowAuthored,
  EffectPathAuthored,
  RangeAuthored,
  ShapeAuthored,
  TargetingAuthored
} from '#authored'
import type {
  ACTIVATION_CODE,
  ActivationCode,
  LengthUnitCode,
  MeasurementAuthored,
  Trigger
} from '#core'
import type { PathCode } from '../core/path.js'

export const EFFECT_INVOCATION_KIND = {
  ACTION: 'ACTION',
  PASSIVE: 'PASSIVE'
} as const

export type EffectInvocationKind = keyof typeof EFFECT_INVOCATION_KIND

export type ActivationAuthored =
  | {
      code: typeof ACTIVATION_CODE.FREE
    }
  | {
      code: Exclude<ActivationCode, typeof ACTIVATION_CODE.FREE>
      amount: number
    }

export type ResourceUseAuthored = {
  chargeId: string
  cost: number
}

/**
 * Makes a passive on-hit rider the attacker's choice: after a hit the player may pay this cost to
 * add the rider's damage to it. A spell slot lets the player pick the slot level, which keys the
 * rider's `SPELL_CAST_LEVEL` rows (D118, D123). A resource pool charge spends `cost` of the charge
 * `chargeId` names, as an action's `resourceUse` does. `FREE` costs nothing: the choice is only
 * which option the hit takes.
 */
export type OptionalOnHitAuthored =
  | { kind: 'FREE' }
  | { kind: 'SPELL_SLOT' }
  | ({ kind: 'RESOURCE_POOL' } & ResourceUseAuthored)

/**
 * `RANGE` multiplies the cast's distance range by `multiplier`; a Touch range becomes
 * `touchDistance`. It fits a spell whose range is a distance or Touch, never Self or Unlimited.
 * `ACTIVATION` casts the spell with `activation` instead of its one action; it fits only a spell
 * that takes exactly one Action. `DURATION` multiplies the initial duration of an effect that lasts
 * at least `minimumMinutes`, up to `maximumHours`; it fits a spell with such a timed effect.
 */
export type CastModifierParameterAuthored =
  | {
      parameter: 'RANGE'
      multiplier: number // int, at least 2
      touchDistance: { amount: number; unit: LengthUnitCode }
    }
  | { parameter: 'ACTIVATION'; activation: 'BONUS_ACTION' }
  | {
      parameter: 'DURATION'
      multiplier: number // int, at least 2
      minimumMinutes: number // int, at least 1
      maximumHours: number // int, at least 1
    }

/**
 * A cost the holder may pay on casting a spell. With `targets`, the caster also names creatures the
 * paid modifier gives an outcome on their save against the cast: `SAVE_AUTO_SUCCESS` makes the save
 * succeed unrolled (the success path still applies, half damage included), `SAVE_DISADVANTAGE`
 * gives it disadvantage. The cast may name up to `base` plus the holder's `abilityDefinitionId`
 * modifier creatures, never fewer than `minimum` (default 1 when the ability is added).
 * `EXTRA_TARGET` instead makes the named creatures further targets of the same cast; it is offered
 * only for a spell that targets a single creature at the level cast (not Self), so a spell that
 * can already reach several is never offered it. `perSpellLevel` multiplies the cost by the level
 * the spell is cast at (a cantrip counts as 1).
 *
 * With `damageRerolls` the modifier is not paid at cast: once the cast rolls its damage against one
 * target, the caster may pay it to reroll up to that many of the damage dice (counted as `targets`
 * counts creatures) and must keep the new rolls.
 */
export type CastModifierAuthored = ResourceUseAuthored & {
  /** What the paid modifier changes about the cast itself; each parameter applies only to a spell it fits. */
  parameters?: CastModifierParameterAuthored[]
  perSpellLevel?: boolean
  targets?: CastModifierCountAuthored & {
    outcome: 'SAVE_AUTO_SUCCESS' | 'SAVE_DISADVANTAGE' | 'EXTRA_TARGET'
  }
  damageRerolls?: CastModifierCountAuthored
}

/** How many a cast modifier reaches: `base` plus the holder's ability modifier, never below `minimum`. */
export type CastModifierCountAuthored = {
  base: number // int
  abilityDefinitionId?: string
  minimum?: number // int
}

/**
 * Lets the holder spare creatures an area spell would catch: at cast the player names up to `base`
 * (plus the spell's level with `plusSpellLevel`) creatures the area leaves out, as if immune. With
 * `magicSchoolIds` only casts of spells of those schools may spare (Sculpt Spells).
 */
export type SparesCreaturesAuthored = {
  base: number // int
  plusSpellLevel?: boolean
  magicSchoolIds?: string[]
}

export type ReactionMovementTriggerBindingAuthored = {
  kind: 'MOVEMENT'
  stage: 'BEFORE_LEAVE_REACH' | 'ENTER_REACH'
  perceptionRequirement: 'DETECT' | 'LOCATE' | 'PRECISE' | 'SEE' | null
  movementInterruption?: null | { kind: 'STOP'; whenResultPath: PathCode }
}

/**
 * The reactor is the target of an attack that hit; the reaction pauses the attack's outcome. With
 * `attackRange` it answers only a melee or only a ranged attack, with `weaponOnly` only a weapon
 * attack, and with `requiresSight` only an attacker the reactor sees (Parry).
 */
export type ReactionAttackedSelfTriggerBindingAuthored = {
  kind: 'ATTACKED_SELF'
  attackRange?: 'MELEE' | 'RANGED'
  weaponOnly?: boolean
  requiresSight?: boolean
}

/**
 * A cast of a spell level above the reaction's own cast level takes effect unless the reactor's
 * ability check beats a DC of `baseDc` plus the triggering cast's level; a cast at or below the
 * reaction's own level needs no check. The check is the reactor's, made with `ability` as its modifier.
 */
export type ReactionHigherLevelCheckAuthored = {
  ability: string
  baseDc: number // int
}

/**
 * A creature within the reaction's range begins casting a spell; the reaction pauses the cast before
 * it takes effect. Without `higherLevelCheck` it counters a cast only at or below the level it is cast at.
 */
export type ReactionSpellCastTriggerBindingAuthored = {
  kind: 'SPELL_CAST'
  higherLevelCheck?: ReactionHigherLevelCheckAuthored
}

/**
 * The reactor takes damage of one of the named damage types from an attack that hit; the reaction
 * pauses the attack's outcome so what it grants applies to that damage.
 */
export type ReactionDamageTakenTriggerBindingAuthored = {
  kind: 'DAMAGE_TAKEN'
  damageTypeIds: string[]
}

/**
 * The reactor is a chosen target of an action cast on chosen creatures or an area, before that action
 * resolves. `sourceEffectIds` narrows it to actions owned by the named authored content (a Spell,
 * Feature, Option, Feat or equipment id); empty or absent means any such action.
 */
export type ReactionTargetedSelfTriggerBindingAuthored = {
  kind: 'TARGETED_SELF'
  sourceEffectIds?: string[]
}

/**
 * Another creature rolls the d20 of an attack roll, before its result is shown; the reaction answers
 * it by lowering the roll (Cutting Words). Who may be answered is the invocation's range and
 * `targetRequirements`, with the roller as the target.
 */
export type ReactionAttackRollByOtherTriggerBindingAuthored = {
  kind: 'ATTACK_ROLL_BY_OTHER'
}

/**
 * A closed range of System sizes, either bound optional and inclusive; at least one is required.
 * Bounds are System size codes.
 */
export type SizeRangeAuthored = {
  minimumSizeCode?: string
  maximumSizeCode?: string
}

/**
 * A creature attacks another creature, before the attack roll; the reaction answers it (Protection).
 * `targetWithin` needs the attack's target (never the reactor itself) within that distance of the
 * reactor. `holderEquippedCategory` needs the reactor to have an item of that equipment category
 * equipped (a shield), `attackerSize` an attacker whose size is in the range, `requiresSight` an
 * attacker the reactor sees.
 */
export type ReactionAttackOnOtherTriggerBindingAuthored = {
  kind: 'ATTACK_ON_OTHER'
  requiresSight?: boolean
  targetWithin: MeasurementAuthored
  holderEquippedCategory?: string
  attackerSize?: SizeRangeAuthored
}

/**
 * An attack against the reactor resolves as `outcome` (a hit, a miss, or either); the reaction
 * answers it (Giant Killer). `attackRange` needs a melee or a ranged attack, `attackerWithin`
 * the attacker within that distance of the reactor, `attackerSize` an attacker whose size is in the
 * range, `requiresSight` an attacker the reactor sees.
 */
export type ReactionAttackResolvedOnSelfTriggerBindingAuthored = {
  kind: 'ATTACK_RESOLVED_ON_SELF'
  outcome: 'HIT' | 'MISS' | 'ANY'
  attackRange?: 'MELEE' | 'RANGED'
  requiresSight?: boolean
  attackerWithin?: MeasurementAuthored
  attackerSize?: SizeRangeAuthored
}

/**
 * A creature's action damaged the reactor; the reaction answers that creature. `requiresSight`
 * needs a damaging creature the reactor sees, `damagerWithin` one within that distance of the
 * reactor.
 */
export type ReactionDamagedByCreatureTriggerBindingAuthored = {
  kind: 'DAMAGED_BY_CREATURE'
  requiresSight?: boolean
  damagerWithin?: MeasurementAuthored
}

export type ReactionTriggerBindingAuthored =
  | ReactionMovementTriggerBindingAuthored
  | ReactionAttackRollByOtherTriggerBindingAuthored
  | ReactionAttackOnOtherTriggerBindingAuthored
  | ReactionAttackResolvedOnSelfTriggerBindingAuthored
  | ReactionAttackedSelfTriggerBindingAuthored
  | ReactionSpellCastTriggerBindingAuthored
  | ReactionDamageTakenTriggerBindingAuthored
  | ReactionDamagedByCreatureTriggerBindingAuthored
  | ReactionTargetedSelfTriggerBindingAuthored

type ReactionActivationAuthored = {
  code: typeof ACTIVATION_CODE.REACTION
  amount: number
}

type ActionReactionTriggerBindingAuthored =
  | { reactionTrigger?: never }
  | {
      activation: ReactionActivationAuthored
      reactionTrigger: ReactionTriggerBindingAuthored
    }

export type ActionEffectInvocationAuthored<TTrigger extends Trigger = Trigger> =
  | ((
      | {
          kind?: typeof EFFECT_INVOCATION_KIND.ACTION
          triggerCode: Extract<TTrigger, 'SAVING_THROW'>
          savingThrow: SavingThrowAuthored
          activation: ActivationAuthored
          resourceUse?: ResourceUseAuthored
          range: RangeAuthored
          shape?: ShapeAuthored
          targeting?: TargetingAuthored
        }
      | {
          kind?: typeof EFFECT_INVOCATION_KIND.ACTION
          triggerCode: Exclude<
            TTrigger,
            | 'SAVING_THROW'
            | 'CHECK'
            | 'INCOMING_DAMAGE'
            | 'HP_ZERO'
            | 'INCOMING_WEAPON_HIT'
            | 'ROLL_INITIATIVE'
            | 'START_OF_TURN'
          >
          activation: ActivationAuthored
          resourceUse?: ResourceUseAuthored
          range: RangeAuthored
          shape?: ShapeAuthored
          targeting?: TargetingAuthored
        }
    ) &
      ActionReactionTriggerBindingAuthored)
  | {
      kind?: typeof EFFECT_INVOCATION_KIND.ACTION
      triggerCode: Extract<TTrigger, 'CHECK'>
      check: CheckAuthored
      activation: ActivationAuthored
      resourceUse?: ResourceUseAuthored
      range: RangeAuthored
      shape?: ShapeAuthored
      targeting?: TargetingAuthored
      reactionTrigger?: never
    }

export type PassiveEffectInvocationAuthored<TTrigger extends Trigger = Trigger> =
  | {
      kind: typeof EFFECT_INVOCATION_KIND.PASSIVE
      triggerCode: Extract<TTrigger, 'SAVING_THROW' | 'HP_ZERO'>
      savingThrow: SavingThrowAuthored
      range: RangeAuthored
      shape?: ShapeAuthored
      targeting?: TargetingAuthored
    }
  | {
      kind: typeof EFFECT_INVOCATION_KIND.PASSIVE
      triggerCode: Exclude<TTrigger, 'SAVING_THROW' | 'CHECK' | 'INCOMING_DAMAGE' | 'HP_ZERO'>
      range: RangeAuthored
      shape?: ShapeAuthored
      targeting?: TargetingAuthored
      optionalOnHit?: OptionalOnHitAuthored
      /** A cost the holder may pay on casting a spell, as an action's `resourceUse` is paid; the effect's outcomes are the modifier's table rule. */
      castModifier?: CastModifierAuthored
      /** Creatures the holder may leave out of an area spell they cast. */
      sparesCreatures?: SparesCreaturesAuthored
      /** The sibling Feature whose attacks alone this rider rides; absent, it rides every attack its trigger names. */
      ridesFeatureId?: string
      /** The Spells whose casts alone this rider rides; absent, it rides every attack its trigger names (G4). */
      ridesSpellIds?: string[]
    }
  /**
   * The holder takes damage of one of the named damage types; the passive's PASSIVE path then
   * answers on the holder (a timed grant on itself), once per damaging event.
   */
  | {
      kind: typeof EFFECT_INVOCATION_KIND.PASSIVE
      triggerCode: Extract<TTrigger, 'INCOMING_DAMAGE'>
      damageTypeIds: string[]
      range: RangeAuthored
      shape?: ShapeAuthored
      targeting?: TargetingAuthored
    }

export type EffectInvocationAuthored<TTrigger extends Trigger = Trigger> =
  | ActionEffectInvocationAuthored<TTrigger>
  | PassiveEffectInvocationAuthored<TTrigger>

export type EffectAuthored<
  TTrigger extends Trigger = Trigger,
  TOutcome extends OutcomeAuthored = OutcomeAuthored
> = {
  id: string
  order: number // int
  invocation: EffectInvocationAuthored<TTrigger>
  paths: EffectPathAuthored<TTrigger, TOutcome>[]
}

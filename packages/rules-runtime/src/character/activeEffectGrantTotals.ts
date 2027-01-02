import { rolledDiceOf } from '@artificer-toolkit/shared/rolls'
import type {
  CharacterGrantFoldModifier,
  CharacterGrantFoldOutput,
  CharacterGrantFoldSense,
  EquipmentInstanceMechanicSource
} from '@artificer-toolkit/schema/api/characterGrantFoldRules'
import type { CharacterProficiencyLevelDto } from '@artificer-toolkit/schema/api/characterSheet'
import type { CharacterAssemblyRegistry } from '@artificer-toolkit/shared/core'
import type { ActiveRuleEffectRecord } from '@artificer-toolkit/schema/projections/activeRuleEffectPersistence'
import {
  attackCriticalRules,
  type AttackCriticalRulesDto
} from '@artificer-toolkit/schema/shared/attackCriticalRules'
import type {
  D20AddedDieDto,
  DamageAddedDieDto
} from '@artificer-toolkit/schema/shared/d20AddedDice'
import type { D20MinimumRollDto } from '@artificer-toolkit/schema/shared/d20MinimumRoll'
import type { HitPointMaximumFractionDto } from '@artificer-toolkit/schema/shared/hitPointMaximumFraction'
import { canonicalizeJson } from '@artificer-toolkit/shared/canonicalJson'

import { checkProficiencyHolds } from '../systems/dnd5e/checkProficiency.js'
import { applyHitPointMaximumFraction } from '../hitPointMaximumFraction.js'
import { modifierLengthFeet } from '../modifierLength.js'
import {
  listHitPointMaximumReductions,
  reduceHitPointMaximum
} from './hitPointMaximumReductions.js'

// Grant reads the Sheet and the Encounter share. This module must stay free of `encounter*` imports:
// the browser bundles it through the Sheet projection (ADR 0036 S6, rulesRuntimeBoundary.test.ts).

/** How strong a modifier's dice are beside other dice: twice their average. */
function dicePotency(diceConfig: string): number {
  const { count, faces } = rolledDiceOf(diceConfig)
  return count * (faces + 1)
}

/** A grant a holder carries from an Active Effect, in the Character grant fold's modifier shape. */
type ActiveEffectGrant = {
  effectId: string
  /** The authored Effect the active effect runs, which a binding check names. */
  authoredEffectId: string
  modifiers: readonly CharacterGrantFoldModifier[]
  senses: readonly CharacterGrantFoldSense[]
  sourceLabel: string
  sourceHidden: boolean
  /** The holder's item the grant is bound to; absent for an unbound grant. */
  boundItem?: EquipmentInstanceMechanicSource
}

export function listActiveEffectGrants(
  effects: readonly Pick<ActiveRuleEffectRecord, 'id' | 'definition'>[]
): ActiveEffectGrant[] {
  return effects.flatMap(({ id, definition }) =>
    definition.stateContributions.flatMap((contribution) =>
      contribution.kind === 'MODIFIER_GRANT'
        ? [
            {
              effectId: id,
              authoredEffectId: definition.authoredEffectId,
              modifiers: contribution.modifiers,
              senses: contribution.senses,
              sourceLabel: contribution.sourceLabel,
              sourceHidden: contribution.sourceHidden,
              ...(contribution.boundItem && { boundItem: contribution.boundItem })
            }
          ]
        : []
    )
  )
}

export function record(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null
}

type DomainFilter = (domain: CharacterGrantFoldModifier['domain']) => boolean

/**
 * How hard a modifier of a kind that adds up pulls its value, and what it is apart from that pull;
 * null for one that never competes: a kind that does not add, one authored to add to itself
 * (`stacking`), or one scoped to its own effect row. A flat amount or length pulls by its size, a
 * fraction by how far it is from 1, dice by their average. Any other value is read from the holder
 * (its ability modifier), so copies of it are equal.
 */
function modifierPotency(modifier: CharacterGrantFoldModifier, bound: boolean) {
  if (
    modifier.stacking === 'ADDITIVE' ||
    ![
      'BONUS',
      'PENALTY',
      'ADD_BONUS_DIE',
      'MULTIPLY',
      'ABILITY_MODIFIER_BONUS',
      'OPTIONAL_ABILITY_MODIFIER_BONUS'
    ].includes(modifier.modifierKind) ||
    (modifier.scope !== 'GLOBAL' && !bound)
  )
    return null
  const { payload, ...identity } = modifier
  const { amount, numerator, denominator, diceConfig, ...rest } = record(payload) ?? {}
  const strength =
    typeof diceConfig === 'string'
      ? dicePotency(diceConfig)
      : typeof numerator === 'number' && typeof denominator === 'number'
        ? Math.max(numerator, denominator) / Math.min(numerator, denominator)
        : typeof amount !== 'number'
          ? 0
          : 'unit' in rest
            ? modifierLengthFeet(payload)
            : amount
  return { strength, identity: { ...identity, payload: rest } }
}

/**
 * The modifier grants `effects` hold, each with the modifiers that count. The same effect held
 * more than once from separate uses does not add to itself: of the copies of one modifier, only
 * the most potent counts, and the next takes over when its effect ends, since nothing is stored.
 * Copies are the same authored Effect's same modifier on the same bound item, alike in everything
 * but strength (its domain, restrictions and what a pick resolved it to), so copies apply to the
 * same rolls and a stronger one never hides a weaker one that applies where it does not. A row's
 * own modifiers never compete: its nth copy meets another row's nth. Equal copies keep the first
 * in `effects` order. Only the modifiers `competes` accepts are compared, so a fold passes the
 * filter it reads by; the rest pass through.
 */
export function countingModifierGrants<T extends Pick<ActiveRuleEffectRecord, 'definition'>>(
  effects: readonly T[],
  competes: (modifier: CharacterGrantFoldModifier) => boolean
) {
  const strongest = new Map<string, { strength: number; ordinal: number }>()
  let ordinal = 0
  const grants = effects.flatMap((effect) => {
    const copies = new Map<string, number>()
    return effect.definition.stateContributions.flatMap((contribution) => {
      if (contribution.kind !== 'MODIFIER_GRANT') return []
      const { boundItem } = contribution
      const entries = contribution.modifiers.map((modifier) => {
        const potency = competes(modifier)
          ? modifierPotency(modifier, boundItem !== undefined)
          : null
        if (potency === null) return null
        const identity = canonicalizeJson([
          effect.definition.authoredEffectId,
          boundItem ?? null,
          potency.identity
        ])
        const copy = copies.get(identity) ?? 0
        copies.set(identity, copy + 1)
        const entry = { key: `${copy}:${identity}`, ordinal: ordinal++ }
        const held = strongest.get(entry.key)
        if (held === undefined || potency.strength > held.strength)
          strongest.set(entry.key, { strength: potency.strength, ordinal: entry.ordinal })
        return entry
      })
      return [{ effect, contribution, entries }]
    })
  })
  return grants.map(({ effect, contribution, entries }) => ({
    effect,
    contribution,
    modifiers: contribution.modifiers.filter((_, index) => {
      const entry = entries[index]
      return !entry || strongest.get(entry.key)?.ordinal === entry.ordinal
    })
  }))
}

/** The global active bonuses and penalties to one value domain whose domain `applies` accepts. */
function* activeBonusGrants(
  effects: readonly Pick<ActiveRuleEffectRecord, 'definition'>[],
  valueDomainCode: string,
  applies: DomainFilter
) {
  const reads = (modifier: CharacterGrantFoldModifier) =>
    modifier.valueDomainCode === valueDomainCode &&
    (modifier.modifierKind === 'BONUS' || modifier.modifierKind === 'PENALTY') &&
    modifier.scope === 'GLOBAL' &&
    applies(modifier.domain)
  for (const { modifiers } of countingModifierGrants(effects, reads)) {
    for (const modifier of modifiers) {
      if (reads(modifier))
        yield { sign: modifier.modifierKind === 'PENALTY' ? -1 : 1, payload: modifier.payload }
    }
  }
}

/**
 * The net of a holder's active fixed bonuses and penalties to one value domain, for the grants
 * whose domain `applies` accepts.
 */
export function activeFixedGrantTotal(
  effects: readonly Pick<ActiveRuleEffectRecord, 'definition'>[],
  valueDomainCode: string,
  applies: DomainFilter = () => true
): number {
  let total = 0
  for (const { sign, payload } of activeBonusGrants(effects, valueDomainCode, applies)) {
    if (payload === undefined || !('valueKind' in payload) || payload.valueKind !== 'FIXED')
      throw new Error(`An active ${valueDomainCode} grant must be a fixed amount.`)
    // A penalty is authored as a positive amount and subtracted once, here.
    total += sign * payload.amount
  }
  return total
}

type RolledDieGrant = {
  effectId: string
  grantId: string
  label: string
  payload: Extract<
    NonNullable<CharacterGrantFoldModifier['payload']>,
    { diceConfig: string; sign: unknown }
  >
}

/**
 * A holder's active global rolled-die grants to one value domain (D156), for the grants whose
 * domain `applies` accepts. Dice from different sources stack; one authored grant gives its most
 * potent die however many of its effects the holder carries (two casters' Bless), and that die's
 * row is the one an after-roll die spends (`countingModifierGrants`). A hidden source reads as
 * "Unseen source". Sorted by label, then grant, so every roll site and replay sees one order.
 * `timing` picks the dice that roll with the d20 or the after-roll dice a roller may add once the
 * d20 is seen.
 */
function activeRolledDieGrants(
  effects: readonly Pick<ActiveRuleEffectRecord, 'id' | 'definition'>[],
  valueDomainCode: 'ATTACK_ROLL' | 'SAVING_THROW_MODIFIER' | 'ABILITY_CHECK' | 'DAMAGE',
  applies: DomainFilter,
  timing: 'WITH_ROLL' | 'AFTER_ROLL' = 'WITH_ROLL'
): RolledDieGrant[] {
  const reads = (modifier: CharacterGrantFoldModifier) =>
    modifier.valueDomainCode === valueDomainCode &&
    modifier.modifierKind === 'ADD_BONUS_DIE' &&
    modifier.scope === 'GLOBAL' &&
    applies(modifier.domain) &&
    (record(modifier.payload)?.timing === 'AFTER_ROLL') === (timing === 'AFTER_ROLL')
  const dice: RolledDieGrant[] = []
  for (const { effect, contribution, modifiers } of countingModifierGrants(effects, reads)) {
    for (const modifier of modifiers) {
      const { payload } = modifier
      if (!reads(modifier)) continue
      if (payload === undefined || !('diceConfig' in payload && 'sign' in payload))
        throw new Error('An active rolled-die grant must carry its dice.')
      if ('diceScaling' in payload)
        throw new Error('An active rolled-die grant must have its die size settled when applied.')
      dice.push({
        effectId: effect.id,
        grantId: modifier.grantId,
        label: contribution.sourceHidden ? 'Unseen source' : contribution.sourceLabel,
        payload
      })
    }
  }
  return dice.sort((left, right) =>
    left.label === right.label
      ? left.grantId.localeCompare(right.grantId)
      : left.label.localeCompare(right.label)
  )
}

/** The dice a holder's active grants add to, or subtract from, one d20 test of a value domain. */
function activeRolledDice(
  effects: readonly Pick<ActiveRuleEffectRecord, 'id' | 'definition'>[],
  valueDomainCode: 'ATTACK_ROLL' | 'SAVING_THROW_MODIFIER' | 'ABILITY_CHECK',
  applies: DomainFilter
): D20AddedDieDto[] {
  return activeRolledDieGrants(effects, valueDomainCode, applies).map(
    ({ label, payload: { diceConfig, sign } }) => ({ label, ...rolledDiceOf(diceConfig), sign })
  )
}

/**
 * The dice active grants add to, or take from, one creature's damage to another (D156): the
 * dealer's own `HOLDER_DEALS` dice, then the `SOURCE_DEALS_TO_HOLDER` dice the damaged creature
 * holds from effects the dealer is the Encounter source of (the Hunter's Mark it placed). A grant
 * naming an attack domain covers only attacks of that domain; `attackDomain` is null for damage no
 * attack roll delivers. A die naming no damage type takes the damage it joins.
 */
export function activeDamageDice(input: {
  dealerActorId: string
  dealerEffects: readonly Pick<ActiveRuleEffectRecord, 'id' | 'definition'>[]
  targetEffects: readonly Pick<ActiveRuleEffectRecord, 'id' | 'definition'>[]
  attackDomain: string | null
}): DamageAddedDieDto[] {
  const placedByDealer = input.targetEffects.filter(
    ({ definition }) =>
      definition.origin.kind === 'ENCOUNTER' &&
      definition.origin.sourceActorId === input.dealerActorId
  )
  return [
    ...activeDamageDiceTo(input.dealerEffects, 'HOLDER_DEALS', input.attackDomain),
    ...activeDamageDiceTo(placedByDealer, 'SOURCE_DEALS_TO_HOLDER', input.attackDomain)
  ]
}

/**
 * The damage dice `effects` grant to one recipient: their holder's own damage (`HOLDER_DEALS`), or
 * their source's damage to that holder (`SOURCE_DEALS_TO_HOLDER`). See `activeDamageDice`.
 */
export function activeDamageDiceTo(
  effects: readonly Pick<ActiveRuleEffectRecord, 'id' | 'definition'>[],
  recipient: 'HOLDER_DEALS' | 'SOURCE_DEALS_TO_HOLDER',
  attackDomain: string | null
): DamageAddedDieDto[] {
  return activeRolledDieGrants(
    effects,
    'DAMAGE',
    (domain) => domain.attackDomain === undefined || domain.attackDomain === attackDomain
  ).flatMap(({ label, payload }) =>
    'recipient' in payload && payload.recipient === recipient
      ? [
          {
            label,
            ...rolledDiceOf(payload.diceConfig),
            sign: payload.sign,
            damageTypeId: 'damageTypeId' in payload ? payload.damageTypeId : null
          }
        ]
      : []
  )
}

/**
 * The dice a holder's active grants add to its attack rolls of one attack domain. A grant naming an
 * ability covers only attacks made with it (`attackAbility`).
 */
export function activeAttackRollDice(
  effects: readonly Pick<ActiveRuleEffectRecord, 'id' | 'definition'>[],
  attackDomain: string,
  attackAbility: string | null
): D20AddedDieDto[] {
  return activeRolledDice(
    effects,
    'ATTACK_ROLL',
    (domain) =>
      domain.attackDomain === attackDomain &&
      (domain.ability === undefined || domain.ability === attackAbility)
  )
}

/**
 * The dice a holder's active grants add to its saving throws with one ability (its code), or to an
 * ability-less save (a death save) when `abilityCode` is null. A grant naming no ability covers
 * every save; one naming an ability covers only that ability's saves.
 */
export function activeSavingThrowDice(
  effects: readonly Pick<ActiveRuleEffectRecord, 'id' | 'definition'>[],
  abilityCode: string | null
): D20AddedDieDto[] {
  return activeRolledDice(
    effects,
    'SAVING_THROW_MODIFIER',
    (domain) => domain.ability === undefined || domain.ability === abilityCode
  )
}

/**
 * The dice a holder's active grants add to its ability checks with one ability (its code), or to
 * an ability-less check when `abilityCode` is null. A grant naming no ability covers every check.
 */
export function activeAbilityCheckDice(
  effects: readonly Pick<ActiveRuleEffectRecord, 'id' | 'definition'>[],
  abilityCode: string | null
): D20AddedDieDto[] {
  return activeRolledDice(
    effects,
    'ABILITY_CHECK',
    (domain) => domain.ability === undefined || domain.ability === abilityCode
  )
}

/**
 * The after-roll dice a holder's active effects hold for an attack roll of one attack domain, made
 * with `attackAbility`: each is offered once the attack's d20 is seen, and the holder spends it by
 * ending its effect.
 */
export function activeAfterRollAttackRollDice(
  effects: readonly Pick<ActiveRuleEffectRecord, 'id' | 'definition'>[],
  attackDomain: string,
  attackAbility: string | null
) {
  return activeRolledDieGrants(
    effects,
    'ATTACK_ROLL',
    (domain) =>
      domain.attackDomain === attackDomain &&
      (domain.ability === undefined || domain.ability === attackAbility),
    'AFTER_ROLL'
  ).map(({ effectId, grantId, label, payload: { diceConfig, sign } }) => ({
    effectId,
    grantId,
    label,
    ...rolledDiceOf(diceConfig),
    sign
  }))
}

/**
 * The after-roll dice a holder's active effects hold for an ability check with one ability (or an
 * ability-less check when `abilityCode` is null): each is offered once the d20 is seen, and the
 * holder spends it by ending its effect.
 */
export function activeAfterRollAbilityCheckDice(
  effects: readonly Pick<ActiveRuleEffectRecord, 'id' | 'definition'>[],
  abilityCode: string | null
) {
  return activeRolledDieGrants(
    effects,
    'ABILITY_CHECK',
    (domain) => domain.ability === undefined || domain.ability === abilityCode,
    'AFTER_ROLL'
  ).map(({ effectId, grantId, label, payload: { diceConfig, sign } }) => ({
    effectId,
    grantId,
    label,
    ...rolledDiceOf(diceConfig),
    sign
  }))
}

/**
 * The after-roll dice a holder's active effects hold for a saving throw with one ability: each is
 * offered once the save's d20 is seen, and the holder spends it by ending its effect.
 */
export function activeAfterRollSavingThrowDice(
  effects: readonly Pick<ActiveRuleEffectRecord, 'id' | 'definition'>[],
  abilityCode: string | null
) {
  return activeRolledDieGrants(
    effects,
    'SAVING_THROW_MODIFIER',
    (domain) => domain.ability === undefined || domain.ability === abilityCode,
    'AFTER_ROLL'
  ).map(({ effectId, grantId, label, payload: { diceConfig, sign } }) => ({
    effectId,
    grantId,
    label,
    ...rolledDiceOf(diceConfig),
    sign
  }))
}

/** The label a Character grant source reads by: its authored record's or its item's. */
function characterGrantSourceLabel(
  registry: Pick<
    CharacterAssemblyRegistry,
    'features' | 'classes' | 'feats' | 'races' | 'backgrounds' | 'equipment'
  >,
  source: CharacterGrantFoldOutput['modifiers'][number]['source']
): string {
  const label =
    source.kind === 'AUTHORED'
      ? (registry.features[source.definitionId]?.label ??
        registry.feats[source.definitionId]?.label ??
        registry.classes[source.definitionId]?.label ??
        registry.races[source.definitionId]?.label ??
        registry.backgrounds?.[source.definitionId]?.label ??
        Object.values(registry.features)
          .flatMap((feature) => feature?.options ?? [])
          .find((option) => option.id === source.definitionId)?.label)
      : source.kind === 'EQUIPMENT_INSTANCE'
        ? registry.equipment[source.equipmentId]?.label
        : undefined
  return label ?? 'Character feature'
}

/**
 * The floor a holder's grants put on the d20 of one ability check: its active effects' and, for a
 * Character, its own unconditional feature grants' (Reliable Talent). The check is made with
 * `abilityCode`, or is ability-less when it is null; a grant naming no ability covers every check.
 * A grant may hold only for checks that add full proficiency or none (`proficiencyLevel`). Floors reduce to the highest, the lowest
 * source id breaking a tie, so every roll site and replay reads one source; null when none holds.
 */
export function abilityCheckMinimumRoll(input: {
  effects: readonly Pick<ActiveRuleEffectRecord, 'id' | 'definition'>[]
  /** A Character's grant fold and the registry that labels its sources; null for a Creature. */
  character: {
    grantFold: Pick<CharacterGrantFoldOutput, 'modifiers'>
    registry: Parameters<typeof characterGrantSourceLabel>[0]
  } | null
  abilityCode: string | null
  /** The proficiency the check adds; absent for none. */
  proficiencyLevel?: CharacterProficiencyLevelDto
}): D20MinimumRollDto | null {
  const { character, abilityCode, proficiencyLevel = 'NONE' } = input
  const candidates = [
    ...listActiveEffectGrants(input.effects).flatMap(
      ({ effectId, modifiers, sourceLabel, sourceHidden }) =>
        modifiers.map((modifier) => ({
          modifier,
          sourceId: effectId,
          label: () => (sourceHidden ? 'Unseen source' : sourceLabel)
        }))
    ),
    // The fold also carries the active effects' grants; those are read from the effects above.
    ...(character === null
      ? []
      : character.grantFold.modifiers.flatMap((modifier) =>
          modifier.source.kind === 'ACTIVE_EFFECT' || modifier.deferredRequirements.length > 0
            ? []
            : [
                {
                  modifier,
                  sourceId: modifier.sourceId,
                  label: () => characterGrantSourceLabel(character.registry, modifier.source)
                }
              ]
        ))
  ]
  let floor: D20MinimumRollDto | null = null
  for (const { modifier, sourceId, label } of candidates) {
    const { valueDomainCode, modifierKind, scope, domain, payload } = modifier
    if (
      valueDomainCode !== 'ABILITY_CHECK' ||
      modifierKind !== 'MINIMUM_ROLL' ||
      scope !== 'GLOBAL' ||
      (domain.ability !== undefined && domain.ability !== abilityCode) ||
      !checkProficiencyHolds(domain.proficiency, proficiencyLevel)
    )
      continue
    if (payload === undefined || !('amount' in payload))
      throw new Error('A minimum-roll grant must carry its amount.')
    if (
      floor === null ||
      payload.amount > floor.amount ||
      (payload.amount === floor.amount && sourceId < floor.sourceId)
    )
      floor = { amount: payload.amount, label: label(), sourceId }
  }
  return floor
}

/**
 * The net feet of a holder's active speed bonuses and penalties, for the grants whose domain
 * `applies` accepts. Each payload is a typed length, converted through the shared unit conversion;
 * one that is not is an invariant failure.
 */
export function activeSpeedGrantFeet(
  effects: readonly Pick<ActiveRuleEffectRecord, 'id' | 'definition'>[],
  applies: DomainFilter
): number {
  let feet = 0
  for (const { sign, payload } of activeBonusGrants(effects, 'SPEED', applies))
    feet += sign * modifierLengthFeet(payload)
  return feet
}

/** The amounts a holder's active global grants of one modifier kind carry for one value domain. */
export function activeGlobalAmounts(
  effects: readonly Pick<ActiveRuleEffectRecord, 'id' | 'definition'>[],
  valueDomainCode: string,
  modifierKind: 'SET_VALUE' | 'CAP_VALUE' | 'MINIMUM_VALUE'
): number[] {
  const amounts: number[] = []
  for (const { modifiers } of listActiveEffectGrants(effects)) {
    for (const modifier of modifiers) {
      const { payload } = modifier
      if (
        modifier.valueDomainCode === valueDomainCode &&
        modifier.modifierKind === modifierKind &&
        modifier.scope === 'GLOBAL' &&
        payload !== undefined &&
        'amount' in payload
      )
        amounts.push(payload.amount)
    }
  }
  return amounts
}

/**
 * The highest amount a holder's active global `SET_VALUE` grants set one value domain to, or null
 * when none do. Several grants setting the same value do not add (a second Action Surge on one turn
 * adds no third Action).
 */
export function activeSetValueGrantMaximum(
  effects: readonly Pick<ActiveRuleEffectRecord, 'id' | 'definition'>[],
  valueDomainCode: string
): number | null {
  const amounts = activeGlobalAmounts(effects, valueDomainCode, 'SET_VALUE')
  return amounts.length === 0 ? null : Math.max(...amounts)
}

/**
 * The lowest amount a holder's active global `CAP_VALUE` grants limit one value domain to, or null
 * when none do. Several caps do not add: the tightest applies.
 */
export function activeCapValueGrantMinimum(
  effects: readonly Pick<ActiveRuleEffectRecord, 'id' | 'definition'>[],
  valueDomainCode: string
): number | null {
  const amounts = activeGlobalAmounts(effects, valueDomainCode, 'CAP_VALUE')
  return amounts.length === 0 ? null : Math.min(...amounts)
}

/**
 * The critical-hit rules a Creature holder's active grants give its attacks of one attack domain:
 * the lowest threshold and the sum of the extra damage dice. A Character folds the same grants
 * through its policy instead.
 */
export function activeAttackCriticalRules(
  effects: readonly Pick<ActiveRuleEffectRecord, 'id' | 'definition'>[],
  attackDomain: string
): AttackCriticalRulesDto {
  const reads = (modifier: CharacterGrantFoldModifier) =>
    modifier.scope === 'GLOBAL' && modifier.domain.attackDomain === attackDomain
  return attackCriticalRules(
    countingModifierGrants(effects, reads).flatMap(({ modifiers }) => modifiers.filter(reads))
  )
}

/**
 * The effective maximum hit points the Sheet and the Encounter read, for any holder: a maximum
 * raised or lowered by its active fixed `HIT_POINTS_MAX` grants (Aid), kept to the share its
 * conditions leave it (`maximumFraction`, SPELLS-10.T1b), less every active reduction, never below
 * 0. A Character passes its grant-free policy maximum, so its grants count once.
 */
export function effectiveHitPointMaximum(
  maximum: number,
  effects: readonly Pick<ActiveRuleEffectRecord, 'id' | 'createdOrdinal' | 'definition'>[],
  /** Required so no caller can forget the share a condition holds; null is a whole maximum. */
  maximumFraction: HitPointMaximumFractionDto | null | undefined
): number {
  return reduceHitPointMaximum(
    applyHitPointMaximumFraction(
      Math.max(0, maximum + activeFixedGrantTotal(effects, 'HIT_POINTS_MAX')),
      maximumFraction
    ),
    listHitPointMaximumReductions(effects)
  )
}

/**
 * How far the effects an outcome leaves on its target raise that target's maximum hit points. The
 * outcome's own later results already see the raise (a SEQUENTIAL grant then heal, D156), though the
 * effects are written after the target's mechanics batch, so the batch takes it as an input
 * (`grantedMaximumHitPoints`). Only a raise counts, and only past what the effects the target
 * already `held` give it: a second equal Aid raises nothing, a stronger one the difference.
 */
export function createdHitPointMaximumRaise(
  held: readonly Pick<ActiveRuleEffectRecord, 'definition'>[],
  created: readonly Pick<ActiveRuleEffectRecord, 'definition'>[]
): number {
  return Math.max(
    0,
    activeFixedGrantTotal([...held, ...created], 'HIT_POINTS_MAX') -
      activeFixedGrantTotal(held, 'HIT_POINTS_MAX')
  )
}

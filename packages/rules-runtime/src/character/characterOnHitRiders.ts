import type { OptionalOnHitAuthored } from '@artificer-toolkit/shared/authored'
import type {
  CompiledEffectGroup,
  CompiledModifierGrant
} from '@artificer-toolkit/shared/compilers'

type CompiledEffectEntry = Extract<CompiledEffectGroup['entries'][number], { outcome: unknown }>
type DamageEntry = CompiledEffectEntry & { outcome: { effectKind: 'DAMAGE' } }

/** A passive Feature's `ON_HIT` outcomes, owed to every attack its trigger names. */
export type OnHitRider = {
  riderId: string
  /** The name of the Feature, option or feat that grants it: how the player tells riders apart. */
  label: string
  triggerCode: CompiledEffectGroup['invocation']['triggerCode']
  /** Present when the player chooses whether the rider applies (D123); absent when it always does. */
  optionalOnHit?: OptionalOnHitAuthored
  /** Present when only the attacks of this granted action's authored Effect offer the rider (a `GRANTED_ACTION_OPTION`). */
  grantedByEffectId?: string
  /** Present when the rider rides only the attacks of this sibling Feature (D164 Charge). */
  ridesFeatureId?: string
  /** Present when the rider rides only the casts of these Spells (G4); such a rider rides no other attack. */
  ridesSpellIds?: readonly string[]
  entries: readonly CompiledEffectEntry[]
}

function isOnHitOutcome(
  entry: CompiledEffectGroup['entries'][number]
): entry is CompiledEffectEntry {
  return 'outcome' in entry && entry.pathCode === 'ON_HIT'
}

/** The hit's own damage: a roll table's row is damage only when its face lands. */
function isOnHitDamage(entry: CompiledEffectGroup['entries'][number]): entry is DamageEntry {
  return (
    isOnHitOutcome(entry) &&
    entry.resolutionKind === 'DIRECT' &&
    entry.outcome.effectKind === 'DAMAGE'
  )
}

/** Names a rider whose owner carries no label, so the player can still read the offer. */
const UNLABELED_RIDER = 'On-hit effect'

/**
 * The `ON_HIT` outcomes of each passive Effect: they ride on the attack its trigger names. A rider
 * with a usage limit spends its owner's use (the Feature, option or feat that grants it), so
 * every Effect of that owner shares one.
 *
 * A passive Effect that a `GRANTED_ACTION_OPTION` modifier of the owner names is not an ordinary
 * rider: it is a free optional one, labelled by the modifier, that only the attacks of the granted
 * action's authored Effect offer (Open Hand Technique).
 */
export function collectOnHitRiders(
  effects: readonly CompiledEffectGroup[] | undefined,
  ownerId: string,
  label: string | undefined,
  modifiers?: readonly CompiledModifierGrant[]
): OnHitRider[] {
  const options = new Map(
    (modifiers ?? []).flatMap(({ valueDomainCode, domain, payload }) =>
      valueDomainCode === 'GRANTED_ACTION_OPTION' &&
      'grantedByEffectId' in domain &&
      payload &&
      'optionEffectId' in payload
        ? [
            [
              payload.optionEffectId,
              { label: payload.label, grantedByEffectId: domain.grantedByEffectId }
            ] as const
          ]
        : []
    )
  )
  return (effects ?? []).flatMap((effect) => {
    const option = options.get(effect.id)
    const entries = effect.entries
      .filter(isOnHitOutcome)
      .map((entry) => (entry.usage ? { ...entry, usageKey: ownerId } : entry))
    return effect.invocation.kind === 'PASSIVE' && entries.length > 0
      ? [
          {
            riderId: effect.id,
            label: option?.label ?? (label?.trim() || UNLABELED_RIDER),
            triggerCode: effect.invocation.triggerCode,
            ...(option
              ? {
                  optionalOnHit: { kind: 'FREE' as const },
                  grantedByEffectId: option.grantedByEffectId
                }
              : 'optionalOnHit' in effect.invocation && effect.invocation.optionalOnHit
                ? { optionalOnHit: effect.invocation.optionalOnHit }
                : {}),
            ...('ridesFeatureId' in effect.invocation && effect.invocation.ridesFeatureId
              ? { ridesFeatureId: effect.invocation.ridesFeatureId }
              : {}),
            ...('ridesSpellIds' in effect.invocation && effect.invocation.ridesSpellIds
              ? { ridesSpellIds: effect.invocation.ridesSpellIds }
              : {}),
            entries
          }
        ]
      : []
  })
}

/**
 * Merges the riders whose trigger the attack shares into its own `ON_HIT` outcomes, so one hit
 * resolves one outcome (an optional rider's entries are marked, and resolve only when chosen): resistance, critical doubling and the dice rows treat a rider exactly as
 * the weapon's own damage. A rider's roll table rides as one table beside them. A rider that names the triggering weapon's damage type takes the type
 * of the attack's first `ON_HIT` damage. An attack with no `ON_HIT` damage takes no rider.
 *
 * A rider scoped to one Feature rides only that Feature's attacks, and joins the result block of the
 * attack's first `ON_HIT` damage as one sequence with it, so its damage and its follow-up save
 * resolve as part of the hit (D164 Charge). A rider that calls a follow-up save joins the hit the
 * same way, scoped or not (Stunning Strike), and so does every rider of an attack whose own hit
 * calls one (a poisoned blade with Sneak Attack): the riders' damage is dealt before that save, which
 * stays the hit's last outcome. A rider scoped to Spells rides only the cast of one of
 * them, and `castSpellId` names the Spell a cast is of (a Feature's attack names none).
 */
export function mergeOnHitRiders<TEffect extends CompiledEffectGroup>(
  effect: TEffect,
  riders: readonly OnHitRider[],
  attackFeatureId: string | undefined,
  castSpellId?: string
): TEffect {
  if (effect.invocation.kind === 'PASSIVE') return effect
  const { triggerCode } = effect.invocation
  const matching = riders.filter(
    (rider) =>
      rider.triggerCode === triggerCode &&
      (rider.ridesFeatureId === undefined || rider.ridesFeatureId === attackFeatureId) &&
      (rider.ridesSpellIds === undefined ||
        (castSpellId !== undefined && rider.ridesSpellIds.includes(castSpellId)))
  )
  const [weaponDamage] = effect.entries
    .filter(isOnHitDamage)
    .filter((entry) => entry.outcome.damageTypeId !== undefined)
    .sort((left, right) => left.pathOrder - right.pathOrder || left.entryOrder - right.entryOrder)
  const weaponDamageTypeId = weaponDamage?.outcome.damageTypeId
  if (matching.length === 0 || !weaponDamage || weaponDamageTypeId === undefined) return effect
  const lastEntryOrder = Math.max(
    ...effect.entries.map((entry) => entry.entryOrder),
    weaponDamage.entryOrder
  )
  const ownSave = effect.entries.find(
    (entry) =>
      'outcome' in entry &&
      entry.outcome.effectKind === 'FOLLOW_UP_SAVE' &&
      entry.resultBlockId === weaponDamage.resultBlockId
  )
  // A Feature-scoped rider, or any rider beside a save the hit calls (its own or a rider's),
  // resolves as part of the hit.
  const joinsHit =
    ownSave !== undefined ||
    matching.some(
      (rider) =>
        rider.ridesFeatureId !== undefined ||
        rider.entries.some(
          (entry) =>
            entry.resolutionKind === 'DIRECT' && entry.outcome.effectKind === 'FOLLOW_UP_SAVE'
        )
    )
  // A Feature acquired from two sources collects twice; its rider still applies once.
  const merged = [
    ...new Map(
      matching.flatMap((rider) =>
        rider.entries.map((entry) => [entry.id, { rider, entry }] as const)
      )
    ).values()
  ].map(({ rider, entry }): CompiledEffectEntry => ({
    ...entry,
    // A rider's roll table stays one table of its own beside the hit's results.
    ...(entry.resolutionKind === 'DIRECT' && { pathGroupId: weaponDamage.pathGroupId }),
    pathOrder: weaponDamage.pathOrder,
    entryOrder: lastEntryOrder + entry.entryOrder,
    outcome: withWeaponDamageType(entry.outcome, weaponDamageTypeId),
    ...(rider.optionalOnHit
      ? {
          optionalRider: {
            riderId: rider.riderId,
            label: rider.label,
            cost: rider.optionalOnHit,
            ...(rider.grantedByEffectId ? { grantedByEffectId: rider.grantedByEffectId } : {})
          }
        }
      : {}),
    ...(joinsHit && entry.resolutionKind === 'DIRECT'
      ? { resultBlockId: weaponDamage.resultBlockId, groupKind: 'SEQUENTIAL' as const }
      : {})
  }))
  const sequenced = joinsHit
    ? effect.entries.map((entry) =>
        'resultBlockId' in entry && entry.resultBlockId === weaponDamage.resultBlockId
          ? { ...entry, groupKind: 'SEQUENTIAL' as const }
          : entry
      )
    : effect.entries
  if (!ownSave) return { ...effect, entries: [...sequenced, ...merged] }
  return {
    ...effect,
    entries: [
      ...sequenced.filter((entry) => entry.entryId !== ownSave.entryId),
      ...merged,
      { ...ownSave, entryOrder: Math.max(...merged.map((entry) => entry.entryOrder)) + 1 }
    ]
  }
}

function withWeaponDamageType(
  outcome: CompiledEffectEntry['outcome'],
  weaponDamageTypeId: string
): CompiledEffectEntry['outcome'] {
  if (outcome.effectKind !== 'DAMAGE' || !outcome.usesTriggeringWeaponDamageType) return outcome
  const { usesTriggeringWeaponDamageType: _riderChoice, ...named } = outcome
  return { ...named, damageTypeId: weaponDamageTypeId }
}

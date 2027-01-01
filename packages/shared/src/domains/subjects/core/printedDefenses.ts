import type { FeatureAuthored } from '#authored'
import type { DamageDefenseKind } from './creature.js'

/** What a restriction asks of the attack: one of these traits (`INCLUDE`), or none (`EXCLUDE`). */
export type AttackTraitRestriction = {
  constraint: 'INCLUDE' | 'EXCLUDE'
  traits: readonly string[]
}

/** One damage defense a stat block prints; absent `restriction`, it applies to all such damage. */
export type PrintedDamageDefense = {
  kind: DamageDefenseKind
  damageTypeIds: string[]
  restriction?: AttackTraitRestriction
}

/** What a stat block's four defense lines hold. */
export type PrintedDefenses = {
  damageDefenses: PrintedDamageDefense[]
  conditionImmunities: string[]
}

type HolderFeature = Pick<FeatureAuthored, 'description' | 'grants'>
type ModifierGrant = NonNullable<NonNullable<FeatureAuthored['grants']>['modifiers']>[number]

/** The damage defense each defense modifier grants. */
export const DEFENSE_KIND_BY_DOMAIN: Readonly<Record<string, DamageDefenseKind>> = {
  DAMAGE_VULNERABILITY: 'VULNERABILITY',
  DAMAGE_RESISTANCE: 'RESISTANCE',
  DAMAGE_IMMUNITY: 'IMMUNITY'
}

/** A restriction that asks only for attack traits, which a stat block has words for; else null. */
function attackTraitRestriction({ restrictions }: ModifierGrant): AttackTraitRestriction | null {
  const [context, ...otherContexts] = restrictions?.groups.flatMap((group) => group.contexts) ?? []
  const [condition, ...otherConditions] = context?.conditions ?? []
  return otherContexts.length === 0 &&
    otherConditions.length === 0 &&
    condition?.kind === 'PREDICATE' &&
    condition.predicateCode === 'SOURCE_TRAIT' &&
    condition.authoringModeKind === 'SELECTED'
    ? { constraint: condition.constraint, traits: condition.traits }
    : null
}

/**
 * What a modifier puts on its holder's defense lines, or null for one the lines leave out: a damage
 * defense against every source or against some attacks, or an unrestricted condition immunity. A
 * condition does not come from an attack, so the lines have no words for a restricted immunity to one.
 */
function printedDefense(modifier: ModifierGrant): PrintedDefenses | null {
  const { payload } = modifier
  if (modifier.modifierKind !== 'ADD_OPTION' || modifier.scope !== 'GLOBAL' || !payload) return null
  const restricted = (modifier.restrictions?.groups.length ?? 0) > 0
  if (modifier.valueDomainCode === 'CONDITION_IMMUNITY')
    return !restricted && 'conditionTypeIds' in payload
      ? { damageDefenses: [], conditionImmunities: payload.conditionTypeIds }
      : null
  const kind = DEFENSE_KIND_BY_DOMAIN[modifier.valueDomainCode]
  if (!kind || !('damageTypeIds' in payload)) return null
  if ('sourceEffectIds' in payload && payload.sourceEffectIds?.length) return null
  const restriction = restricted ? attackTraitRestriction(modifier) : undefined
  return restriction === null
    ? null
    : {
        damageDefenses: [
          { kind, damageTypeIds: payload.damageTypeIds, ...(restriction && { restriction }) }
        ],
        conditionImmunities: []
      }
}

/** The defense lines of a stat block, read from its features' modifiers whatever they are called. */
export function printedDefenses(
  features: readonly Pick<FeatureAuthored, 'grants'>[]
): PrintedDefenses {
  const printed = features.flatMap(({ grants }) =>
    (grants?.modifiers ?? []).flatMap((modifier) => printedDefense(modifier) ?? [])
  )
  return {
    damageDefenses: printed.flatMap(({ damageDefenses }) => damageDefenses),
    conditionImmunities: [
      ...new Set(printed.flatMap(({ conditionImmunities }) => conditionImmunities))
    ]
  }
}

const isEmpty = (value: unknown): boolean =>
  value === undefined || value === null || (Array.isArray(value) && value.length === 0)

/**
 * Whether the defense lines already say all a feature does: it has no description, and every
 * mechanic it holds is printed there. A stat block lists it nowhere else.
 */
export function isPrintedAsDefenses(feature: HolderFeature): boolean {
  const { description, grants, ...mechanics } = feature
  const { modifiers = [], ...otherGrants } = grants ?? {}
  const named = new Set(['id', 'label', 'order', 'availableAtLevel'])
  return (
    !description?.trim() &&
    modifiers.length > 0 &&
    modifiers.every((modifier) => printedDefense(modifier) !== null) &&
    Object.values(otherGrants).every(isEmpty) &&
    Object.entries(mechanics).every(([key, value]) => named.has(key) || isEmpty(value))
  )
}

function formatAndList(values: readonly string[]): string {
  if (values.length <= 2) return values.join(' and ')
  return `${values.slice(0, -1).join(', ')}, and ${values.at(-1)}`
}

/** The attacks a restriction leaves, as printed: "nonmagical attacks that aren't silvered". */
function printRestrictedAttacks({ constraint, traits }: AttackTraitRestriction): string {
  const words = traits.map((trait) => trait.toLowerCase())
  if (constraint === 'INCLUDE') return `${words.join(' or ')} attacks`
  const others = words.filter((word) => word !== 'magical')
  return `${words.includes('magical') ? 'nonmagical ' : ''}attacks${
    others.length > 0 ? ` that aren't ${others.join(' or ')}` : ''
  }`
}

/**
 * The options one restricted grant names, as a stat block prints them: "Bludgeoning, piercing, and
 * slashing from nonmagical attacks". A restriction a stat block has no words for is null.
 */
export function printRestrictedOptions(
  labels: readonly string[],
  restriction: AttackTraitRestriction | null
): string {
  const text = `${formatAndList(labels.map((label) => label.toLowerCase()))} from ${
    restriction ? printRestrictedAttacks(restriction) : 'some sources'
  }`
  return text.charAt(0).toUpperCase() + text.slice(1)
}

/**
 * A stat block's defenses of one kind: the damage types it always applies to, and each defense
 * limited to some attacks as it is printed ("Bludgeoning, piercing, and slashing from nonmagical
 * attacks that aren't silvered"). A damage type with no label is left out.
 */
export function printedDamageDefenses(
  defenses: readonly PrintedDamageDefense[],
  kind: DamageDefenseKind,
  damageTypeLabel: (damageTypeId: string) => string | undefined
): { damageTypes: string[]; limited: string[] } {
  const printed: { damageTypes: string[]; limited: string[] } = { damageTypes: [], limited: [] }
  for (const defense of defenses) {
    if (defense.kind !== kind) continue
    const labels = defense.damageTypeIds.flatMap((id) => damageTypeLabel(id) ?? [])
    if (labels.length === 0) continue
    if (defense.restriction)
      printed.limited.push(printRestrictedOptions(labels, defense.restriction))
    else printed.damageTypes.push(...labels)
  }
  return printed
}

/** The stat block line of one kind of defense: plain types first, then each limited defense. */
export function printDamageDefenses(...args: Parameters<typeof printedDamageDefenses>): string {
  const { damageTypes, limited } = printedDamageDefenses(...args)
  return [damageTypes.join(', '), ...limited].filter(Boolean).join('; ')
}

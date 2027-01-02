import { normalizeCharacterGrantRestrictions } from '@artificer-toolkit/rules-runtime/character/characterGrantFoldRestrictionFacts'
import { MANIFEST_BEHAVIOR_RESTRICTIONS_MESSAGE } from '@artificer-toolkit/schema/effects/path'
import { jsonValueSchema, type JsonValue } from '@artificer-toolkit/schema/projections/identity'
import { damageDefenseBypassCodeSchema } from '@artificer-toolkit/schema/shared/enums'
import { sourceTraitRestriction } from '@artificer-toolkit/source-data/srd/classes/mechanics.js'
import { defenseGrants, defensesFeature } from '@artificer-toolkit/source-data/srd/defenseGrants.js'
import {
  SRD_ABILITY_DEFINITION_IDS,
  SRD_CHALLENGE_RATINGS
} from '@artificer-toolkit/source-data/srd/vocabulary.js'
import {
  canonicalizeRuleDocument,
  checksumCanonicalRuleDocument
} from '@artificer-toolkit/shared/rules/checksum'
import {
  DND5E_LEGENDARY_ACTION_LIFECYCLE_DEFINITION_ID,
  DND5E_LEGENDARY_RESISTANCE_LIFECYCLE_DEFINITION_ID
} from '@artificer-toolkit/schema/shared/encounterLifecycle'
import { postgresUuidSchema } from '@artificer-toolkit/schema/shared/postgresUuid'
import { castingTimeDtoSchema } from '@artificer-toolkit/schema/subjects/castingTime'
import type { CastingTimeAuthored, FacetAuthored } from '@artificer-toolkit/shared/authored'
import { castingActivation, repeatedFixedPaths } from '@artificer-toolkit/shared/compilers'
import {
  type CheckProficiencyCode,
  CONTEXT_SELECTION,
  type FeatureHolder,
  facetPlaceIssues,
  NODE_SUBJECT_OPTIONS,
  unreadFeatureParts,
  VEHICLE_CATEGORY_OPTIONS,
  pathFacetPlace,
  type DamageDefenseKind,
  type FacetPlace
} from '@artificer-toolkit/shared/core'
import { v5 as uuidv5 } from 'uuid'
import * as z from 'zod/mini'

/** The key each entry-list selection kind used before every kind kept its entries in `results`. */
const FORMER_ENTRY_LIST: Record<string, string> = {
  CHOICE: 'options',
  ROLL_TABLE: 'rows',
  HIT_POINT_TIERS: 'rows'
}

export function isRecord(value: JsonValue | undefined): value is { [key: string]: JsonValue } {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function converted(value: JsonValue, isEntry: boolean): JsonValue {
  if (Array.isArray(value)) return value.map((item) => converted(item, false))
  if (!isRecord(value)) return value

  const entryList =
    typeof value.selectionKind === 'string' ? FORMER_ENTRY_LIST[value.selectionKind] : undefined
  const result: { [key: string]: JsonValue } = {}
  const put = (key: string, next: JsonValue) => {
    if (key in result) throw new Error(`A path or entry holds \`${key}\` twice.`)
    result[key] = next
  }
  for (const [key, child] of Object.entries(value)) {
    if (key === 'resultBlock' && isRecord(child)) {
      const block = converted(child, false) as { [key: string]: JsonValue }
      put(isEntry ? 'resultBlocks' : 'results', [{ ...block, order: block.order ?? 1 }])
    } else if (key === entryList && Array.isArray(child))
      put(
        'results',
        child.map((entry) => converted(entry, true))
      )
    else if (key === 'results' && entryList !== undefined && Array.isArray(child))
      put(
        key,
        child.map((entry) => converted(entry, true))
      )
    else put(key, converted(child, false))
  }
  return result
}

/** `paths` with each group of repeated FIXED paths as its first path, holding every block in order. */
function mergedPaths(paths: { [key: string]: JsonValue }[]): JsonValue[] {
  const repeatable = paths.filter(
    (
      path
    ): path is { id: string; selectionKind: string; results: { [key: string]: JsonValue }[] } =>
      typeof path.id === 'string' &&
      typeof path.selectionKind === 'string' &&
      Array.isArray(path.results) &&
      path.results.every(isRecord)
  )
  if (repeatable.length !== paths.length) return paths
  const groups = repeatedFixedPaths(repeatable)
  if (groups.length === 0) return paths
  const keptIdByRemovedId = new Map<string, string>()
  const resultsByKeptIndex = new Map<number, JsonValue[]>()
  for (const [first = 0, ...rest] of groups) {
    const blocks = [first, ...rest].flatMap((index) =>
      [...repeatable[index]!.results].sort(
        (left, right) => (Number(left.order) || 0) - (Number(right.order) || 0)
      )
    )
    resultsByKeptIndex.set(
      first,
      blocks.map((block, index) => ({ ...block, order: index + 1 }))
    )
    for (const index of rest) keptIdByRemovedId.set(repeatable[index]!.id, repeatable[first]!.id)
  }
  const withOfferPaths = (value: JsonValue): JsonValue => {
    if (Array.isArray(value)) return value.map(withOfferPaths)
    if (!isRecord(value)) return value
    const result = Object.fromEntries(
      Object.entries(value).map(([key, child]) => [key, withOfferPaths(child)])
    )
    if (result.kind !== 'REPEAT_SOURCE_PATH' || !Array.isArray(result.pathIds)) return result
    const pathIds = result.pathIds.map((id) =>
      typeof id === 'string' ? (keptIdByRemovedId.get(id) ?? id) : id
    )
    return { ...result, pathIds: [...new Set(pathIds)] }
  }
  return repeatable.flatMap((path, index) =>
    keptIdByRemovedId.has(path.id)
      ? []
      : [withOfferPaths({ ...path, results: resultsByKeptIndex.get(index) ?? path.results })]
  )
}

/** `value` with the repeated FIXED paths of every authored effect in it merged. */
function mergeRepeatedPaths(value: JsonValue): JsonValue {
  if (Array.isArray(value)) return value.map(mergeRepeatedPaths)
  if (!isRecord(value)) return value
  const result = Object.fromEntries(
    Object.entries(value).map(([key, child]) => [key, mergeRepeatedPaths(child)])
  )
  return isRecord(result.invocation) && Array.isArray(result.paths) && result.paths.every(isRecord)
    ? { ...result, paths: mergedPaths(result.paths) }
    : result
}

const FAILED_BY_ROW_NAMESPACE = '5f0c6a7e-3b1d-5d52-9a53-0d6f0b7f2f41'

/** `value` with every id it declares replaced, and every mention of one following it. */
function withFreshIds<T extends JsonValue>(value: T, freshId: (id: string) => string): T {
  const fresh = new Map<JsonValue, string>()
  const declare = (child: JsonValue): void => {
    if (Array.isArray(child)) child.forEach(declare)
    else if (isRecord(child)) {
      if (typeof child.id === 'string') fresh.set(child.id, freshId(child.id))
      Object.values(child).forEach(declare)
    }
  }
  const renamed = (child: JsonValue): JsonValue => {
    if (Array.isArray(child)) return child.map(renamed)
    if (!isRecord(child)) return fresh.get(child) ?? child
    return Object.fromEntries(Object.entries(child).map(([key, entry]) => [key, renamed(entry)]))
  }
  declare(value)
  return renamed(value) as T
}

/** The blocks of the row a failure margin rider becomes: what the failure did, and the rider's conditions. */
function marginRowBlocks(
  blocks: { [key: string]: JsonValue }[],
  carrier: number,
  rider: { [key: string]: JsonValue },
  freshId: (id: string) => string
): JsonValue[] {
  const restated = withFreshIds(blocks, freshId)
  const block = restated[carrier]!
  const outcomes = listOf(rider.outcomes)
  const endTriggers = isRecord(rider.lifecycle) ? listOf(rider.lifecycle.endTriggers) : []
  const held = listOf(block.outcomes)
  // Conditions that share the failure's duration and nothing else are one result with its own.
  if (
    endTriggers.length === 0 &&
    held.every((outcome) => isRecord(outcome) && outcome.effectKind === 'CONDITION')
  )
    return restated.map((other) =>
      other === block
        ? { ...block, resultKind: 'SEQUENCE', outcomes: [...held, ...outcomes] }
        : other
    )
  const duration = blocks[carrier]!.duration
  const turnAnchor = isRecord(block.lifecycle) ? block.lifecycle.turnAnchor : undefined
  return [
    ...restated,
    {
      id: freshId('rider-block'),
      order: Math.max(...restated.map((other) => Number(other.order) || 0)) + 1,
      resultKind: outcomes.length > 1 ? 'SEQUENCE' : 'SINGLE',
      ...(duration !== undefined && {
        duration: withFreshIds(duration, (id) => freshId(`rider-duration:${id}`))
      }),
      ...((turnAnchor !== undefined || endTriggers.length > 0) && {
        lifecycle: {
          ...(turnAnchor !== undefined && { turnAnchor }),
          ...(endTriggers.length > 0 && { endTriggers })
        }
      }),
      outcomes
    }
  ]
}

/**
 * A result (a block, a branch or a row) whose follow-up saves carried a failure margin rider, with
 * each such failure picking its outcomes by Failed By. The rider's conditions were held for the
 * result's duration and ended on events of their own, so every condition of the two rows now states
 * that duration and each of the rider's its events, and the result states none. `TURN` becomes
 * `ROUND`, which counts the same turns as the result's did: a condition's own `TURN` also counts the
 * turn it is made in. With no duration nothing held the conditions, so their events and link were
 * never read and go. So does a rider on a later save, which was never read either.
 */
function withFollowUpRows(result: { [key: string]: JsonValue }): { [key: string]: JsonValue } {
  const outcomes = listOf(result.outcomes)
  const carries = (outcome: JsonValue) =>
    isRecord(outcome) &&
    outcome.effectKind === 'FOLLOW_UP_SAVE' &&
    isRecord(outcome.failureMarginRider)
  if (!outcomes.some(carries)) return result
  const { duration, ...untimed } = result
  const held = isRecord(duration)
    ? { ...duration, ...(duration.durationKind === 'TURN' && { durationKind: 'ROUND' }) }
    : undefined
  const readsMargin = (save: { [key: string]: JsonValue }) =>
    save.timing === undefined || save.timing === 'IMMEDIATE'
  const converted = outcomes.map((outcome) => {
    if (!carries(outcome) || !isRecord(outcome)) return outcome
    const { failureMarginRider: rider, ...save } = outcome
    return isRecord(rider) && readsMargin(save)
      ? { ...save, onFailure: followUpRows(save, rider, held) }
      : save
  })
  const moved = outcomes.some(
    (outcome) => carries(outcome) && isRecord(outcome) && readsMargin(outcome)
  )
  return { ...(moved ? untimed : result), outcomes: converted }
}

/** The failure of a save that carried `rider`, each condition of its rows lasting `duration`. */
function followUpRows(
  save: { [key: string]: JsonValue },
  rider: { [key: string]: JsonValue },
  duration: { [key: string]: JsonValue } | undefined
): { [key: string]: JsonValue } {
  const freshId = (id: string) =>
    uuidv5(`${String(save.id)}:${String(rider.id)}:${id}`, FAILED_BY_ROW_NAMESPACE)
  const timed = (condition: JsonValue, added: { [key: string]: JsonValue } = {}): JsonValue =>
    isRecord(condition) && condition.effectKind === 'CONDITION' && duration && !condition.duration
      ? {
          ...condition,
          duration: withFreshIds(duration, (id) => freshId(`${String(condition.id)}:${id}`)),
          ...added
        }
      : condition
  const { kind: _kind, ...failure } =
    isRecord(save.onFailure) && save.onFailure.kind === 'OUTCOMES'
      ? save.onFailure
      : { kind: 'OUTCOMES', endCurrent: false, resultKind: 'SINGLE', outcomes: [] }
  const band = { ...failure, outcomes: listOf(failure.outcomes).map((outcome) => timed(outcome)) }
  // The restated failure has ids of its own, which a rider that ended with one of its conditions names.
  const restated = withFreshIds(
    { ...band, ...(rider.endsWithOutcomeId !== undefined && { link: rider.endsWithOutcomeId }) },
    freshId
  ) as { [key: string]: JsonValue }
  const { link, ...base } = restated
  const endTriggers = isRecord(rider.lifecycle) ? listOf(rider.lifecycle.endTriggers) : []
  const added = listOf(rider.outcomes).map((condition) =>
    timed(condition, {
      ...(link !== undefined && { endsWithOutcomeId: link }),
      ...(endTriggers.length > 0 && { endTriggers })
    })
  )
  const outcomes = [...listOf(base.outcomes), ...added]
  const marginRow = {
    id: rider.id ?? freshId('margin-row'),
    ...(rider.failedBy !== undefined && { failedBy: rider.failedBy }),
    ...base,
    resultKind: outcomes.length > 1 ? 'SEQUENCE' : 'SINGLE',
    outcomes
  }
  return {
    kind: 'FAILED_BY_TIERS',
    results:
      rider.failedBy === 1
        ? [{ ...marginRow, order: 1 }]
        : [
            { id: freshId('base-row'), order: 1, failedBy: 1, ...band },
            { ...marginRow, order: 2 }
          ]
  }
}

/**
 * `value` with every failed save that carried a failure margin rider picking its result by Failed By
 * (RULES-9.5): a row every failure reaches, holding what the failure did, and a row at the rider's
 * margin that restates it with the rider's conditions. A follow-up save's failure does the same
 * (`withFollowUpRows`).
 */
function withFailedByRows(value: JsonValue): JsonValue {
  if (Array.isArray(value)) return value.map(withFailedByRows)
  if (!isRecord(value)) return value
  const result = withFollowUpRows(
    Object.fromEntries(Object.entries(value).map(([key, child]) => [key, withFailedByRows(child)]))
  )
  if (result.selectionKind !== 'FIXED' || !Array.isArray(result.results)) return result
  const blocks = result.results.filter(isRecord)
  const carrier = blocks.findIndex((block) => isRecord(block.failureMarginRider))
  const rider = blocks[carrier]?.failureMarginRider
  if (!isRecord(rider) || blocks.length !== result.results.length) return result
  const base = blocks.map((block) =>
    Object.fromEntries(Object.entries(block).filter(([key]) => key !== 'failureMarginRider'))
  )
  const freshId = (id: string) =>
    uuidv5(`${String(result.id)}:${String(rider.id)}:${id}`, FAILED_BY_ROW_NAMESPACE)
  const marginRow = {
    id: rider.id ?? freshId('margin-row'),
    ...(rider.failedBy !== undefined && { failedBy: rider.failedBy }),
    resultBlocks: marginRowBlocks(base, carrier, rider, freshId)
  }
  return {
    ...result,
    selectionKind: 'FAILED_BY_TIERS',
    results:
      rider.failedBy === 1
        ? [{ ...marginRow, order: 1 }]
        : [
            { id: freshId('base-row'), order: 1, failedBy: 1, resultBlocks: base },
            { ...marginRow, order: 2 }
          ]
  }
}

/** The casting time a spell states for the activation its casting effect was stored with. */
const CASTING_TIME_UNIT_BY_ACTIVATION: Record<string, string> = {
  ACTION: 'ACTION',
  BONUS_ACTION: 'BONUS_ACTION',
  REACTION: 'REACTION'
}

/** The `effectId` of every repeat offer held anywhere under `value`: Effects that are not cast. */
function offeredEffectIds(value: JsonValue): JsonValue[] {
  if (Array.isArray(value)) return value.flatMap(offeredEffectIds)
  if (!isRecord(value)) return []
  const nested = Object.values(value).flatMap(offeredEffectIds)
  return value.kind === 'REPEAT_SOURCE_PATH' && value.effectId !== undefined
    ? [value.effectId, ...nested]
    : nested
}

/**
 * What a casting time stored in rounds becomes (ADR 0044): the activation of the spell's casting
 * effect, which is its first activated Effect that no repeat offer names. A spell with none, or
 * whose casting effect is Free, is cast as an action. More than one round becomes 1 minute.
 */
function statedCastingTime(holder: { [key: string]: JsonValue }):
  | {
      label: string
      rounds: number
      castingTime: { [key: string]: JsonValue }
      reason: 'CASTING_EFFECT' | 'FREE_CASTING_EFFECT' | 'NO_CASTING_EFFECT' | 'SEVERAL_ROUNDS'
    }
  | undefined {
  const stored = holder.castingTime
  if (!isRecord(stored) || stored.unit !== 'ROUND') return undefined
  const rounds = typeof stored.amount === 'number' ? stored.amount : 1
  const subject = { label: typeof holder.label === 'string' ? holder.label : '', rounds }
  if (rounds > 1)
    return {
      ...subject,
      castingTime: { unit: 'MINUTE', amount: 1 },
      reason: 'SEVERAL_ROUNDS'
    }
  const effects = Array.isArray(holder.effects) ? holder.effects.filter(isRecord) : []
  const offered = new Set(offeredEffectIds(effects))
  const activation = effects
    .filter((effect) => !offered.has(effect.id ?? null))
    .map(({ invocation }) =>
      isRecord(invocation) && isRecord(invocation.activation)
        ? invocation.activation.code
        : undefined
    )
    .find((code) => typeof code === 'string')
  const unit = typeof activation === 'string' && CASTING_TIME_UNIT_BY_ACTIVATION[activation]
  return {
    ...subject,
    castingTime: { unit: unit || 'ACTION' },
    reason:
      activation === undefined
        ? 'NO_CASTING_EFFECT'
        : unit
          ? 'CASTING_EFFECT'
          : 'FREE_CASTING_EFFECT'
  }
}

/** `value` with every casting time stored in rounds stated as `statedCastingTime` gives it. */
function withStatedCastingTimes(value: JsonValue): JsonValue {
  if (Array.isArray(value)) return value.map(withStatedCastingTimes)
  if (!isRecord(value)) return value
  const result = Object.fromEntries(
    Object.entries(value).map(([key, child]) => [key, withStatedCastingTimes(child)])
  )
  const stated = statedCastingTime(result)
  return stated ? { ...result, castingTime: stated.castingTime } : result
}

/**
 * Every casting time `convertPathResults` restates in `value`, for the migration's report: the
 * spell's label, the rounds it was stored with, what it states now and why. `FREE_CASTING_EFFECT`
 * is a spell cast as an action whose casting effect keeps its Free activation.
 */
export function restatedCastingTimes(
  value: JsonValue
): NonNullable<ReturnType<typeof statedCastingTime>>[] {
  if (Array.isArray(value)) return value.flatMap(restatedCastingTimes)
  if (!isRecord(value)) return []
  const stated = statedCastingTime(value)
  return [...(stated ? [stated] : []), ...Object.values(value).flatMap(restatedCastingTimes)]
}

/**
 * The activation each casting effect of a spell document states, beside the one its casting time
 * gives it (D243). A casting effect is an activated Effect that no other Effect's repeat offer
 * names. A record that is no spell, or whose casting time a draft has not finished, has none.
 */
function statedCastingActivations(holder: { [key: string]: JsonValue }) {
  const castingTime = castingTimeDtoSchema.safeParse(holder.castingTime)
  if (!castingTime.success || !Array.isArray(holder.effects)) return []
  const inherited = castingActivation(castingTime.data)
  const effects = holder.effects
  return effects.flatMap((effect, index) => {
    if (!isRecord(effect) || !isRecord(effect.invocation)) return []
    const stated = effect.invocation.activation
    const offered = effects.some(
      (other) => other !== effect && offeredEffectIds(other).includes(effect.id ?? null)
    )
    if (!isRecord(stated) || offered) return []
    return [
      {
        index,
        code: stated.code ?? null,
        castingTime: castingTime.data,
        restated: stated.code === inherited.code && (stated.amount ?? 1) === 1
      }
    ]
  })
}

/**
 * `value` with every casting effect that restated its spell's casting time left to inherit it
 * (D243). One that states another activation keeps it: `keptCastingActivations` reports it.
 */
function withInheritedActivations(value: JsonValue): JsonValue {
  if (Array.isArray(value)) return value.map(withInheritedActivations)
  if (!isRecord(value)) return value
  const result = Object.fromEntries(
    Object.entries(value).map(([key, child]) => [key, withInheritedActivations(child)])
  )
  const restated = new Set(
    statedCastingActivations(result).flatMap(({ index, restated }) => (restated ? [index] : []))
  )
  if (restated.size === 0 || !Array.isArray(result.effects)) return result
  return {
    ...result,
    effects: result.effects.map((effect, index) => {
      if (!restated.has(index) || !isRecord(effect) || !isRecord(effect.invocation)) return effect
      return {
        ...effect,
        invocation: Object.fromEntries(
          Object.entries(effect.invocation).filter(([key]) => key !== 'activation')
        )
      }
    })
  }
}

/**
 * Every casting effect in the converted `value` that still states an activation, for the
 * migration's report: one that differs from its spell's casting time. The spell stays readable and
 * usable, and its author is asked to settle it when the spell is next published.
 */
export function keptCastingActivations(
  value: JsonValue
): { label: string; effect: number; activation: string; castingTime: CastingTimeAuthored }[] {
  if (Array.isArray(value)) return value.flatMap(keptCastingActivations)
  if (!isRecord(value)) return []
  return [
    ...statedCastingActivations(value).map(({ index, code, castingTime }) => ({
      label: typeof value.label === 'string' ? value.label : '',
      effect: index + 1,
      activation: String(code),
      castingTime
    })),
    ...Object.values(value).flatMap(keptCastingActivations)
  ]
}

/** The lowest restoring d6 roll each retired recharge rule record stood for (D245). */
const RETIRED_RECHARGE_RULE_ROLLS: Record<string, number> = {
  '00000000-0000-4000-8000-0000000000e6': 4,
  '00000000-0000-4000-8000-0000000000e8': 5,
  '00000000-0000-4000-8000-0000000000ea': 6
}

/**
 * `value` with no Feature naming a rule record (D245): what each record did is stated by the
 * Feature itself. A recharge record becomes a Recharge roll reset and its roll on the Feature's
 * uses; the legendary action record becomes the Start of turn reset it applied to the pool, whose
 * section already says what it is; the record that turned a failed save into a success becomes that
 * modifier, granted by the Feature. No other record was read from a Feature, so the rest are
 * dropped. A recharge rule on a Feature with no uses of its own cannot be mapped and throws, so the
 * migration reports it.
 */
function withStatedFeatureRules(value: JsonValue): JsonValue {
  if (Array.isArray(value)) return value.map(withStatedFeatureRules)
  if (!isRecord(value)) return value
  const result = Object.fromEntries(
    Object.entries(value).map(([key, child]) => [key, withStatedFeatureRules(child)])
  )
  const { ruleDefinitionIds: ruleIds, ...rest } = result
  if (!Array.isArray(ruleIds)) return result
  const charges = isRecord(result.charges) ? result.charges : undefined
  const rolls = ruleIds.flatMap((id) =>
    typeof id === 'string' && id in RETIRED_RECHARGE_RULE_ROLLS
      ? [RETIRED_RECHARGE_RULE_ROLLS[id]!]
      : []
  )
  if (rolls.length > 1 || (rolls.length === 1 && typeof charges?.resetKind !== 'string'))
    throw new Error('A recharge rule needs exactly one roll and uses of its own to restore.')
  const reset: Record<string, JsonValue> =
    rolls.length === 1
      ? { charges: { ...charges, resetKind: 'RECHARGE_ROLL', rechargeMinimumRoll: rolls[0]! } }
      : ruleIds.includes(DND5E_LEGENDARY_ACTION_LIFECYCLE_DEFINITION_ID) &&
          charges?.resetKind === 'MANUAL'
        ? { charges: { ...charges, resetKind: 'TURN_START' } }
        : {}
  if (!ruleIds.includes(DND5E_LEGENDARY_RESISTANCE_LIFECYCLE_DEFINITION_ID))
    return { ...rest, ...reset }
  // An authored Feature describes itself and holds its grants under `grants`; a compiled one lists them.
  const authored = typeof rest.description === 'string'
  const grants = isRecord(rest.grants) ? rest.grants : {}
  const held = authored ? grants.modifiers : rest.modifiers
  const modifiers = [
    ...(Array.isArray(held) ? held : []),
    {
      // Derived from the Feature, so every store that holds it gets the same grant.
      id: `${String(rest.id)}:failed-save-success`,
      order: Array.isArray(held) ? held.length : 0,
      grantKind: 'MODIFIER_GRANT',
      selectionKind: 'GRANTED',
      valueDomainCode: 'FAILED_SAVE_SUCCESS',
      modifierKind: 'ENABLE',
      scope: 'GLOBAL',
      domain: {}
    }
  ]
  return { ...rest, ...reset, ...(authored ? { grants: { ...grants, modifiers } } : { modifiers }) }
}

/** A damage or condition type of a System, which a defense stored as text is matched to. */
export type StoredDefenseType = {
  systemId: string
  kind: 'DAMAGE_TYPE' | 'CONDITION_TYPE'
  id: string
  code: string
  label: string
}

/** What reads defenses stored as text: the types of every System, and the System of the value. */
export type DefenseText = { defenseTypes: readonly StoredDefenseType[]; systemId?: string }

/** The kind each former plain list held. A stat block prints them in this order. */
const FORMER_DAMAGE_DEFENSE_LISTS: readonly [string, DamageDefenseKind][] = [
  ['damageVulnerabilities', 'VULNERABILITY'],
  ['damageResistances', 'RESISTANCE'],
  ['damageImmunities', 'IMMUNITY']
]
const FORMER_LIMITED_DAMAGE_DEFENSES = 'qualifiedDamageDefenses'
/** The one list the four above became before defenses were modifiers. */
const FORMER_DAMAGE_DEFENSES = 'damageDefenses'
const FORMER_CONDITION_IMMUNITIES = 'conditionImmunities'
const FORMER_DEFENSE_KEYS = new Set([
  ...FORMER_DAMAGE_DEFENSE_LISTS.map(([key]) => key),
  FORMER_LIMITED_DAMAGE_DEFENSES,
  FORMER_DAMAGE_DEFENSES,
  FORMER_CONDITION_IMMUNITIES
])

/** The text context of what `record` holds: a record with a System names it for its contents. */
const textWithin = (record: { [key: string]: JsonValue }, text: DefenseText): DefenseText =>
  typeof record.systemId === 'string' ? { ...text, systemId: record.systemId } : text

/** The type a stored entry names: its id, or the code or label of one its System has. */
function defenseTypeIdOf(
  entry: JsonValue,
  kind: StoredDefenseType['kind'],
  { defenseTypes, systemId }: DefenseText
) {
  if (typeof entry !== 'string') return undefined
  if (postgresUuidSchema.safeParse(entry).success) return entry
  const name = entry.trim().toLowerCase()
  return defenseTypes.find(
    (type) =>
      type.kind === kind &&
      type.systemId === systemId &&
      (type.code.toLowerCase() === name || type.label.toLowerCase() === name)
  )?.id
}

type UnmappedDefense = {
  kind: DamageDefenseKind | 'CONDITION_IMMUNITY' | 'NOT_CHOSEN'
  text: string
}

const bypassTraitsSchema = z.array(damageDefenseBypassCodeSchema)
const listOf = (value: JsonValue | undefined) => (Array.isArray(value) ? value : [])
const strings = (value: JsonValue | undefined) =>
  listOf(value).filter((entry) => typeof entry === 'string')

/**
 * The defense lines of a stat block that lists its defenses itself (D245), and the entries that name
 * no type of its System; undefined for a record with no such list. An unfinished draft can hold a
 * defense whose kind is not chosen: no modifier can state it, so one that names a type is unmapped.
 */
function formerDefenseRows(record: { [key: string]: JsonValue }, text: DefenseText) {
  if (!Object.keys(record).some((key) => FORMER_DEFENSE_KEYS.has(key))) return undefined
  const unmapped: UnmappedDefense[] = []
  const typeIds = (
    entries: readonly JsonValue[],
    type: StoredDefenseType['kind'],
    kind: UnmappedDefense['kind']
  ) => {
    const ids = new Set<string>()
    for (const entry of entries) {
      const id = defenseTypeIdOf(entry, type, text)
      if (id) ids.add(id)
      else unmapped.push({ kind, text: typeof entry === 'string' ? entry : JSON.stringify(entry) })
    }
    return [...ids]
  }
  const limited = listOf(record[FORMER_LIMITED_DAMAGE_DEFENSES])
  const entries: JsonValue[] = [
    ...FORMER_DAMAGE_DEFENSE_LISTS.flatMap(([key, kind]) => {
      const damageTypeIds = typeIds(listOf(record[key]), 'DAMAGE_TYPE', kind)
      return [
        ...(damageTypeIds.length > 0 ? [{ kind, damageTypeIds }] : []),
        ...limited.filter((entry) => isRecord(entry) && entry.kind === kind)
      ]
    }),
    ...limited.filter((entry) => isRecord(entry) && entry.kind === undefined),
    ...listOf(record[FORMER_DAMAGE_DEFENSES])
  ]
  const damageDefenses = entries.flatMap((entry) => {
    if (!isRecord(entry)) return []
    const kind = FORMER_DAMAGE_DEFENSE_LISTS.find(([, listed]) => listed === entry.kind)?.[1]
    const damageTypeIds = strings(entry.damageTypeIds)
    if (kind) {
      const bypassedBy = bypassTraitsSchema.parse(entry.bypassedBy ?? [])
      return [{ kind, damageTypeIds, ...(bypassedBy.length > 0 && { bypassedBy }) }]
    }
    if (damageTypeIds.length > 0)
      unmapped.push({ kind: 'NOT_CHOSEN', text: damageTypeIds.join(', ') })
    return []
  })
  return {
    damageDefenses,
    conditionTypeIds: typeIds(
      listOf(record[FORMER_CONDITION_IMMUNITIES]),
      'CONDITION_TYPE',
      'CONDITION_IMMUNITY'
    ),
    unmapped
  }
}

/** The list each defense modifier holds its types in, and the one type it held before. */
const DEFENSE_TYPE_LISTS: Record<
  string,
  { type: StoredDefenseType['kind']; former: string; list: string }
> = {
  DAMAGE_VULNERABILITY: { type: 'DAMAGE_TYPE', former: 'damageTypeId', list: 'damageTypeIds' },
  DAMAGE_RESISTANCE: { type: 'DAMAGE_TYPE', former: 'damageTypeId', list: 'damageTypeIds' },
  DAMAGE_IMMUNITY: { type: 'DAMAGE_TYPE', former: 'damageTypeId', list: 'damageTypeIds' },
  CONDITION_IMMUNITY: {
    type: 'CONDITION_TYPE',
    former: 'conditionTypeId',
    list: 'conditionTypeIds'
  }
}

/**
 * `modifier` with the one context of `added` in its restriction: every group it already had also
 * asks for it. An Active Effect holds a restriction as the grant fold reads it, and any other store
 * as authored.
 */
function withAddedRestriction(
  modifier: { [key: string]: JsonValue },
  added: FacetAuthored
): { [key: string]: JsonValue } {
  const held = modifier.restrictions
  if (Array.isArray(held)) {
    const [group] = normalizeCharacterGrantRestrictions(added)
    return {
      ...modifier,
      restrictions:
        held.length === 0
          ? [group!]
          : held.map((other) =>
              isRecord(other)
                ? { ...other, conditions: [...listOf(other.conditions), ...group!.conditions] }
                : other
            )
    }
  }
  const groups = isRecord(held) ? listOf(held.groups) : []
  const restrictions = jsonValueSchema.parse(added)
  if (!isRecord(held) || groups.length === 0) return { ...modifier, restrictions }
  const [context] = added.groups[0]!.contexts
  return {
    ...modifier,
    restrictions: {
      ...held,
      groups: groups.map((group, index) =>
        isRecord(group)
          ? {
              ...group,
              contexts: [
                ...listOf(group.contexts),
                jsonValueSchema.parse({
                  ...context,
                  id: `${context!.id}:${index}`,
                  order: listOf(group.contexts).length
                })
              ]
            }
          : group
      )
    }
  }
}

/** The rule records a saving throw modifier named for Concentration saves, and a movement reaction for its eligibility. */
const CONCENTRATION_SAVE_RULE_ID = '00000000-0000-4000-8000-0000000000c3'
const MOVEMENT_REACTION_RULE_ID = '00000000-0000-4000-8000-0000000000d1'

/**
 * A saving throw modifier that named the Concentration rule record restricted to saves made to keep
 * Concentration instead (D245). No restriction says what any other record meant, and dropping it
 * would widen the modifier to every save, so it throws and the migration reports the row.
 */
function withConcentrationSaveRestriction(modifier: { [key: string]: JsonValue }) {
  if (
    modifier.valueDomainCode !== 'SAVING_THROW_MODIFIER' ||
    !isRecord(modifier.domain) ||
    !('ruleDefinitionId' in modifier.domain)
  )
    return modifier
  const { ruleDefinitionId, ...domain } = modifier.domain
  const converted = { ...modifier, domain }
  if (ruleDefinitionId === null || ruleDefinitionId === '') return converted
  if (ruleDefinitionId !== CONCENTRATION_SAVE_RULE_ID)
    throw new Error(
      `A saving throw modifier names the rule record ${String(ruleDefinitionId)}, which no restriction states.`
    )
  const id = `${String(modifier.id)}:concentration-save`
  return withAddedRestriction(converted, {
    id,
    groups: [
      {
        id: `${id}:group`,
        order: 0,
        contexts: [
          {
            id: `${id}:context`,
            order: 0,
            subject: 'CHARACTER',
            conditions: [
              {
                id: `${id}:condition`,
                order: 0,
                kind: 'PREDICATE',
                constraint: 'INCLUDE',
                predicateCode: 'CONCENTRATION_SAVE'
              }
            ]
          }
        ]
      }
    ]
  })
}

/** What the retired capability records were called, since the seed no longer writes them. */
const RETIRED_CAPABILITY_LABELS: Record<string, string> = {
  '00000000-0000-4000-8000-0000000000d6': 'Breathing'
}
const FORMER_CAPABILITY_MODULE = 'TARGET_CAPABILITY_SUPPRESSION'
/** The keys a hold, its modules and its Active Effect listed stopped capabilities under. */
const holdsCapabilities = (record: { [key: string]: JsonValue }) =>
  record.kind === 'CONDITIONAL_TARGET_STATE' || record.kind === FORMER_CAPABILITY_MODULE
    ? 'capabilityDefinitionIds'
    : record.relationshipOutcomeId !== undefined
      ? 'capabilitySuppressions'
      : undefined

/**
 * `value` with no field naming an internal rule record (D245): a movement reaction names no
 * eligibility rule, a hold stops no capability, and a saving throw modifier is restricted to
 * Concentration saves (`withConcentrationSaveRestriction`). `removedRuleRecords` reports what this
 * leaves out.
 */
function withoutRuleRecords(value: JsonValue): JsonValue {
  if (Array.isArray(value))
    return value
      .filter((item) => !isRecord(item) || item.kind !== FORMER_CAPABILITY_MODULE)
      .map(withoutRuleRecords)
  if (!isRecord(value)) return value
  const capabilities = holdsCapabilities(value)
  return withConcentrationSaveRestriction(
    Object.fromEntries(
      Object.entries(value)
        .filter(([key]) => key !== 'eligibilityDefinitionId' && key !== capabilities)
        .map(([key, child]) => [key, withoutRuleRecords(child)])
    )
  )
}

/**
 * Every rule record the conversion removes from the stored `value` with no field that states it,
 * for the migration's report: each capability a hold stopped, and a movement reaction's rule when it
 * was not the one the System uses.
 */
export function removedRuleRecords(
  value: JsonValue,
  label = ''
): { label: string; kind: 'HELD_CAPABILITY' | 'MOVEMENT_REACTION_RULE'; text: string }[] {
  if (Array.isArray(value)) return value.flatMap((item) => removedRuleRecords(item, label))
  if (!isRecord(value)) return []
  const holder = typeof value.label === 'string' ? value.label : label
  const capabilities = holdsCapabilities(value)
  const suppressed = listOf(capabilities === undefined ? undefined : value[capabilities])
  const rule = value.eligibilityDefinitionId
  return [
    ...suppressed
      .flatMap((entry) => (isRecord(entry) ? listOf(entry.capabilityDefinitionIds) : [entry]))
      .map((id) => ({
        label: holder,
        kind: 'HELD_CAPABILITY' as const,
        text: RETIRED_CAPABILITY_LABELS[String(id)] ?? String(id)
      })),
    ...(typeof rule === 'string' && rule !== '' && rule !== MOVEMENT_REACTION_RULE_ID
      ? [{ label: holder, kind: 'MOVEMENT_REACTION_RULE' as const, text: rule }]
      : []),
    ...Object.values(value).flatMap((child) => removedRuleRecords(child, holder))
  ]
}

const XP_BY_CHALLENGE_RATING = new Map<string, readonly number[]>(
  SRD_CHALLENGE_RATINGS.map(({ id, xpChoices }) => [id, xpChoices])
)

/**
 * A stored System whose challenge ratings state the XP amounts a creature of each is worth
 * (RULES-10.T5), where they held one `xp` number. Throws for a rating whose amounts are not known.
 */
export function withRatingXpChoices(system: JsonValue): JsonValue {
  if (!isRecord(system) || !Array.isArray(system.challengeRatings))
    throw new Error('Stored System vocabulary is not readable.')
  return {
    ...system,
    challengeRatings: system.challengeRatings.map((rating) => {
      if (!isRecord(rating)) throw new Error('Stored challenge rating is not readable.')
      if (rating.xpChoices !== undefined) return rating
      const { xp: _xp, ...rest } = rating
      const xpChoices = XP_BY_CHALLENGE_RATING.get(String(rating.id))
      if (!xpChoices)
        throw new Error(
          `The XP of challenge rating "${String(rating.label)}" (${String(rating.id)}) is not known.`
        )
      return { ...rest, xpChoices: [...xpChoices] }
    })
  }
}

/** A creature's typed XP and the amounts its challenge rating gives; undefined for anything else. */
function typedXp(record: { [key: string]: JsonValue }) {
  if (!isRecord(record.abilityScores) || typeof record.xp !== 'number') return undefined
  return { xp: record.xp, ratingXp: XP_BY_CHALLENGE_RATING.get(String(record.challengeRatingId)) }
}

/**
 * `value` with no creature stating the XP its challenge rating fills in (RULES-10). Any other amount
 * is its author's own and stays, unless the creature has no rating, where no form offers XP;
 * `removedValues` reports that one.
 */
function withoutTypedXp(value: JsonValue): JsonValue {
  if (Array.isArray(value)) return value.map(withoutTypedXp)
  if (!isRecord(value)) return value
  const typed = typedXp(value)
  const isFilledIn = typed?.ratingXp?.length === 1 && typed.ratingXp[0] === typed.xp
  return Object.fromEntries(
    Object.entries(value)
      .filter(([key]) => key !== 'xp' || !typed || (typed.ratingXp && !isFilledIn))
      .map(([key, child]) => [key, withoutTypedXp(child)])
  )
}

/** The modifier domains and kinds publication always refused and nothing read, now out of the format. */
const RETIRED_VALUE_DOMAINS: readonly JsonValue[] = [
  'ATTRIBUTE',
  'CHARGE_LIMIT',
  'DURATION',
  'MOVEMENT_MODE',
  'PROFICIENCY_BONUS',
  'SHAPE',
  'SPELLS_KNOWN',
  'SPELLS_PREPARED',
  'SPELL_SLOT_COUNT',
  'SPELL_SLOT_LEVEL_MAX',
  'TEMPORARY_HIT_POINTS'
]
const RETIRED_MODIFIER_KINDS: readonly JsonValue[] = [
  'MODIFY_CHARGE_LIMIT',
  'REPLACE_DAMAGE_TYPE',
  'REPLACE_DURATION_KIND',
  'REPLACE_SHAPE_KIND'
]
const isRetiredModifier = (record: { [key: string]: JsonValue }) =>
  RETIRED_VALUE_DOMAINS.includes(record.valueDomainCode ?? null) ||
  RETIRED_MODIFIER_KINDS.includes(record.modifierKind ?? null)

/** The facet conditions no longer in the format: nothing evaluated them, or nearly nothing did. */
const RETIRED_PREDICATES: readonly JsonValue[] = [
  'ARMOR_CLASS',
  'CHARGE_LIMIT_KIND',
  'CHARGE_RESET_KIND',
  'CONDITION_TYPE',
  'CREATURE_CATEGORY',
  'CREATURE_IS_COMPANION',
  'CREATURE_IS_MOUNT',
  'DURATION',
  'RANGE',
  'SAVING_THROW_ABILITY',
  'SAVING_THROW_ABILITY_BONUS',
  'SAVING_THROW_DC',
  'SKILL_SCORE',
  'SPELLCASTING',
  'SPELLCASTING_ABILITY',
  'VEHICLE_CATEGORY',
  'VEHICLE_SIZE'
]

const recordsOf = (value: JsonValue | undefined) => listOf(value).filter(isRecord)

/** The grants whose Restrictions nothing read, so the grant always applied and still does. */
const UNRESTRICTED_GRANT_KINDS: readonly JsonValue[] = [
  'FEAT_GRANT',
  'PROFICIENCY_GRANT',
  'SENSE_GRANT'
]
const holdsUnreadRestrictions = (record: { [key: string]: JsonValue }) =>
  UNRESTRICTED_GRANT_KINDS.includes(record.grantKind ?? null) && record.restrictions !== undefined

/** The place of each facet `record` holds, by the field that holds it. */
function facetPlacesOf(
  record: { [key: string]: JsonValue },
  isOption: boolean
): Record<string, FacetPlace | null> {
  const restrictions = (): FacetPlace | null => {
    if (record.valueDomainCode !== undefined) return 'MODIFIER_GRANT'
    if (record.grantKind === 'SPELL_GRANT') return 'SPELL_GRANT'
    if (typeof record.pathCode === 'string') return pathFacetPlace(record.pathCode)
    if (record.kind === 'BASIC_ACTION') return 'BASIC_ACTION'
    if (isOption) return 'FEATURE_OPTION'
    return record.category === undefined ? 'FEATURE' : 'ITEM'
  }
  return {
    restrictions: restrictions(),
    filters: record.grantKind === 'SPELL_GRANT' ? 'SPELL_FILTER' : null,
    requirements: 'ITEM_EFFECT',
    eligibility: 'STARTING_EQUIPMENT'
  }
}

const text = (value: JsonValue | undefined) => (typeof value === 'string' ? value : undefined)

/** The one choice the two proficiency toggles of an ability check modifier became, if it set one. */
function checkProficiency(
  { proficientOnly, unproficientOnly }: { [key: string]: JsonValue },
  holder: string
): { proficiency?: CheckProficiencyCode } {
  if (proficientOnly === true && unproficientOnly === true)
    throw new Error(
      `"${holder}": a modifier on checks that both add proficiency and add none covers no check. Remove one first.`
    )
  if (proficientOnly === true) return { proficiency: 'PROFICIENT' }
  return unproficientOnly === true ? { proficiency: 'NOT_PROFICIENT' } : {}
}

/** What holds `record`'s features, when that is a Creature or a Vehicle; its stored record has no kind. */
function featureHolderOf(record: { [key: string]: JsonValue }): FeatureHolder | null {
  if (!Array.isArray(record.features)) return null
  if (isRecord(record.abilityScores)) return 'CREATURE'
  return VEHICLE_CATEGORY_OPTIONS.some(({ code }) => code === record.category) ? 'VEHICLE' : null
}

/** The parts of a Creature's or a Vehicle's features that nothing read, each with the record it is on. */
function unreadPartsOf(holder: FeatureHolder, features: readonly { [key: string]: JsonValue }[]) {
  const partsOf = ({ restrictions, grants, effects, ...rest }: { [key: string]: JsonValue }) => ({
    ...rest,
    restrictions,
    ...(isRecord(grants) && { grants }),
    effects: recordsOf(effects).map(({ paths, ...effect }) => ({
      ...effect,
      paths: recordsOf(paths).map((path) => ({
        ...path,
        pathCode: text(path.pathCode),
        restrictions: path.restrictions
      }))
    }))
  })
  return unreadFeatureParts(
    holder,
    features.map((feature) => ({
      ...partsOf(feature),
      options: recordsOf(feature.options).map(partsOf)
    }))
  ).map(({ path, message }) => {
    const feature = features[Number(path[0])]!
    const owner = path[1] === 'options' ? recordsOf(feature.options)[Number(path[2])]! : feature
    return { owner, message, grantKey: path.at(-2) === 'grants' ? String(path.at(-1)) : null }
  })
}

/**
 * A Creature or a Vehicle without the grants of its features that nothing read; `removedValues`
 * reports them. A restriction is refused instead: its author meant to limit something.
 */
function withoutUnreadParts(
  record: { [key: string]: JsonValue },
  holder: FeatureHolder
): { [key: string]: JsonValue } {
  const features = recordsOf(record.features)
  const unreadGrants = new Map<JsonValue, string[]>()
  for (const { owner, message, grantKey } of unreadPartsOf(holder, features)) {
    if (grantKey === null)
      throw new Error(
        `"${text(record.label)}": "${text(owner.label)}": ${message} Nothing read them; remove them first.`
      )
    unreadGrants.set(owner, [...(unreadGrants.get(owner) ?? []), grantKey])
  }
  const withoutGrants = (owner: { [key: string]: JsonValue }) => {
    const keys = unreadGrants.get(owner)
    if (!keys || !isRecord(owner.grants)) return owner
    const { grants, ...rest } = owner
    const kept = Object.entries(grants).filter(([key]) => !keys.includes(key))
    return kept.length === 0 ? rest : { ...rest, grants: Object.fromEntries(kept) }
  }
  return {
    ...record,
    features: features.map((feature) => ({
      ...withoutGrants(feature),
      ...(Array.isArray(feature.options) && {
        options: recordsOf(feature.options).map(withoutGrants)
      })
    }))
  }
}

/** Refuses the restrictions of a manifest's behaviors, which nothing applied. */
function refuseBehaviorRestrictions(record: { [key: string]: JsonValue }, label: string) {
  for (const behavior of recordsOf([...listOf(record.behaviors), record.behavior ?? null]))
    if (recordsOf(behavior.paths ?? behavior.entries).some(({ restrictions }) => restrictions))
      throw new Error(
        `"${label}": ${MANIFEST_BEHAVIOR_RESTRICTIONS_MESSAGE} Nothing applied them; remove them first.`
      )
}

/** A facet context as `CONTEXT_SELECTION` states which of its subject it covers, with no mode of its own. */
function withContextSelection(context: JsonValue, label: string): JsonValue {
  if (!isRecord(context)) return context
  const subject = NODE_SUBJECT_OPTIONS.find(({ code }) => code === context.subject)
  const selection = subject && CONTEXT_SELECTION[subject.code]
  if (!selection || selection === 'ALL_OR_NAMED') return context
  const { authoringModeKind, ...kept } = context
  if (authoringModeKind === (selection === 'NONE' ? 'SELECTED' : 'ALL'))
    throw new Error(
      selection === 'NONE'
        ? `"${label}": a ${subject.label} context cannot name which ones, and nothing read those it named. Remove them first.`
        : `"${label}": a ${subject.label} context must name which ones, and one for all of them was never met. Name them first.`
    )
  return kept
}

/** Refuses what a facet asks where nothing read it (RULES-10), by its record's name and its place. */
function refuseUnreadConditions(
  record: { [key: string]: JsonValue },
  label: string,
  isOption: boolean
) {
  for (const [field, place] of Object.entries(facetPlacesOf(record, isOption))) {
    const facet = record[field]
    if (!place || !isRecord(facet)) continue
    const [issue] = facetPlaceIssues(place, {
      groups: recordsOf(facet.groups).map((group) => ({
        contexts: recordsOf(group.contexts).map((context) => ({
          subject: text(context.subject),
          authoringModeKind: text(context.authoringModeKind),
          conditions: recordsOf(context.conditions).map(({ kind, predicateCode }) => ({
            kind: text(kind),
            predicateCode: text(predicateCode)
          }))
        }))
      }))
    })
    if (issue)
      throw new Error(`"${label}": ${issue.message} Nothing read it there; change it first.`)
  }
}

/**
 * `value` without the modifiers and conditions no longer in the format (RULES-10). A modifier that
 * changed nothing goes, and so do the Restrictions of a grant that always applied and a Creature's or
 * a Vehicle's grants that nothing read; `removedValues` reports each. A condition is refused instead: without it, what it limited would
 * apply everywhere. An Ability Score condition names its ability, so it has no mode, and an ability check
 * modifier names the proficiency it covers in one choice.
 */
function withoutRetiredOptions(value: JsonValue, label = '', isOption = false): JsonValue {
  if (Array.isArray(value))
    return value
      .filter((item) => !isRecord(item) || !isRetiredModifier(item))
      .map((item) => withoutRetiredOptions(item, label, isOption))
  if (!isRecord(value)) return value
  if (RETIRED_PREDICATES.includes(value.predicateCode ?? null))
    throw new Error(
      `A restriction asks for ${String(value.predicateCode)}, which is no longer a condition. Remove it first.`
    )
  const holder = typeof value.label === 'string' ? value.label : label
  const isAbilityScore = value.predicateCode === 'ABILITY_SCORE'
  if (isAbilityScore && value.authoringModeKind === 'ALL')
    throw new Error(
      `"${holder}": an Ability Score condition on every ability was never met. Choose one ability first.`
    )
  const featureHolder = featureHolderOf(value)
  const read = featureHolder ? withoutUnreadParts(value, featureHolder) : value
  refuseBehaviorRestrictions(value, holder)
  const proficiency = checkProficiency(value, holder)
  const unread = holdsUnreadRestrictions(value)
  if (!unread) refuseUnreadConditions(value, holder, isOption)
  return {
    ...Object.fromEntries(
      Object.entries(read)
        .filter(
          ([key]) =>
            !(unread && key === 'restrictions') &&
            !(isAbilityScore && key === 'authoringModeKind') &&
            key !== 'proficientOnly' &&
            key !== 'unproficientOnly'
        )
        .map(([key, child]) => [
          key,
          withoutRetiredOptions(
            key === 'contexts'
              ? listOf(child).map((context) => withContextSelection(context, holder))
              : child,
            holder,
            key === 'options'
          )
        ])
    ),
    ...proficiency
  }
}

/**
 * Every authored value the conversion removes from the stored `value` because the format no longer
 * holds it, for the migration's report: a creature's XP that is not what its challenge rating gives,
 * a modifier that nothing applied, the Restrictions of a grant that nothing read, and a grant on a
 * Creature's or a Vehicle's feature that nothing read.
 */
export function removedValues(
  value: JsonValue,
  label = ''
): {
  label: string
  kind: 'TYPED_XP' | 'RETIRED_MODIFIER' | 'UNREAD_RESTRICTIONS' | 'UNREAD_GRANTS'
  text: string
}[] {
  if (Array.isArray(value)) return value.flatMap((item) => removedValues(item, label))
  if (!isRecord(value)) return []
  const holder = typeof value.label === 'string' ? value.label : label
  if (isRetiredModifier(value))
    return [
      {
        label: holder,
        kind: 'RETIRED_MODIFIER',
        text: `${String(value.valueDomainCode ?? 'no domain')} ${String(value.modifierKind ?? 'no kind')}`
      }
    ]
  const typed = typedXp(value)
  const featureHolder = featureHolderOf(value)
  return [
    ...(featureHolder ? unreadPartsOf(featureHolder, recordsOf(value.features)) : []).flatMap(
      ({ owner, grantKey }) =>
        grantKey === null || !isRecord(owner.grants)
          ? []
          : [
              {
                label: holder,
                kind: 'UNREAD_GRANTS' as const,
                text: `${text(owner.label)}: ${grantKey} ${listOf(owner.grants[grantKey])
                  .map((grant) => (isRecord(grant) ? String(grant.id) : 'no id'))
                  .join(', ')}`
              }
            ]
    ),
    ...(typed && !typed.ratingXp
      ? [
          {
            label: holder,
            kind: 'TYPED_XP' as const,
            text: `${typed.xp} XP; it has no challenge rating`
          }
        ]
      : []),
    ...(holdsUnreadRestrictions(value)
      ? [
          {
            label: holder,
            kind: 'UNREAD_RESTRICTIONS' as const,
            text: `${String(value.grantKind)} ${String(value.id)}`
          }
        ]
      : []),
    ...Object.values(value).flatMap((child) => removedValues(child, holder))
  ]
}

/**
 * A defense modifier that lists its types and states the attacks it leaves out as a restriction
 * (D245). One it already had is kept beside it: every group of it also asks for the attack.
 */
function withDefenseRestriction(
  modifier: { [key: string]: JsonValue },
  text: DefenseText
): { [key: string]: JsonValue } {
  const keys =
    typeof modifier.valueDomainCode === 'string'
      ? DEFENSE_TYPE_LISTS[modifier.valueDomainCode]
      : undefined
  if (!keys || !isRecord(modifier.payload)) return modifier
  const { [keys.former]: typeId, bypassedBy, ...payload } = modifier.payload
  if (typeId === undefined && bypassedBy === undefined) return modifier
  const converted = {
    ...modifier,
    payload: {
      ...payload,
      ...(typeId === undefined
        ? {}
        : { [keys.list]: [defenseTypeIdOf(typeId, keys.type, text) ?? typeId] })
    }
  }
  const traits = bypassTraitsSchema.parse(bypassedBy ?? [])
  if (traits.length === 0) return converted
  return withAddedRestriction(
    converted,
    sourceTraitRestriction(
      (entry) => `${String(modifier.id)}:source-trait:${entry}`,
      'EXCLUDE',
      traits
    )
  )
}

const requiredId = (record: { [key: string]: JsonValue }) => {
  if (typeof record.id !== 'string') throw new Error('A stat block with defenses needs an id.')
  return record.id
}

/**
 * `value` with every stat block's defenses as modifiers (D245): a Creature's on one feature after
 * its own, and a conjured creature's in its stat block's `grants`. The ids are those the seed
 * derives, so a canonical Creature converts to the one the seed writes. `summoner` is the record a
 * `statBlock` belongs to.
 */
function withDefenseModifiers(
  value: JsonValue,
  text: DefenseText,
  summoner?: { [key: string]: JsonValue }
): JsonValue {
  if (Array.isArray(value)) return value.map((item) => withDefenseModifiers(item, text))
  if (!isRecord(value)) return value
  const within = textWithin(value, text)
  const result = withDefenseRestriction(
    Object.fromEntries(
      Object.entries(value)
        .filter(([key]) => !FORMER_DEFENSE_KEYS.has(key))
        .map(([key, child]) => [
          key,
          withDefenseModifiers(child, within, key === 'statBlock' ? value : undefined)
        ])
    ),
    within
  )
  const rows = formerDefenseRows(value, within)
  if (!rows || rows.damageDefenses.length + rows.conditionTypeIds.length === 0) return result
  if (summoner) {
    const modifiers = defenseGrants(requiredId(summoner), rows)
    return { ...result, grants: { modifiers: jsonValueSchema.parse(modifiers) } }
  }
  const features = listOf(result.features)
  const order = Math.max(
    0,
    ...features.map((feature) => (isRecord(feature) ? Number(feature.order ?? 0) : 0))
  )
  const feature = defensesFeature(requiredId(value), order + 1, rows)
  return { ...result, features: [...features, jsonValueSchema.parse(feature)] }
}

/**
 * Every defense in the stored `value` whose text names no damage or condition type of its System,
 * for the migration's report. The conversion leaves it out: the runtime never applied it, and only
 * its author can say what it meant.
 */
export function unmappedDefenses(
  value: JsonValue,
  text: DefenseText,
  label = ''
): ({ label: string } & UnmappedDefense)[] {
  if (Array.isArray(value)) return value.flatMap((item) => unmappedDefenses(item, text, label))
  if (!isRecord(value)) return []
  const within = textWithin(value, text)
  const holder = typeof value.label === 'string' ? value.label : label
  return [
    ...(formerDefenseRows(value, within)?.unmapped ?? []).map((entry) => ({
      label: holder,
      ...entry
    })),
    ...Object.values(value).flatMap((child) => unmappedDefenses(child, within, holder))
  ]
}

/** What a finished Encounter prints of a stat block, with its defense lines as they print now. */
export function convertPrintedStatBlock(statBlock: JsonValue, text: DefenseText): JsonValue {
  if (!isRecord(statBlock)) return statBlock
  const rows = formerDefenseRows(statBlock, text)
  if (!rows) return statBlock
  const printed = listOf(statBlock[FORMER_DAMAGE_DEFENSES])
  // One already printed this way holds its restriction, which no former row has.
  if (printed.some((defense) => isRecord(defense) && defense.restriction !== undefined))
    return statBlock
  return {
    ...Object.fromEntries(
      Object.entries(statBlock).filter(([key]) => !FORMER_DEFENSE_KEYS.has(key))
    ),
    damageDefenses: rows.damageDefenses.map(({ bypassedBy, ...defense }) => ({
      ...defense,
      ...(bypassedBy && { restriction: { constraint: 'EXCLUDE', traits: bypassedBy } })
    })),
    conditionImmunities: rows.conditionTypeIds
  }
}

/** The ruling a stored telepathic link or plant portal becomes: what it stated, in words for the GM. */
function linkRuling(outcome: { [key: string]: JsonValue }) {
  if (outcome.effectKind === 'TELEPATHIC_LINK')
    return {
      label: 'Telepathic Link',
      instructions: [
        'Each creature is psychically linked to all the others.',
        `Until this ends, they can communicate telepathically ${outcome.requiresSharedLanguage === true ? 'if they have a common language' : 'whether or not they have a common language'}.`,
        ...(outcome.anyDistance === true
          ? ['The communication is possible over any distance.']
          : []),
        `It ${outcome.crossesPlanes === true ? 'can' : "can't"} extend to other planes of existence.`
      ].join(' ')
    }
  if (outcome.effectKind !== 'PLANT_PORTAL') return undefined
  const size = text(outcome.minimumPlantSize)?.toLowerCase()
  const cost = isRecord(outcome.movementCost) ? outcome.movementCost : {}
  return {
    label: 'Link Two Plants',
    instructions: [
      `This creates a magical link between ${size ? `a plant of ${size} size or larger` : 'a plant'} within range and another plant${outcome.samePlaneOnly === true ? ' on the same plane of existence' : ''}, at any distance.`,
      ...(outcome.requiresInanimatePlant === true ? ['The plant must be inanimate.'] : []),
      ...(outcome.destinationMustBeSeenOrTouched === true
        ? ['You must have seen or touched the destination plant at least once before.']
        : []),
      `Until this ends, any creature can step into the target plant and exit from the destination plant${typeof cost.amount === 'number' ? ` by using ${cost.amount} ${text(cost.unit)?.toLowerCase()} of movement` : ''}.`
    ].join(' ')
  }
}

/** The ability score a telepathic link under `value` left out, short of another Effect's. */
function linkAbilityFloor(value: JsonValue): { [key: string]: JsonValue } | undefined {
  if (Array.isArray(value)) return value.map(linkAbilityFloor).find((floor) => floor !== undefined)
  if (!isRecord(value) || isRecord(value.invocation)) return undefined
  if (value.effectKind === 'TELEPATHIC_LINK')
    return isRecord(value.excludesAbilityAtOrBelow) ? value.excludesAbilityAtOrBelow : undefined
  return linkAbilityFloor(Object.values(value))
}

/**
 * `value` with every telepathic link and plant portal as a GM ruling (RULES-10.T6). The ability
 * score a link left out moves to its action's targeting, which is refused by name where it chooses
 * no creatures. A bond a Character holds keeps its duration as a ruling; the list of its other
 * members, which nothing read, goes.
 */
function withLinkRulings(value: JsonValue, label = ''): JsonValue {
  if (Array.isArray(value)) return value.map((item) => withLinkRulings(item, label))
  if (!isRecord(value)) return value
  const ruling = linkRuling(value)
  if (ruling)
    return {
      id: value.id ?? null,
      effectKind: 'MANUAL_ADJUDICATION',
      reasonCode: 'EXTERNAL_WORLD_STATE',
      ...ruling
    }
  if (value.kind === 'ACTOR_LINK')
    return {
      kind: 'GM_RULING',
      rulingOutcomeId: value.linkOutcomeId ?? null,
      ...linkRuling({ effectKind: 'TELEPATHIC_LINK', anyDistance: true })
    }
  const holder = typeof value.label === 'string' ? value.label : label
  const result = Object.fromEntries(
    Object.entries(value).map(([key, child]) => [key, withLinkRulings(child, holder)])
  )
  const { invocation } = result
  const floor = isRecord(invocation) ? linkAbilityFloor(Object.values(value)) : undefined
  if (!isRecord(invocation) || !floor) return result
  const { targeting } = invocation
  if (
    !isRecord(targeting) ||
    !['SINGLE_TARGET', 'CHOSEN_CREATURES'].includes(text(targeting.selectionKind) ?? '')
  )
    throw new Error(
      `"${holder}": its telepathic link leaves out creatures by ability score, but its action chooses no creatures. Change its Target Selection first.`
    )
  return {
    ...result,
    invocation: { ...invocation, targeting: { ...targeting, excludesAbilityAtOrBelow: floor } }
  }
}

const ABILITY_BY_DEFINITION_ID = new Map<string, string>(
  Object.entries(SRD_ABILITY_DEFINITION_IDS).map(([ability, id]) => [id, ability])
)

/** A derived DC's bonuses as the one row every amount takes; its static ones go into the base DC. */
function derivedDcParts(savingThrow: { [key: string]: JsonValue }, label: string) {
  const rows = recordsOf(savingThrow.bonuses)
  const statics = rows.filter(({ bonusKind }) => bonusKind === 'STATIC_BONUS')
  const added = statics.reduce((sum, { amount }) => sum + Number(amount ?? 0), 0)
  return {
    ...(added !== 0 && { baseDc: Number(savingThrow.baseDc ?? 0) + added }),
    bonuses: rows
      .filter((row) => !statics.includes(row))
      .map(({ abilityDefinitionId, ...row }, index) => {
        const ability = ABILITY_BY_DEFINITION_ID.get(text(abilityDefinitionId)?.toLowerCase() ?? '')
        if (abilityDefinitionId && !ability)
          throw new Error(
            `"${label}": a bonus of its save DC reads an ability no System names (${String(abilityDefinitionId)}). Choose its ability again first.`
          )
        return { ...row, ...(ability && { ability }), order: row.order ?? index + 1 }
      })
  }
}

/**
 * `value` with the bonuses of every charge and save DC as the one row an amount takes (RULES-10.T2):
 * an ability is named by its code, and a DC's static bonus is part of its base. A fixed DC never added
 * its bonuses, so one that holds any is refused by name.
 */
function withOutcomeBonusRows(value: JsonValue, label = ''): JsonValue {
  if (Array.isArray(value)) return value.map((item) => withOutcomeBonusRows(item, label))
  if (!isRecord(value)) return value
  const holder = typeof value.label === 'string' ? value.label : label
  const result = Object.fromEntries(
    Object.entries(value).map(([key, child]) => [key, withOutcomeBonusRows(child, holder)])
  )
  if (result.bonusKind === 'ABILITY_MODIFIER') return { ...result, bonusKind: 'ABILITY_BONUS' }
  if (!Array.isArray(result.bonuses)) return result
  if (result.dcMethod === 'DERIVED_DC') return { ...result, ...derivedDcParts(result, holder) }
  if (result.dcMethod !== 'FIXED_DC') return result
  if (result.bonuses.length > 0)
    throw new Error(
      `"${holder}": its saving throw has a fixed DC, which never added the DC bonuses it holds. Change Save DC to Derived DC, or remove them first.`
    )
  const { bonuses: _bonuses, ...fixed } = result
  return fixed
}

/** Each distance once stored as a bare number of feet: its key, its new key, and the records that hold it. */
const FORMER_FEET: readonly [
  key: string,
  measured: string,
  holds: (record: { [key: string]: JsonValue }) => boolean
][] = [
  ['targetWithinFeet', 'targetWithin', ({ kind }) => kind === 'ATTACK_ON_OTHER'],
  ['attackerWithinFeet', 'attackerWithin', ({ kind }) => kind === 'ATTACK_RESOLVED_ON_SELF'],
  ['damagerWithinFeet', 'damagerWithin', ({ kind }) => kind === 'DAMAGED_BY_CREATURE'],
  ['beyondFeet', 'beyond', ({ event }) => event === 'SEPARATED'],
  // A compiled target policy keeps its own `reachFeet`.
  ['reachFeet', 'reach', (record) => 'attackBonus' in record],
  ['feet', 'distance', ({ predicateCode }) => predicateCode === 'ENEMY_NEAR_TARGET'],
  ['minFeet', 'distance', ({ predicateCode }) => predicateCode === 'MOVED_TOWARD_TARGET'],
  ['maxFeet', 'distance', ({ predicateCode }) => predicateCode === 'TURN_MOVEMENT']
]

/** `value` with every distance as an amount in its own unit (RULES-10.T4); one left blank stays blank. */
function withMeasuredDistances(value: JsonValue): JsonValue {
  if (Array.isArray(value)) return value.map(withMeasuredDistances)
  if (!isRecord(value)) return value
  return Object.fromEntries(
    Object.entries(value).flatMap(([key, child]): [string, JsonValue][] => {
      const former = FORMER_FEET.find(([feet, , holds]) => feet === key && holds(value))
      if (!former) return [[key, withMeasuredDistances(child)]]
      return typeof child === 'number' ? [[former[1], { amount: child, unit: 'FEET' }]] : []
    })
  )
}

/** Dice stored as a count, a size and a bonus, as text; what a draft left out stays out of the text. */
function diceTextOf({ count, die, modifier }: { [key: string]: JsonValue | undefined }) {
  const bonus = typeof modifier === 'number' && modifier !== 0 ? modifier : null
  const sign = bonus !== null && bonus < 0 ? '-' : '+'
  return [
    `${typeof count === 'number' ? count : ''}${typeof die === 'number' ? `d${die}` : ''}`,
    ...(bonus === null ? [] : [sign, Math.abs(bonus)])
  ]
    .filter((part) => part !== '')
    .join(' ')
}

/** `record` with its `count` and `faces`, and those of each scaling row, as the text of its dice. */
function withRolledDiceText(record: { [key: string]: JsonValue }): JsonValue {
  const { count, faces, facesScaling, ...rest } = record
  const text = diceTextOf({ count, die: faces })
  return {
    ...rest,
    ...(text && { diceConfig: text }),
    ...(isRecord(facesScaling) && {
      diceScaling: {
        ...facesScaling,
        levels: recordsOf(facesScaling.levels).map(({ faces: size, ...row }) => {
          const larger = diceTextOf({ count, die: size })
          return { ...row, ...(typeof size === 'number' && { diceConfig: larger }) }
        })
      }
    })
  }
}

/** A modifier's stored payload with its dice as text; one that rolls no dice is returned as it is. */
function modifierPayloadText(
  { modifierKind, valueDomainCode }: { [key: string]: JsonValue },
  payload: { [key: string]: JsonValue }
): JsonValue {
  if (modifierKind === 'ADD_BONUS_DIE' || payload.incomingDamageKind === 'REDUCE')
    return withRolledDiceText(payload)
  const { amount, ...rest } = payload
  return valueDomainCode === 'WEAPON_DAMAGE_DIE' && typeof amount === 'number'
    ? { ...rest, diceConfig: `1d${amount}` }
    : payload
}

/**
 * `value` with every authored dice as text (RULES-10.T4): a Creature's hit dice, a Feature's rolls, the
 * dice and the weapon die of a modifier, and the die a reaction subtracts. The dice a roll records keep
 * their count and faces, and the hit dice a Character has spent keep their pools.
 */
function withDiceText(value: JsonValue): JsonValue {
  if (Array.isArray(value)) return value.map(withDiceText)
  if (!isRecord(value)) return value
  return Object.fromEntries(
    Object.entries(value).flatMap(([key, child]): [string, JsonValue][] => {
      if (key === 'dieConfig' && typeof child === 'string')
        return [[key, child.replace(/^d(?=\d+$)/, '1d')]]
      if (!isRecord(child)) return [[key, withDiceText(child)]]
      if (key === 'hitDice' || (key === 'expression' && 'chargeCost' in value)) {
        const text = diceTextOf(child)
        return text ? [[key === 'hitDice' ? key : 'diceConfig', text]] : []
      }
      if (key === 'payload' && 'modifierKind' in value)
        return [[key, withDiceText(modifierPayloadText(value, child))]]
      if (
        (key === 'die' && value.effectKind === 'SUBTRACT_FROM_TRIGGERING_ROLL') ||
        // The same die in an action's published outcome; the one a roll records carries its faces.
        (key === 'rolledDie' && value.kind === 'SUBTRACT_FROM_TRIGGERING_ROLL')
      )
        return [[key, withRolledDiceText(child)]]
      return [[key, withDiceText(child)]]
    })
  )
}

/** The shape every store's paths, casting times, turn resets, rule records, XP and defenses take. */
function convertedShape(value: JsonValue, text: DefenseText): JsonValue {
  return withDefenseModifiers(
    withoutTypedXp(
      withoutRetiredOptions(
        withoutRuleRecords(
          withStatedFeatureRules(
            withStatedCastingTimes(
              withFailedByRows(
                mergeRepeatedPaths(
                  withDiceText(
                    withMeasuredDistances(
                      withOutcomeBonusRows(withLinkRulings(converted(value, false)))
                    )
                  )
                )
              )
            )
          )
        )
      )
    ),
    text
  )
}

/**
 * Rewrites every authored effect path in a stored JSON value to the `results` shape (ADR 0043):
 * a path's `resultBlock` becomes `results: [block]`, a CHOICE path's `options` and a ROLL_TABLE or
 * HIT_POINT_TIERS path's `rows` become `results`, and an entry's `resultBlock` becomes
 * `resultBlocks: [block]`. A block with no `order` gets 1.
 *
 * It then merges the paths `repeatedFixedPaths` says are one path written more than once (slice 4b):
 * they become the first of them, holding every block in the order the paths held them, and a repeat
 * offer that named a removed path names the kept one. A draft path with no id, selection kind or
 * results is not compared, so its effect is left as it is.
 *
 * A failed save's failure margin rider then becomes Failed By rows (see `withFailedByRows`).
 *
 * A casting time stored in rounds is stated as the book prints it (ADR 0044, see
 * `statedCastingTime`): the record that holds it, a spell document or its compiled projection, also
 * holds the Effects that decide it. In what an author wrote, a document or a draft, a casting effect
 * that restated the casting time is then left to inherit it (`withInheritedActivations`); a
 * compiled projection keeps the activation each Effect runs with.
 *
 * A Feature then states what the rule records it named did (D245, see `withStatedFeatureRules`), and
 * no other field names one (`withoutRuleRecords`).
 *
 * A telepathic link or a plant portal becomes a GM ruling (see `withLinkRulings`), and the bonuses of a
 * charge or a save DC take the row every amount does (see `withOutcomeBonusRows`). A distance stored as a
 * number of feet is an amount in a unit (see `withMeasuredDistances`), and dice stored as numbers are
 * text (see `withDiceText`).
 *
 * Last, a stat block's defenses become modifiers (D245, see `withDefenseModifiers`), and a defense
 * modifier lists its types and states the attacks it leaves out as a restriction. Text that names a
 * type of the record's System becomes that id; `unmappedDefenses` reports the rest. `text` holds the
 * types, and the System of a value that does not name its own.
 *
 * It is the one conversion for every store. A path is recognised by its own keys wherever it sits,
 * so the value may be a document, a draft with unfinished paths, an Effect inside a repeat offer or
 * a snapshot holding any of them. A value already converted comes back equal, so a second
 * run changes nothing. A path that holds the entries of two selection kinds throws, so nothing an
 * author wrote is dropped. Deleted with the migration once staging has migrated.
 */
export function convertPathResults(
  value: JsonValue,
  text: DefenseText = { defenseTypes: [] }
): JsonValue {
  return withInheritedActivations(convertedShape(value, text))
}

/** `value` with every stored compilation inside it holding its converted projection and checksum. */
function withConvertedProjections(value: JsonValue, text: DefenseText): JsonValue {
  if (Array.isArray(value)) return value.map((item) => withConvertedProjections(item, text))
  if (!isRecord(value)) return value
  const within = textWithin(value, text)
  const result = Object.fromEntries(
    Object.entries(value).map(([key, child]) => [key, withConvertedProjections(child, within)])
  )
  if (typeof result.projectionJson !== 'string' || typeof result.projectionChecksum !== 'string')
    return result
  const stored: JsonValue = JSON.parse(result.projectionJson)
  // A compiled Creature keeps no features, so it holds no defenses either.
  const projection = convertedShape(
    isRecord(stored)
      ? Object.fromEntries(Object.entries(stored).filter(([key]) => !FORMER_DEFENSE_KEYS.has(key)))
      : stored,
    within
  )
  if (JSON.stringify(projection) === JSON.stringify(stored)) return result
  const projectionJson = canonicalizeRuleDocument(projection)
  return {
    ...result,
    projectionJson,
    projectionChecksum: checksumCanonicalRuleDocument(projectionJson)
  }
}

/**
 * The conversion for a stored row of compiled rules. A stored compilation keeps its projection as
 * JSON text under a checksum, and a repeat offer in it embeds the authored Effect, so that text is
 * converted and its checksum follows. The compilation's `authoredChecksum` is its owner's to move.
 */
export function convertStoredPathResults(
  value: JsonValue,
  text: DefenseText = { defenseTypes: [] }
): JsonValue {
  return convertedShape(withConvertedProjections(value, text), text)
}

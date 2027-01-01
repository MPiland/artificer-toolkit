import type {
  CharacterGrantFoldModifier,
  GrantSourceQualifier
} from '@artificer-toolkit/schema/api/characterGrantFoldRules'

/**
 * What a holder is and can do now, read by the holder-state restrictions `CAN_ACT`,
 * `SPEED_ABOVE_ZERO`, `FREE_HAND` (a hand slot empty and not holding a creature, D107) and the
 * holder restrictions `HOLDER_KIND` and `CREATURE_TYPE` (D152).
 */
export type EncounterHolderState = {
  kind: 'CHARACTER' | 'CREATURE' | 'CUSTOM'
  /** A Creature holder's type; empty for any other holder. */
  creatureTypeIds: readonly string[]
  canAct: boolean
  speedAboveZero: boolean
  freeHand: boolean
  /**
   * The feet the holder has moved this turn and its speed in feet (its fastest after conditions),
   * which `TURN_MOVEMENT` weighs; both 0 off its turn.
   */
  turnMovement: { usedFeet: number; speedFeet: number }
  /** The authored ids of the holder's live active effects, which HOLDER_ACTIVE_EFFECT reads. */
  activeAuthoredEffectIds: readonly string[]
  /** How many Concentrations the holder keeps now, which HOLDER_CONCENTRATION_COUNT reads. */
  heldConcentrationCount: number
  /**
   * When no hand is free, the held weapon a Character can stow for free to free one (its off hand
   * first, never a shield, D152); null otherwise.
   */
  stowableHeldItemInstanceId: string | null
}

export type ModifierRestrictions = CharacterGrantFoldModifier['restrictions']

const HOLDER_STATE_FLAG = {
  CAN_ACT: 'canAct',
  SPEED_ABOVE_ZERO: 'speedAboveZero',
  FREE_HAND: 'freeHand'
} as const satisfies Record<string, keyof EncounterHolderState>

function isHolderStateKind(kind: string): kind is keyof typeof HOLDER_STATE_FLAG {
  return Object.hasOwn(HOLDER_STATE_FLAG, kind)
}

/** Whether a creature of these types meets a creature-type condition, before its constraint. */
function creatureTypeConditionMatches(
  condition: Pick<ModifierRestrictions[number]['conditions'][number], 'mode' | 'requiredIds'>,
  creatureTypeIds: readonly string[]
): boolean {
  return (
    condition.mode === 'ALL' || condition.requiredIds.some((id) => creatureTypeIds.includes(id))
  )
}

/**
 * Whether the holder meets a condition, or `undefined` when it cannot be decided here: it is no
 * holder condition, or the part of the holder state it reads is not known.
 */
function holderConditionMatches(
  condition: ModifierRestrictions[number]['conditions'][number],
  holderState: Partial<EncounterHolderState>
): boolean | undefined {
  switch (condition.kind) {
    case 'HOLDER_KIND':
      return holderState.kind && condition.requiredIds.includes(holderState.kind)
    case 'CREATURE_TYPE':
      return (
        holderState.creatureTypeIds &&
        creatureTypeConditionMatches(condition, holderState.creatureTypeIds)
      )
    case 'TURN_MOVEMENT': {
      if (!holderState.turnMovement) return undefined
      const { usedFeet, speedFeet } = holderState.turnMovement
      return (
        (condition.max === null || usedFeet <= condition.max) &&
        (condition.speedFraction === null || usedFeet <= speedFeet * condition.speedFraction)
      )
    }
    case 'HOLDER_ACTIVE_EFFECT': {
      const activeIds = holderState.activeAuthoredEffectIds
      return activeIds && condition.requiredIds.some((id) => activeIds.includes(id))
    }
    case 'HOLDER_CONCENTRATION_COUNT': {
      const count = holderState.heldConcentrationCount
      return (
        count !== undefined &&
        count >= (condition.min ?? 0) &&
        (condition.max === null || count <= condition.max)
      )
    }
    default:
      return isHolderStateKind(condition.kind)
        ? holderState[HOLDER_STATE_FLAG[condition.kind]]
        : undefined
  }
}

/**
 * Whether a modifier's holder restrictions hold: some group has only holder conditions and every
 * one is met. Any other condition, or one reading holder state not given, cannot be decided here
 * and fails closed, so the group does not hold.
 */
export function holderStateRestrictionsHold(
  restrictions: ModifierRestrictions,
  holderState: Partial<EncounterHolderState>
): boolean {
  return (
    restrictions.length === 0 ||
    restrictions.some((group) =>
      group.conditions.every((condition) => {
        const matches = holderConditionMatches(condition, holderState)
        return matches !== undefined && matches === (condition.constraint === 'INCLUDE')
      })
    )
  )
}

type SourceCondition = GrantSourceQualifier[number][number]

/** The source of a grant: its creature's types and the traits of the attack that carries it. */
export type GrantSource = {
  readonly creatureTypeIds: readonly string[]
  readonly traits?: readonly string[]
}

const SOURCE_CONDITION_KINDS: ReadonlySet<string> = new Set([
  'SOURCE_CREATURE_TYPE',
  'SOURCE_TRAIT'
])

const isSourceCondition = <Condition extends { readonly kind: string }>(
  condition: Condition
): condition is Condition & { readonly kind: SourceCondition['kind'] } =>
  SOURCE_CONDITION_KINDS.has(condition.kind)

/**
 * The source qualifier of a modifier whose holder restrictions hold now, or `null` when none
 * does. The source (the attacker, the effect's origin) is unknown when the holder is prepared, so
 * its conditions travel with the grant to where it is (`sourceQualifierAdmits`).
 */
export function holderStateSourceQualifier(
  restrictions: ModifierRestrictions,
  holderState: Partial<EncounterHolderState>
): GrantSourceQualifier | null {
  if (restrictions.length === 0) return []
  const qualifier: SourceCondition[][] = []
  for (const group of restrictions) {
    const holderConditions = group.conditions.filter((condition) => !isSourceCondition(condition))
    if (!holderStateRestrictionsHold([{ conditions: holderConditions }], holderState)) continue
    if (holderConditions.length === group.conditions.length) return []
    qualifier.push(
      group.conditions
        .filter(isSourceCondition)
        .map(({ kind, constraint, mode, requiredIds }) => ({ kind, constraint, mode, requiredIds }))
    )
  }
  return qualifier.length > 0 ? qualifier : null
}

/** Whether the source meets the qualifier; a source with no type or trait meets only an exclusion. */
export function sourceQualifierAdmits(
  qualifier: GrantSourceQualifier,
  source: GrantSource
): boolean {
  return (
    qualifier.length === 0 ||
    qualifier.some((group) =>
      group.every(
        (condition) =>
          (condition.kind === 'SOURCE_TRAIT'
            ? condition.mode === 'ALL' ||
              condition.requiredIds.some((id) => source.traits?.includes(id))
            : creatureTypeConditionMatches(condition, source.creatureTypeIds)) ===
          (condition.constraint === 'INCLUDE')
      )
    )
  )
}

export function hasSourceRestriction(restrictions: ModifierRestrictions): boolean {
  return restrictions.some((group) => group.conditions.some(isSourceCondition))
}

/** Whether a restriction names the save made to keep Concentration, which only that save can meet. */
export function hasConcentrationSaveRestriction(restrictions: ModifierRestrictions): boolean {
  return restrictions.some((group) =>
    group.conditions.some(
      ({ kind }) => kind === 'CONCENTRATION_SAVE' || kind === 'CONCENTRATION_DAMAGE_OVER'
    )
  )
}

export function hasHolderStateRestriction(restrictions: ModifierRestrictions): boolean {
  return restrictions.some((group) =>
    group.conditions.some(
      (condition) =>
        isHolderStateKind(condition.kind) ||
        condition.kind === 'TURN_MOVEMENT' ||
        condition.kind === 'HOLDER_ACTIVE_EFFECT' ||
        condition.kind === 'HOLDER_CONCENTRATION_COUNT'
    )
  )
}

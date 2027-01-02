import type { DiceExpression } from '../core/dice.js'
import { parseRollExpression, type ParsedRollExpression } from './rollExpression.js'

export type BoundedDiceTerm = ParsedRollExpression['terms'][number]

/** The bounded exact-dice contract: one plain term of 1–31 dice of 2–1000 faces, plus a flat modifier. */
export type BoundedDice = Readonly<{ term: BoundedDiceTerm; modifier: number }>

/** What one place's dice text may hold; each limit left out is the default's: 31 dice and any bonus. */
export type DiceLimits = Readonly<{
  maximumCount?: number
  maximumFaces?: number
  /** `false` where the place adds its bonuses elsewhere, so a flat one in the dice would be unread. */
  modifier?: false
}>

/** A stat block's hit dice: the SRD's largest creature rolls 33. */
export const HIT_DICE_LIMITS: DiceLimits = { maximumCount: 40 }
/** One die, such as the hit die of a class. */
export const ONE_DIE_LIMITS: DiceLimits = { maximumCount: 1, modifier: false }
/** Dice with no flat bonus: a roll table's rows cover each total of the dice. */
export const PLAIN_DICE_LIMITS: DiceLimits = { modifier: false }

const MAXIMUM_DICE = 31

export const isBoundedDiceTerm = (
  term: BoundedDiceTerm,
  { maximumCount = MAXIMUM_DICE, maximumFaces = 1000 }: DiceLimits = {}
) =>
  !term.reroll &&
  !term.selection &&
  term.count >= 1 &&
  term.count <= maximumCount &&
  term.die >= 2 &&
  term.die <= maximumFaces

/** The one reading of authored dice text: authoring validation and execution both use it. */
export function readBoundedDice(
  value: string,
  limits: DiceLimits = {}
): { ok: true; dice: BoundedDice } | { ok: false; reason: 'MALFORMED' | 'UNBOUNDED' } {
  let parsed: ParsedRollExpression
  try {
    parsed = parseRollExpression(value)
  } catch {
    return { ok: false, reason: 'MALFORMED' }
  }
  const term = parsed.terms[0]
  if (
    parsed.terms.length !== 1 ||
    parsed.transform.kind !== 'NONE' ||
    !term ||
    !isBoundedDiceTerm(term, limits) ||
    (limits.modifier === false && parsed.modifier !== 0)
  )
    return { ok: false, reason: 'UNBOUNDED' }
  return { ok: true, dice: { term, modifier: parsed.modifier } }
}

/** What to tell an author whose dice text its place could not roll, or undefined when it can. */
export function diceConfigurationError(value: string, limits: DiceLimits = {}): string | undefined {
  if (readBoundedDice(value, limits).ok) return undefined
  const { maximumCount = MAXIMUM_DICE, maximumFaces, modifier } = limits
  const size = maximumFaces === undefined ? '' : `, no larger than a d${maximumFaces}`
  if (maximumCount === 1) return `Enter one die, such as 1d8${size}.`
  return modifier === false
    ? `Enter one kind of die, such as 2d6${size}, with no bonus and at most ${maximumCount} dice.`
    : `Enter one kind of die, such as 2d8 or 1d4 + 1${size}, with at most ${maximumCount} dice.`
}

/** The dice text of `count` dice and a flat modifier, as the book prints it: `2d8 + 4`. */
export const diceText = ({ count, die, modifier }: DiceExpression) =>
  `${count}d${die}${modifier === 0 ? '' : ` ${modifier > 0 ? '+' : '-'} ${Math.abs(modifier)}`}`

/** The attack bonus an authored attack roll states (`1d20 + 4`), or null when it is no d20 roll. */
export function attackRollBonus(diceConfig: string): number | null {
  const read = readBoundedDice(diceConfig)
  return read.ok && read.dice.term.count === 1 && read.dice.term.die === 20
    ? read.dice.modifier
    : null
}

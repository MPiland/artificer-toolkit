import { parseRollExpression, type ParsedRollExpression } from './rollExpression.js'

export type BoundedDiceTerm = ParsedRollExpression['terms'][number]

/** The bounded exact-dice contract: one plain term of 1–31 dice of 2–1000 faces, plus a flat modifier. */
export type BoundedDice = Readonly<{ term: BoundedDiceTerm; modifier: number }>

export const isBoundedDiceTerm = (term: BoundedDiceTerm) =>
  !term.reroll &&
  !term.selection &&
  term.count >= 1 &&
  term.count <= 31 &&
  term.die >= 2 &&
  term.die <= 1000

/** The one reading of authored dice text: authoring validation and execution both use it. */
export function readBoundedDice(
  value: string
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
    !isBoundedDiceTerm(term)
  )
    return { ok: false, reason: 'UNBOUNDED' }
  return { ok: true, dice: { term, modifier: parsed.modifier } }
}

/** What to tell an author whose dice text execution could not roll, or undefined when it can. */
export function diceConfigurationError(value: string): string | undefined {
  return readBoundedDice(value).ok
    ? undefined
    : 'Enter one kind of die, such as 2d8 or 1d4 + 1, with at most 31 dice.'
}

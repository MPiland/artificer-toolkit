import type { OutcomeBonusAuthored } from '#authored'

/** A damage or charge bonus row as play reads it: without the id the editor lists it by. */
export function compileOutcomeBonus({
  id: _id,
  ...bonus
}: OutcomeBonusAuthored<'DAMAGE' | 'CHARGES'>) {
  return bonus
}

export type CompiledOutcomeBonus = ReturnType<typeof compileOutcomeBonus>

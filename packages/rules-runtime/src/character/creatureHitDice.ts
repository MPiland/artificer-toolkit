import { HIT_DICE_LIMITS, readBoundedDice } from '@artificer-toolkit/shared/rolls'

/** The unspent hit dice a stat block gives its Creature: `7d10 + 21` is seven d10s. */
export function unspentHitDice(hitDice: string | undefined) {
  const read = hitDice === undefined ? null : readBoundedDice(hitDice, HIT_DICE_LIMITS)
  return read?.ok ? [{ die: read.dice.term.die, total: read.dice.term.count, used: 0 }] : []
}

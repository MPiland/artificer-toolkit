import { MAX_ROLLED_DIE_COUNT, ROLLED_DIE_FACES } from '../grants/core/modifier.js'
import { readBoundedDice, type DiceLimits } from './boundedDice.js'

const LARGEST_ROLLED_DIE = Math.max(...ROLLED_DIE_FACES)

/** Dice a modifier rolls beside another roll; its sign says whether they add or subtract. */
export const ROLLED_DICE_LIMITS: DiceLimits = {
  maximumCount: MAX_ROLLED_DIE_COUNT,
  maximumFaces: LARGEST_ROLLED_DIE,
  modifier: false
}

/** The one die a modifier gives a weapon. */
export const WEAPON_DIE_LIMITS: DiceLimits = { ...ROLLED_DICE_LIMITS, maximumCount: 1 }

/** The count and size of a modifier's authored dice; text its contract never accepted throws. */
export function rolledDiceOf(diceConfig: string): {
  count: number
  faces: (typeof ROLLED_DIE_FACES)[number]
} {
  const read = readBoundedDice(diceConfig, ROLLED_DICE_LIMITS)
  const faces = read.ok ? ROLLED_DIE_FACES.find((size) => size === read.dice.term.die) : undefined
  if (!read.ok || faces === undefined) throw new Error(`A modifier cannot roll "${diceConfig}".`)
  return { count: read.dice.term.count, faces }
}

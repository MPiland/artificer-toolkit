import type { DiceLimits } from '../domains/rolls/boundedDice.js'

export const AUTHORED_LIMITS = {
  shortTextCharacters: 120,
  plainTextCharacters: 2_000,
  richTextVisibleCharacters: 20_000,
  richTextSerializedCharacters: 100_000,
  nestedCollectionItems: 100,
  referenceCollectionItems: 500,
  facetNestingDepth: 20,
  jsonNestingDepth: 25,
  mutationPayloadBytes: 1_048_576,
  /** One stored document, whether imported or drafted; larger than a mutation, it is sent in chunks. */
  storedDocumentBytes: 10 * 1024 * 1024
} as const

/** Largest authored length amount; every length unit converts it to a finite number of feet. */
export const AUTHORED_LENGTH_AMOUNT_MAX = 1_000_000

export type AuthoringInputConstraints = {
  /** The text must read as dice (see `diceConfigurationError`). */
  format?: 'DICE'
  /** What the dice may hold, where that is less or more than `readBoundedDice` allows by default. */
  dice?: DiceLimits
  maximum?: number
  maximumLength?: number
  minimum?: number
}

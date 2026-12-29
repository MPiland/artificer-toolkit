import { describe, expect, it } from 'vitest'
import { authoredDiceSchema } from '../shared/authoredLimits.js'

describe('authored dice values', () => {
  it.each(['2d8', '1d4 + 1', 'd6'])('accepts %s', (value) => {
    expect(authoredDiceSchema.safeParse(value).success).toBe(true)
  })

  it.each(['', 'abc', '1', '2d8 + 1d6', '40d6'])('refuses %s', (value) => {
    expect(authoredDiceSchema.safeParse(value).success).toBe(false)
  })
})

import { FLARE_SECONDS, numberGlow } from './forgedDice'

describe('forged number glow', () => {
  it('holds its resting glow until the die lands and once it has cooled', () => {
    expect(numberGlow(-0.5)).toBe(1)
    expect(numberGlow(0)).toBe(1)
    expect(numberGlow(FLARE_SECONDS)).toBe(1)
  })

  it('flares on landing, then only cools', () => {
    const cooling = [0.1, 0.3, 0.5, 0.8, 1.05].map(numberGlow)

    expect(cooling[0]).toBeGreaterThan(3)
    expect(cooling).toEqual([...cooling].sort((left, right) => right - left))
    expect(cooling.at(-1)).toBeCloseTo(1, 1)
  })
})

import { describe, expect, it } from 'vitest'

import { imposeRollModeOnTriggeringRollDtoSchema } from '../effects/imposeRollModeOnTriggeringRoll.js'
import { subtractFromTriggeringRollDtoSchema } from '../effects/subtractFromTriggeringRoll.js'
import { reactionTriggerBindingDtoSchema } from '../shared/reaction.js'
import { sizeRangeDtoSchema } from '../shared/sizeRange.js'

describe('the size range contract (D217)', () => {
  it.each([
    [{ minimumSizeCode: 'LARGE' }],
    [{ maximumSizeCode: 'MEDIUM' }],
    [{ minimumSizeCode: 'SMALL', maximumSizeCode: 'LARGE' }]
  ])('accepts %o', (range) => {
    expect(sizeRangeDtoSchema.safeParse(range).success).toBe(true)
  })

  it.each([[{}], [{ minimumSizeCode: '' }], [{ minimumSizeCode: 'LARGE', sizeCode: 'LARGE' }]])(
    'refuses %o',
    (range) => {
      expect(sizeRangeDtoSchema.safeParse(range).success).toBe(false)
    }
  )
})

describe('the attack reaction trigger contracts (D217)', () => {
  it('accepts a reaction to an attack on another creature near the reactor', () => {
    expect(
      reactionTriggerBindingDtoSchema.safeParse({
        kind: 'ATTACK_ON_OTHER',
        requiresSight: true,
        targetWithin: { amount: 5, unit: 'FEET' },
        holderEquippedCategory: 'SHIELD',
        attackerSize: { maximumSizeCode: 'LARGE' }
      }).success
    ).toBe(true)
  })

  it('needs a reach for an attack on another creature', () => {
    expect(reactionTriggerBindingDtoSchema.safeParse({ kind: 'ATTACK_ON_OTHER' }).success).toBe(
      false
    )
  })

  it.each(['HIT', 'MISS', 'ANY'])(
    'accepts a reaction to an attack on the reactor that %s',
    (outcome) => {
      expect(
        reactionTriggerBindingDtoSchema.safeParse({
          kind: 'ATTACK_RESOLVED_ON_SELF',
          outcome,
          attackerWithin: { amount: 5, unit: 'FEET' },
          attackerSize: { minimumSizeCode: 'LARGE' }
        }).success
      ).toBe(true)
    }
  )

  it('refuses a resolved attack with no outcome, an unknown outcome, or an empty size range', () => {
    const parse = (fields: Record<string, unknown>) =>
      reactionTriggerBindingDtoSchema.safeParse({ kind: 'ATTACK_RESOLVED_ON_SELF', ...fields })
        .success
    expect(parse({})).toBe(false)
    expect(parse({ outcome: 'CRITICAL' })).toBe(false)
    expect(parse({ outcome: 'ANY', attackerSize: {} })).toBe(false)
  })
})

describe('the impose-roll-mode outcome contract (D217)', () => {
  it('names the roll mode the triggering roll takes', () => {
    expect(
      imposeRollModeOnTriggeringRollDtoSchema.safeParse({
        id: 'outcome-1',
        effectKind: 'IMPOSE_ROLL_MODE_ON_TRIGGERING_ROLL',
        rollMode: 'DISADVANTAGE'
      }).success
    ).toBe(true)
    expect(
      imposeRollModeOnTriggeringRollDtoSchema.safeParse({
        id: 'outcome-1',
        effectKind: 'IMPOSE_ROLL_MODE_ON_TRIGGERING_ROLL'
      }).success
    ).toBe(false)
  })
})

describe('the die a reaction subtracts (RULES-10.T4)', () => {
  const parse = (die: Record<string, unknown>) =>
    subtractFromTriggeringRollDtoSchema.safeParse({
      id: 'outcome-1',
      effectKind: 'SUBTRACT_FROM_TRIGGERING_ROLL',
      die: { sign: 'SUBTRACT', ...die }
    }).success
  const scaled = (diceConfig: string) => ({
    diceConfig: '1d6',
    diceScaling: { classId: 'class-1', levels: [{ level: 5, diceConfig }] }
  })

  it('is dice text, and grows in size only', () => {
    expect(parse({ diceConfig: '1d6' })).toBe(true)
    expect(parse(scaled('1d8'))).toBe(true)
    expect(parse(scaled('2d8'))).toBe(false)
  })

  it.each(['abc', '1d6 + 1', '1d20', '11d6'])('refuses "%s"', (diceConfig) => {
    expect(parse({ diceConfig })).toBe(false)
  })
})

describe('the damaged-by-a-creature reaction trigger contract (RULES-8)', () => {
  const parse = (fields: Record<string, unknown>) =>
    reactionTriggerBindingDtoSchema.safeParse({ kind: 'DAMAGED_BY_CREATURE', ...fields }).success

  it('accepts the trigger alone, and with sight and a distance', () => {
    expect(parse({})).toBe(true)
    expect(parse({ requiresSight: true, damagerWithin: { amount: 60, unit: 'FEET' } })).toBe(true)
  })

  it('refuses a distance that is not positive, and a predicate of another trigger', () => {
    expect(parse({ damagerWithin: { amount: 0, unit: 'FEET' } })).toBe(false)
    expect(parse({ attackerWithin: { amount: 5, unit: 'FEET' } })).toBe(false)
  })
})

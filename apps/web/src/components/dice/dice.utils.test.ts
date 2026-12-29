import { InterleavedBuffer, InterleavedBufferAttribute } from 'three'
import type { RollResultDto } from '@artificer-toolkit/schema/api/rolls'
import { addedAdvantageRoll, cancelledAdvantageRoll } from './adjustedRoll.fixtures'
import { formatModeChange, formatRollEvidence } from './dice.utils'
import {
  getLaunchPosition,
  getVertices,
  getVisualDiceStages,
  isDieNearlyStill
} from './dice3d.utils'

describe('dice presentation utilities', () => {
  it.each([
    ['the live table roll panel', 10, 5.5],
    ['a narrow, short panel', 5, 4],
    ['a full page', 37.5, 25]
  ])('starts every die apart and inside the walls of %s', (_, width, height) => {
    const starts = Array.from({ length: 12 }, (_die, index) =>
      getLaunchPosition(index, width, height)
    )
    starts.forEach(([x, y], index) => {
      expect(Math.abs(x)).toBeLessThan(width / 2 - 1)
      expect(Math.abs(y)).toBeLessThan(height / 2 - 1)
      starts.slice(index + 1).forEach((other) => {
        expect(Math.hypot(x - other[0], y - other[1], starts[index][2] - other[2])).toBeGreaterThan(
          2.3
        )
      })
    })
  })
  it('reads vertices from interleaved model positions', () => {
    const data = new InterleavedBuffer(new Float32Array([1, 2, 3, 9, -1, -2, -3, 9]), 4)
    const position = new InterleavedBufferAttribute(data, 3, 0)

    expect(Array.from(getVertices(position))).toEqual([1, 2, 3, -1, -2, -3])
  })

  it('detects when a simulated die has reached low motion', () => {
    expect(isDieNearlyStill({ x: 0.2, y: 0.1, z: 0.1 }, { x: 0.3, y: 0.2, z: 0.1 })).toBe(true)
    expect(isDieNearlyStill({ x: 0.7, y: 0, z: 0 }, { x: 0, y: 0, z: 0 })).toBe(false)
    expect(isDieNearlyStill({ x: 0, y: 0, z: 0 }, { x: 1.1, y: 0, z: 0 })).toBe(false)
  })

  it('identifies kept and dropped d20 results', () => {
    expect(
      formatRollEvidence({
        terms: [{ count: 2, die: 20, rolls: [7, 16], subtotal: 16, keptRollIndex: 1 }],
        modifier: 3,
        mode: 'ADVANTAGE',
        keep: 'HIGHER',
        subtotal: 19,
        transform: { kind: 'NONE' },
        total: 19
      })
    ).toContain('7 dropped, 16 kept')
  })

  it('marks cancelled and added d20s and appends the caption of an adjusted roll', () => {
    for (const [roll, dice] of [
      [cancelledAdvantageRoll(), '7 kept, 16 cancelled'],
      [addedAdvantageRoll(), '12 dropped, 17 added, kept']
    ] as const) {
      if (roll.ruleCheck?.kind !== 'D20_MODE_ADJUSTED') throw new Error('expected an adjusted roll')
      const text = formatRollEvidence(roll.evidence, roll.ruleCheck)

      expect(text).toContain(dice)
      expect(text).toContain(roll.ruleCheck.caption)
      expect(text).toContain(formatModeChange(roll.ruleCheck))
    }
  })

  it('labels the settled mode of an adjusted roll', () => {
    const roll = cancelledAdvantageRoll()
    if (roll.ruleCheck?.kind !== 'D20_MODE_ADJUSTED') throw new Error('expected an adjusted roll')

    expect(formatModeChange(roll.ruleCheck)).toBe('Advantage → Normal')
  })

  it('writes added dice after the d20, subtracting a marked term, and adjusts only the d20', () => {
    const roll = addedAdvantageRoll()
    if (roll.ruleCheck?.kind !== 'D20_MODE_ADJUSTED') throw new Error('expected an adjusted roll')
    const text = formatRollEvidence(
      {
        ...roll.evidence,
        terms: [
          ...roll.evidence.terms,
          { count: 2, die: 4, rolls: [2, 4], subtotal: -6, subtracted: true },
          { count: 1, die: 4, rolls: [3], subtotal: 3 }
        ]
      },
      roll.ruleCheck
    )
    expect(text).toContain('12 dropped, 17 added, kept')
    expect(text).toContain(' - d4 [2, 4] + d4 [3]')
  })

  it('stages rerolled dice before revealing the dropped result', () => {
    const roll = {
      id: 'ability-roll',
      normalizedExpression: '4d6dl1r1',
      evidence: {
        terms: [
          {
            count: 4,
            die: 6,
            rolls: [4, 5, 2, 6],
            rollSequences: [[1, 4], [5], [2], [6]],
            subtotal: 15,
            keptRollIndexes: [0, 1, 3]
          }
        ],
        modifier: 0,
        mode: 'NORMAL',
        keep: 'FIRST',
        subtotal: 15,
        transform: { kind: 'NONE' },
        total: 15
      }
    } satisfies RollResultDto

    const stages = getVisualDiceStages(roll)
    expect(stages).toHaveLength(3)
    expect(stages[0].map((die) => [die.faceValue, die.kept])).toEqual([
      [1, true],
      [5, true],
      [2, true],
      [6, true]
    ])
    expect(stages[1].map((die) => [die.faceValue, die.kept])).toEqual([
      [4, true],
      [5, true],
      [2, true],
      [6, true]
    ])
    expect(stages[2].map((die) => [die.faceValue, die.kept])).toEqual([
      [4, true],
      [5, true],
      [2, false],
      [6, true]
    ])
  })

  it('formats modifiers with their dice groups', () => {
    expect(
      formatRollEvidence({
        terms: [
          { count: 2, die: 6, modifier: 3, rolls: [4, 5], subtotal: 9 },
          { count: 1, die: 4, modifier: 1, rolls: [2], subtotal: 2 }
        ],
        modifier: 4,
        mode: 'NORMAL',
        keep: 'FIRST',
        subtotal: 15,
        transform: { kind: 'NONE' },
        total: 15
      })
    ).toBe('d6 [4, 5] + 3 + d4 [2] + 1')
  })
})

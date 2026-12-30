import { describe, expect, it } from 'vitest'

import type { CharacterRuleActionApplication } from '../characterRuleActionSystemAdapter.js'
import {
  damageTypeIdsText,
  gateEvidenceIsValid,
  gateFacts,
  gateNodeInputs,
  gatesAdmit,
  isGated,
  reducedToZeroGateHolds
} from '../systems/dnd5e/effectActionGates.js'

const FIRE = '00000000-0000-4000-8000-0000000000f1'
const RADIANT = '00000000-0000-4000-8000-0000000000f2'

function operationInputs(hitPoints: number, taken: string[], suppressed: string[]) {
  return {
    targetCurrentHitPoints: hitPoints,
    hitPointsAbove: 0,
    hitPointsAtMost: Number.MAX_SAFE_INTEGER,
    targetDamageTypesTaken: damageTypeIdsText(taken),
    suppressedDamageTypeIds: damageTypeIdsText(suppressed),
    reducedToZeroByNodeId: '',
    targetChallengeRating: 0,
    maxChallengeRating: 0,
    targetSizeRank: 0,
    maxSizeRank: 0
  }
}

const DAMAGE_NODE = 'outcome1-proposal-on_hit'

function damageApplication(before: number, after: number, sourceNodeId = DAMAGE_NODE) {
  return {
    kind: 'DAMAGE',
    sourceNodeId,
    beforeCurrentHitPoints: before,
    afterCurrentHitPoints: after
  } as CharacterRuleActionApplication
}

describe('the dnd5e gate table (SPELLS-33.T4i1b2)', () => {
  it('admits a target only while every gate kind admits it', () => {
    expect(gatesAdmit(operationInputs(10, [FIRE], [RADIANT]))).toBe(true)
    expect(gatesAdmit(operationInputs(10, [RADIANT], [RADIANT]))).toBe(false)
    expect(gatesAdmit(operationInputs(0, [], [RADIANT]))).toBe(false)
  })

  it('refuses inputs that do not bind a gate', () => {
    expect(gatesAdmit({ ...operationInputs(10, [], []), suppressedDamageTypeIds: 'x' })).toBeNull()
    expect(gatesAdmit({ targetCurrentHitPoints: 10 })).toBeNull()
  })

  it('compiles an unauthored gate wide open and treats a suppression alone as gated', () => {
    expect(isGated({})).toBe(false)
    expect(isGated({ suppressedByDamageTypeIds: [RADIANT] })).toBe(true)
    expect(gateNodeInputs({ suppressedByDamageTypeIds: [RADIANT] })).toMatchObject({
      hitPointsAbove: { kind: 'LITERAL', value: -1 },
      suppressedDamageTypeIds: { kind: 'LITERAL', value: damageTypeIdsText([RADIANT]) }
    })
  })

  describe('the challenge rating gate (SPELLS-31.T4m2)', () => {
    const capped = gateNodeInputs({ challengeRatingCap: 1 })

    it('is gated, reads the target rating as a fact, and binds its cap as a literal', () => {
      expect(isGated({ challengeRatingCap: 1 })).toBe(true)
      expect(capped).toMatchObject({
        targetChallengeRating: { kind: 'FACT' },
        maxChallengeRating: { kind: 'LITERAL', value: 1 }
      })
      expect(gateNodeInputs({}).targetChallengeRating).toEqual({ kind: 'LITERAL', value: 0 })
    })

    it.each([
      [0.25, true],
      [1, true],
      [3, false],
      [Number.MAX_SAFE_INTEGER, false]
    ])('admits a target of rating %s against a cap of 1: %s', (rating, admitted) => {
      expect(
        gatesAdmit({
          ...operationInputs(10, [], []),
          targetChallengeRating: rating,
          maxChallengeRating: 1
        })
      ).toBe(admitted)
    })
  })

  describe('the size gate (RULES-7)', () => {
    const capped = gateNodeInputs({ gate: { kind: 'TARGET_SIZE_AT_MOST', size: 'MEDIUM' } })
    const mediumRank = capped.maxSizeRank?.kind === 'LITERAL' ? capped.maxSizeRank.value : -1
    const graphOf = (inputs: typeof capped) => ({
      nodes: [{ id: 'gated', operation: { key: 'dnd5e.gated', contractVersion: 2 }, inputs }]
    })
    const rankOf = (size: unknown) => gateFacts(graphOf(capped), { size })['dnd5e.target-size-rank']

    it('is gated, reads the target size as a fact, and binds the size step as a literal', () => {
      expect(isGated({ gate: { kind: 'TARGET_SIZE_AT_MOST', size: 'MEDIUM' } })).toBe(true)
      expect(capped.targetSizeRank).toEqual({ kind: 'FACT', factKey: 'dnd5e.target-size-rank' })
      expect(mediumRank).toBeGreaterThan(0)
      expect(gateNodeInputs({}).targetSizeRank).toEqual({ kind: 'LITERAL', value: 0 })
      expect(gateFacts(graphOf(gateNodeInputs({})), { size: 'LARGE' })).not.toHaveProperty([
        'dnd5e.target-size-rank'
      ])
    })

    it('refuses a size the System does not define', () => {
      expect(() =>
        gateNodeInputs({ gate: { kind: 'TARGET_SIZE_AT_MOST', size: 'NOT_A_SIZE' } })
      ).toThrow('D&D size gate names a size the System does not define.')
    })

    it.each([
      ['TINY', true],
      ['MEDIUM', true],
      ['LARGE', false],
      ['GARGANTUAN', false],
      // A target with no size, or one the System does not define, is never admitted.
      [null, false],
      ['NOT_A_SIZE', false]
    ])('admits a %s target against a Medium cap: %s', (targetSize, admitted) => {
      expect(
        gatesAdmit({
          ...operationInputs(10, [], []),
          targetSizeRank: rankOf(targetSize),
          maxSizeRank: mediumRank
        })
      ).toBe(admitted)
    })
  })

  describe('the reduced-to-0 gate (SPELLS-33.T4i3a)', () => {
    const gated = gateNodeInputs({ reducedToZeroByNodeId: DAMAGE_NODE })

    it('is gated, binds its damage node as a literal, and leaves the rest open', () => {
      expect(isGated({ reducedToZeroByNodeId: DAMAGE_NODE })).toBe(true)
      expect(gated).toMatchObject({
        reducedToZeroByNodeId: { kind: 'LITERAL', value: DAMAGE_NODE },
        hitPointsAbove: { kind: 'LITERAL', value: -1 }
      })
      expect(gateNodeInputs({}).reducedToZeroByNodeId).toEqual({ kind: 'LITERAL', value: '' })
    })

    it('admits in the graph, which cannot see damage defenses', () => {
      expect(
        gatesAdmit({ ...operationInputs(10, [], []), reducedToZeroByNodeId: DAMAGE_NODE })
      ).toBe(true)
    })

    it('holds only while the named damage took the target from above 0 to 0', () => {
      expect(reducedToZeroGateHolds(gated, [damageApplication(7, 0)])).toBe(true)
      expect(reducedToZeroGateHolds(gated, [damageApplication(7, 2)])).toBe(false)
      expect(reducedToZeroGateHolds(gated, [damageApplication(0, 0)])).toBe(false)
      expect(reducedToZeroGateHolds(gated, [damageApplication(7, 0, 'other-damage')])).toBe(false)
      expect(reducedToZeroGateHolds(gated, [])).toBe(false)
    })

    it('does not constrain a proposal that names no damage', () => {
      expect(reducedToZeroGateHolds(gateNodeInputs({}), [])).toBe(true)
      expect(reducedToZeroGateHolds({}, [])).toBe(true)
    })
  })

  describe('evidence', () => {
    const inputs = gateNodeInputs({ suppressedByDamageTypeIds: [RADIANT] })
    const node = { inputs }
    const check = (taken: string[], hitPoints: number, authorized: boolean) =>
      gateEvidenceIsValid(
        {
          currentHitPoints: hitPoints,
          execution: {
            evidence: {
              facts: {
                'dnd5e.target-current-hit-points': hitPoints,
                'dnd5e.target-damage-types-taken': damageTypeIdsText(taken)
              }
            }
          }
        },
        node,
        { operation: { contractVersion: 2 }, outputs: { authorized } }
      )

    it('accepts the verdict the facts imply', () => {
      expect(check([FIRE], 10, true)).toBe(true)
      expect(check([RADIANT], 10, false)).toBe(true)
    })

    it('rejects an authorization the facts do not imply', () => {
      expect(check([RADIANT], 10, true)).toBe(false)
      expect(check([FIRE], 10, false)).toBe(false)
    })
  })
})

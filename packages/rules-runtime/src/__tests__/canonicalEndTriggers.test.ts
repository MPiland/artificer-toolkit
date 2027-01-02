import { describe, expect, it } from 'vitest'
import { activeEffectEndTriggersSchema } from '@artificer-toolkit/schema/shared/activeRuleEffects'
import { canonicalizeRuleDocument } from '@artificer-toolkit/shared/rules'

import { canonicalEndTriggers } from '../systems/dnd5e/effectActionBandConditions.js'

type EndTriggers = Parameters<typeof canonicalEndTriggers>[0]

describe('canonical end triggers', () => {
  it('orders the triggers of a stored compilation as the stored effect requires', () => {
    const authored: EndTriggers = [
      { event: 'INCAPACITATED', of: 'SOURCE' },
      { event: 'SEPARATED', from: 'SOURCE', beyond: { amount: 60, unit: 'FEET' } },
      { event: 'ACTION_TRAIT', trait: 'ATTACK_ROLL', against: 'ENEMY' }
    ]
    // A stored compilation is canonical JSON, so its triggers carry their keys in sorted order.
    const stored = JSON.parse(canonicalizeRuleDocument(authored)) as EndTriggers

    const fromStored = canonicalEndTriggers(stored)

    expect(() => activeEffectEndTriggersSchema.parse(fromStored)).not.toThrow()
    expect(JSON.stringify(fromStored)).toBe(JSON.stringify(canonicalEndTriggers(authored)))
  })
})

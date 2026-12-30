import { dnd5eCoreCodeAdapter } from '@artificer-toolkit/rules-runtime/systems/dnd5e/coreCodes'
import { srdSystemRecord } from '@artificer-toolkit/source-data/srd/vocabulary.js'
import { createSrdNodeRuntimeReader } from '../tests/srdSourceReader.js'
import { describe, expect, it } from 'vitest'
import { normalizeNodeRuntimeValues, resolveNodeRuntime } from './nodeRuntimeService.js'

const reader = createSrdNodeRuntimeReader(dnd5eCoreCodeAdapter.lists)
// A field the node maps already clear, holding a value an older editor left on a damage outcome.
const stale = { effectKind: 'DAMAGE', endsWithOutcomeId: 'stale' }

const edit = (previousValues: Record<string, unknown>, values: Record<string, unknown>) =>
  normalizeNodeRuntimeValues(reader, {
    mapId: 'outcome',
    systemId: srdSystemRecord.id,
    values,
    previousValues
  })

describe('what an edit clears', () => {
  it('leaves a value that was already inapplicable before the edit', async () => {
    const after = await edit(stale, { ...stale, valueKind: 'DICE' })

    expect(after.clearedPaths).toEqual([])
    expect(after.clearedLabels).toEqual([])
    expect(after.values).toEqual({ ...stale, valueKind: 'DICE' })
  })

  it('clears and names what this edit made inapplicable', async () => {
    const condition = { effectKind: 'CONDITION', endsWithOutcomeId: 'sibling' }
    const after = await edit(condition, { ...condition, effectKind: 'DAMAGE' })

    expect(after.clearedPaths).toEqual([['endsWithOutcomeId']])
    expect(after.clearedLabels).toEqual(['Ends With Condition Outcome ID'])
    expect(after.values).toEqual({ effectKind: 'DAMAGE' })
  })

  it.each(['PER_LEVEL', 'BREAKPOINTS'])(
    'asks for the dice before %s scaling is chosen, then clears them for its table',
    async (scalingKind) => {
      const before = { effectKind: 'DAMAGE', valueKind: 'DICE', diceConfig: '2d6' }
      const model = await resolveNodeRuntime(reader, {
        mapId: 'outcome',
        systemId: srdSystemRecord.id,
        values: before
      })
      const shown = model.steps
        .flatMap((step) => step.sections.flatMap((section) => section.nodes))
        .filter((node) => node.visible)
        .map((node) => node.path.join('.'))
      expect(shown).toContain('diceConfig')

      const after = await edit(before, { ...before, scalingKind })
      expect(after.clearedPaths).toEqual([['diceConfig']])
      expect(after.values).not.toHaveProperty('diceConfig')
    }
  )
})

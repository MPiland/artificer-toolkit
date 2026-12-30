import { dnd5eCoreCodeAdapter } from '@artificer-toolkit/rules-runtime/systems/dnd5e/coreCodes'
import { srdSystemRecord } from '@artificer-toolkit/source-data/srd/vocabulary.js'
import { describe, expect, it } from 'vitest'

import { createSrdNodeRuntimeReader } from '../tests/srdSourceReader.js'
import { resolveNodeRuntime } from './nodeRuntimeService.js'

const reader = createSrdNodeRuntimeReader(dnd5eCoreCodeAdapter.lists)

async function resolveOutcome(
  values: Record<string, unknown>,
  ancestors?: Record<string, unknown>[]
) {
  const resolved = await resolveNodeRuntime(reader, {
    mapId: 'outcome',
    systemId: srdSystemRecord.id,
    values,
    ancestors
  })
  return resolved.steps.flatMap((step) => step.sections.flatMap((section) => section.nodes))
}

const inputNamed = async (
  path: string,
  values: Record<string, unknown>,
  ancestors?: Record<string, unknown>[]
) => {
  const node = (await resolveOutcome(values, ancestors)).find(
    (candidate) => candidate.path.join('.') === path
  )
  if (node?.kind !== 'INPUT' || !('options' in node)) throw new Error(`${path} is not a select.`)
  return node
}

describe('the condition another condition ends with', () => {
  it('is offered by name from the other conditions beside it', async () => {
    const [first, second] = (await inputNamed('conditionId', { effectKind: 'CONDITION' })).options
    const self = { id: 'self', effectKind: 'CONDITION', conditionId: first!.value }
    const block = {
      outcomes: [
        self,
        { id: 'other', effectKind: 'CONDITION', conditionId: second!.value },
        { id: 'harm', effectKind: 'DAMAGE' }
      ]
    }

    const picker = await inputNamed('endsWithOutcomeId', self, [block])

    expect(picker.type).toBe('SELECT_SINGLE')
    expect(picker.label).toBe('Ends With Condition')
    expect(picker.options).toEqual([{ value: 'other', label: second!.label }])
  })

  it('offers a failure margin rider the conditions of the failed save', async () => {
    const [first] = (await inputNamed('conditionId', { effectKind: 'CONDITION' })).options
    const failed = { id: 'failed', effectKind: 'CONDITION', conditionId: first!.value }
    for (const parent of [{ outcomes: [failed] }, { onFailure: { outcomes: [failed] } }]) {
      const resolved = await resolveNodeRuntime(reader, {
        mapId: 'followUpSaveFailureMarginRider',
        systemId: srdSystemRecord.id,
        values: {},
        ancestors: [parent]
      })
      const picker = resolved.steps
        .flatMap((step) => step.sections.flatMap((section) => section.nodes))
        .find((node) => node.path.join('.') === 'endsWithOutcomeId')

      expect(picker && 'options' in picker && picker.options).toEqual([
        { value: 'failed', label: first!.label }
      ])
    }
  })
})

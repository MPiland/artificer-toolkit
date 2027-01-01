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

  it('offers a condition of a Failed By row the conditions of its own row', async () => {
    const [first, second] = (await inputNamed('conditionId', { effectKind: 'CONDITION' })).options
    const self = { id: 'asleep', effectKind: 'CONDITION', conditionId: second!.value }
    const row = (id: string) => ({
      outcomes: [{ id, effectKind: 'CONDITION', conditionId: first!.value }]
    })
    const own = { outcomes: [...row('own').outcomes, self] }
    const onFailure = { kind: 'FAILED_BY_TIERS', results: [row('other'), own] }

    const picker = await inputNamed('endsWithOutcomeId', self, [own, onFailure, { onFailure }])

    expect(picker.options).toEqual([{ value: 'own', label: first!.label }])
  })
})

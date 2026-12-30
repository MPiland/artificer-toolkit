import { dnd5eCoreCodeAdapter } from '@artificer-toolkit/rules-runtime/systems/dnd5e/coreCodes'
import { srdBaselineContent } from '@artificer-toolkit/source-data/srd/index.js'
import { srdSystemRecord } from '@artificer-toolkit/source-data/srd/vocabulary.js'
import { describe, expect, it } from 'vitest'

import { createSrdNodeRuntimeReader } from '../tests/srdSourceReader.js'
import { resolveNodeRuntime } from './nodeRuntimeService.js'

const reader = createSrdNodeRuntimeReader(dnd5eCoreCodeAdapter.lists)

async function selectNamed(
  mapId: string,
  path: string,
  values: Record<string, unknown>,
  ancestors?: Record<string, unknown>[]
) {
  const resolved = await resolveNodeRuntime(reader, {
    mapId,
    systemId: srdSystemRecord.id,
    values,
    ancestors
  })
  const node = resolved.steps
    .flatMap((step) => step.sections.flatMap((section) => section.nodes))
    .find((candidate) => candidate.path.join('.') === path)
  if (node?.kind !== 'INPUT' || !('options' in node)) throw new Error(`${path} is not a select.`)
  return node
}

describe('a reference to an effect of the record being authored', () => {
  const draft = {
    features: [
      {
        label: 'Open Hand Technique',
        effects: [{ id: 'topple' }],
        more: [{ effects: [{ id: 'push' }, { id: 'addle' }] }]
      }
    ]
  }

  it('is offered by the name of the thing holding it, telling same-named ones apart', async () => {
    const picker = await selectNamed('effectId', 'value', {}, [draft])

    expect(picker.type).toBe('SELECT_SINGLE')
    expect(picker.label).toBe('Effect')
    expect(picker.options).toEqual([
      { value: 'topple', label: 'Open Hand Technique (1)' },
      { value: 'push', label: 'Open Hand Technique (2)' },
      { value: 'addle', label: 'Open Hand Technique (3)' }
    ])
  })

  it('offers the effects of the parent class to its subclass', async () => {
    const monk = await selectNamed('effectId', 'value', {}, [
      { parentClassId: srdBaselineContent.subjects.classes[0]!.id }
    ])

    expect(monk.options.length).toBeGreaterThan(0)
    expect(monk.options.every((option) => option.label !== option.value)).toBe(true)
  })
})

describe('the damage a heal or a defeat rider answers', () => {
  it('is offered by damage type from the damage outcomes of the same result', async () => {
    const types = (await selectNamed('outcome', 'damageTypeId', { effectKind: 'DAMAGE' })).options
    const block = {
      outcomes: [
        { id: 'first', effectKind: 'DAMAGE', damageTypeId: types[0]!.value },
        { id: 'second', effectKind: 'DAMAGE' },
        { id: 'heal', effectKind: 'HEAL' }
      ]
    }

    const picker = await selectNamed(
      'outcome',
      'damageOutcomeId',
      { effectKind: 'HEAL', valueKind: 'DAMAGE_DEALT' },
      [block]
    )

    expect(picker.label).toBe('Damage Outcome')
    expect(picker.options).toEqual([
      { value: 'first', label: types[0]!.label },
      { value: 'second', label: 'Damage' }
    ])
  })
})

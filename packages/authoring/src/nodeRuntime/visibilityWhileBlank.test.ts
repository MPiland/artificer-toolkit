import { describe, expect, it } from 'vitest'

import { FACET_NODE_MAP, type RuntimeNodeMap } from '@artificer-toolkit/shared/maps'
import { evaluateConditionIf } from '@artificer-toolkit/shared/utils'
import { srdSystemRecord } from '@artificer-toolkit/source-data/srd/vocabulary.js'
import { dnd5eCoreCodeAdapter } from '@artificer-toolkit/rules-runtime/systems/dnd5e/coreCodes'

import { resolveNodeRuntime } from './nodeRuntimeService.js'
import { createSrdNodeRuntimeReader } from '../tests/srdSourceReader.js'

/**
 * A "not equals" rule holds while its control is blank, so its dependents also wait for a chosen
 * value. A dependent that already holds a value is never hidden for want of one.
 */

const reader = createSrdNodeRuntimeReader(dnd5eCoreCodeAdapter.lists)

async function shown(mapId: string, values: Record<string, unknown>, fields: readonly string[]) {
  const resolved = await resolveNodeRuntime(reader, {
    mapId,
    systemId: srdSystemRecord.id,
    values
  })
  const visible = new Set(
    resolved.steps.flatMap((step) =>
      step.sections.flatMap((section) =>
        section.nodes.filter((node) => node.visible).map((node) => node.path.join('.'))
      )
    )
  )
  return fields.filter((field) => visible.has(field))
}

function facetConditionNode(nodeId: string) {
  let map: RuntimeNodeMap = FACET_NODE_MAP
  for (const group of ['groups', 'contexts', 'conditions']) {
    const node = map.nodes[group]!
    if (node.kind !== 'GROUP') throw new Error(`${group} is not a group.`)
    map = typeof node.nodes === 'function' ? node.nodes() : node.nodes
  }
  return map.nodes[nodeId]!
}

const equipmentBaseFields = [
  'attributes',
  'cost',
  'weight',
  'capacity',
  'itemCapacity',
  'armorClass',
  'contains'
]

describe('dependents of a blank control', () => {
  it('waits for an Equipment category before showing a base item its own fields', async () => {
    expect(await shown('equipment', {}, equipmentBaseFields)).toEqual([])
    expect(await shown('equipment', { category: 'ADVENTURING_GEAR' }, equipmentBaseFields)).toEqual(
      equipmentBaseFields
    )
    expect(await shown('equipment', { category: 'VARIANT' }, equipmentBaseFields)).toEqual([])
    expect(
      await shown('equipment', { armorClass: 12, attributes: [] }, equipmentBaseFields)
    ).toEqual(['armorClass'])
  })

  it('waits for a limit kind before showing what a source charge does not take', async () => {
    const fields = ['resetKind', 'bonuses', 'min', 'max']
    expect(await shown('charges', {}, fields)).toEqual([])
    expect(await shown('charges', { limitKind: 'CHARACTER_LEVEL' }, fields)).toEqual(fields)
    expect(await shown('charges', { limitKind: 'FIXED_AMOUNT' }, fields)).toEqual([
      'resetKind',
      'bonuses'
    ])
    expect(await shown('charges', { limitKind: 'SOURCE_CHARGES' }, fields)).toEqual([])
    expect(await shown('charges', { resetKind: 'LONG_REST', min: 1 }, fields)).toEqual([
      'resetKind',
      'min'
    ])
  })

  it('waits for a duration kind before showing its length', async () => {
    const fields = ['amount', 'scaling']
    expect(await shown('duration', {}, fields)).toEqual([])
    expect(await shown('duration', { durationKind: 'HOUR' }, fields)).toEqual(fields)
    expect(await shown('duration', { durationKind: 'INSTANTANEOUS' }, fields)).toEqual([])
    expect(await shown('duration', { amount: 1 }, fields)).toEqual(['amount'])
  })

  // Read from the node map itself: the resolver cannot yet load the duration kind options.
  it('waits for a facet duration kind before showing its amounts', () => {
    const selected = { kind: 'PREDICATE', predicateCode: 'DURATION', authoringModeKind: 'SELECTED' }
    const amounts = (values: Record<string, unknown>) =>
      ['predicateMin', 'predicateMax'].filter((nodeId) =>
        evaluateConditionIf(facetConditionNode(nodeId).showIf, { values })
      )

    expect(amounts(selected)).toEqual([])
    expect(amounts({ ...selected, durationKind: ['HOUR'] })).toEqual([
      'predicateMin',
      'predicateMax'
    ])
    expect(amounts({ ...selected, min: 1 })).toEqual(['predicateMin'])
  })

  it('waits for a facet context before asking for its authoring mode', async () => {
    const fields = ['authoringModeKind']
    expect(await shown('facetContext', {}, fields)).toEqual([])
    expect(await shown('facetContext', { subject: 'CLASS' }, fields)).toEqual(fields)
    expect(await shown('facetContext', { subject: 'CHARACTER' }, fields)).toEqual([])
    expect(await shown('facetContext', { authoringModeKind: 'ALL' }, fields)).toEqual(fields)
  })
})

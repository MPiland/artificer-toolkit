import { FormApi } from '@tanstack/react-form'
import { describe, expect, it } from 'vitest'
import { resolveFixtureNodeRuntime } from '#test/nodeRuntimeResolver'
import { srdSystemRecord } from '@artificer-toolkit/source-data/srd/vocabulary.js'
import { attachCanvasPart, getScopeNodes, removeCanvasPart } from '../canvas/authoringCanvasModel'
import { getRowOrderPath } from '../rendering/collectionOrdering'
import { createDefaultAuthoringArrayItem } from '../rendering/authoringNodeDefaults'

describe('the order of a row', () => {
  it('follows its position after a row is removed and another added', async () => {
    const model = await resolveFixtureNodeRuntime({
      mapId: 'class',
      systemId: srdSystemRecord.id,
      values: {}
    })
    const group = getScopeNodes(model).find((node) => node.path.join('.') === 'features')!
    if (group.kind !== 'GROUP' || group.groupKind !== 'ARRAY') throw new Error('No feature list')
    const form = new FormApi({ defaultValues: { features: [] as unknown[] } })
    form.mount()
    const orderPath = getRowOrderPath(model, group)
    const slot = {
      fieldName: 'features',
      group,
      orderPath,
      label: group.label,
      context: {},
      ownerMapId: 'class'
    }
    const add = () =>
      attachCanvasPart(
        form as unknown as Parameters<typeof attachCanvasPart>[0],
        slot,
        createDefaultAuthoringArrayItem(group, form.state.values.features.length)
      )
    const orders = () => form.state.values.features.map((row) => (row as { order: number }).order)

    add()
    add()
    add()
    removeCanvasPart(form as unknown as Parameters<typeof removeCanvasPart>[0], {
      fieldName: 'features',
      rowIndex: 0,
      orderPath
    })
    expect(orders()).toEqual([1, 2])
    add()
    expect(orders()).toEqual([1, 2, 3])
  })
})

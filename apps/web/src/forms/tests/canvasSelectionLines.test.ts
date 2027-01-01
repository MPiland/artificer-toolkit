import { describe, expect, it } from 'vitest'
import { drow } from '@artificer-toolkit/source-data/srd/creatures/drow.js'
import { resolveFixtureNodeRuntime } from '#test/nodeRuntimeResolver'
import { buildAuthoringCanvasGraph, CANVAS_ROOT_ID } from '../canvas/authoringCanvasGraph'
import { listSelectionLines } from '../canvas/canvasSelectionLines'

describe("the lines of a selected box's branch", () => {
  const drowGraph = async () => {
    const values = structuredClone(drow) as unknown as Record<string, unknown>
    const model = await resolveFixtureNodeRuntime({ mapId: 'creature', values })
    return buildAuthoringCanvasGraph({ model, values, rootKindLabel: 'Creature', openAll: true })
  }
  /** The titles of the boxes whose line in is lit, in the graph's order. */
  const lit = (graph: Awaited<ReturnType<typeof drowGraph>>, selectedId: string | undefined) => {
    const lines = listSelectionLines(graph, selectedId)
    return graph.filter((node) => lines.has(node.id)).map((node) => node.title)
  }

  it('lights the way back to the root and everything that grows out of a middle box', async () => {
    const graph = await drowGraph()
    const middle = graph.find((node) => node.title === 'Failed by 5 or more')!
    // Not the other margin's box beside it, nor the attack's other parts.
    expect(lit(graph, middle.id)).toEqual([
      'Features',
      'Hand Crossbow',
      'Ranged Weapon Attack',
      'Follow-up Save',
      'On Failure',
      'Failed by 5 or more',
      'Poisoned',
      'Unconscious',
      'The holder takes damage, Anyone',
      'Rouse'
    ])
  })

  it('lights only the way back to the root from a box nothing grows out of', async () => {
    const graph = await drowGraph()
    const middle = graph.find((node) => node.title === 'Failed by 5 or more')!
    const leaf = graph.find((node) => node.parentId === middle.id && node.title === 'Poisoned')!
    expect(graph.some((node) => node.parentId === leaf.id)).toBe(false)
    expect(lit(graph, leaf.id)).toEqual([
      'Features',
      'Hand Crossbow',
      'Ranged Weapon Attack',
      'Follow-up Save',
      'On Failure',
      'Failed by 5 or more',
      'Poisoned'
    ])
  })

  it('lights nothing for the root, which every box grows out of, or with nothing selected', async () => {
    const graph = await drowGraph()
    expect(graph.length).toBeGreaterThan(1)
    expect(lit(graph, CANVAS_ROOT_ID)).toEqual([])
    expect(lit(graph, undefined)).toEqual([])
  })
})

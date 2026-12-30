import { describe, expect, it } from 'vitest'
import { EFFECT_NODE_MAP } from '../domains/effects/maps/effect.js'
import { EFFECT_FIELD_SECTIONS } from '../domains/effects/maps/effectFieldSections.js'
import { resolveNodeMapSteps, type RuntimeNodeEntry } from '#utils'

type NodeMapEntries = Record<string, RuntimeNodeEntry>

/** Every node map the effect editors open, from the effect down. */
function reachableMaps(root: { nodes: NodeMapEntries }) {
  const maps = new Set<NodeMapEntries>()
  const visit = ({ nodes: map }: { nodes: NodeMapEntries }) => {
    if (maps.has(map)) return
    maps.add(map)
    for (const node of Object.values(map)) if (node.kind === 'GROUP') visit(node.nodes())
  }
  visit(root)
  const groups = new Set<unknown>(Object.values(EFFECT_FIELD_SECTIONS))
  return [...maps].filter((map) => Object.values(map).some((node) => groups.has(node.section)))
}

/** The fields of this map that a condition reads. */
function readPaths(condition: unknown, from: 'LOCAL' | 'PARENT'): string[] {
  if (Array.isArray(condition)) return condition.flatMap((item) => readPaths(item, from))
  if (!condition || typeof condition !== 'object') return []
  const predicate = condition as { from?: string; path?: unknown[] }
  if (predicate.path && predicate.from === from) return [String(predicate.path[0])]
  return Object.values(condition).flatMap((item) => readPaths(item, from))
}

/** The nodes whose visibility depends on the field: its siblings, and groups whose map reads it. */
function dependentsOf(map: NodeMapEntries, field: string) {
  return Object.values(map).filter(
    (node) =>
      readPaths(node.showIf, 'LOCAL').includes(field) ||
      (node.kind === 'GROUP' &&
        Object.values(node.nodes().nodes).some((child) =>
          readPaths(child.showIf, 'PARENT').includes(field)
        ))
  )
}

const maps = reachableMaps(EFFECT_NODE_MAP)

describe('effect editor field sections', () => {
  it('keeps every group of an editor on its Details page', () => {
    const pages = maps.map((map) => resolveNodeMapSteps({ nodes: map }).map((step) => step.label))

    expect(maps.length).toBeGreaterThan(3)
    expect(pages).toEqual(maps.map(() => ['Details']))
  })

  it('keeps required fields, and fields that others depend on, under Details', () => {
    const misplaced = maps.flatMap((map) =>
      Object.entries(map).flatMap(([id, node]) => {
        if (!node.section || node.section.id === 'default') return []
        const dependents = dependentsOf(map, String(node.path[0]))
        const needed = Boolean(node.requiredIf) || dependents.length > 0
        const keptTogether =
          dependents.length > 0 &&
          dependents.every((other) => other.section?.id === node.section?.id)
        return needed && !keptTogether ? [`${node.section.label}: ${id}`] : []
      })
    )

    expect([...new Set(misplaced)].sort()).toEqual([])
  })

  it('never gives a group the name of a field on the same page', () => {
    const clashes = maps.flatMap((map) => {
      const groups = new Set(
        Object.values(map).flatMap((node) =>
          node.section && node.section.id !== 'default' ? [node.section.label] : []
        )
      )
      return Object.values(map).flatMap((node) => (groups.has(node.label) ? [node.label] : []))
    })

    expect(clashes).toEqual([])
  })
})

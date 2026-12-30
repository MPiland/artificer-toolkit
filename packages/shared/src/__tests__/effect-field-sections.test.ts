import { describe, expect, it } from 'vitest'
import { EFFECT_NODE_MAP } from '../domains/effects/maps/effect.js'
import { EFFECT_FIELD_SECTIONS } from '../domains/effects/maps/effectFieldSections.js'
import { resolveNodeMapSteps, type RuntimeNodeEntry } from '#utils'

type NodeMapEntries = Record<string, RuntimeNodeEntry>

/** A group's map, which it may declare lazily. */
function childMap(node: object | undefined): { nodes: NodeMapEntries } {
  if (!node || !('nodes' in node)) throw new Error('Expected a group node.')
  const { nodes } = node as Extract<RuntimeNodeEntry, { kind: 'GROUP' }>
  return typeof nodes === 'function' ? nodes() : nodes
}

/** Every node map the effect editors open, from the effect down. */
function reachableMaps(root: { nodes: NodeMapEntries }) {
  const maps = new Set<NodeMapEntries>()
  const visit = ({ nodes: map }: { nodes: NodeMapEntries }) => {
    if (maps.has(map)) return
    maps.add(map)
    for (const node of Object.values(map)) if (node.kind === 'GROUP') visit(childMap(node))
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
        Object.values(childMap(node).nodes).some((child) =>
          readPaths(child.showIf, 'PARENT').includes(field)
        ))
  )
}

/** The headings a map draws, apart from the "Details" every map opens with. */
function sectionLabels(map: NodeMapEntries) {
  return new Set(
    Object.values(map).flatMap((node) =>
      node.section && node.section.id !== 'default' ? [node.section.label] : []
    )
  )
}

/** The maps drawn on this map's page: branch, summary and focused groups open elsewhere. */
function shownWith(
  map: NodeMapEntries,
  trail: string[] = [],
  open: ReadonlySet<NodeMapEntries> = new Set([map])
): { through: string; map: NodeMapEntries }[] {
  return Object.entries(map).flatMap(([id, node]) => {
    if (node.kind !== 'GROUP') return []
    if (['branch', 'summary', 'focused'].includes(String(node.presentation))) return []
    const nested = childMap(node).nodes
    if (open.has(nested)) return []
    const through = [...trail, id]
    return [
      { through: through.join(' > '), map: nested },
      ...shownWith(nested, through, new Set([...open, nested]))
    ]
  })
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

  // Only the three pages' own headings are checked. Editors nested two levels down may still repeat.
  it("never repeats an effect, path or result page's own heading before a nested effect is chosen", () => {
    const path = childMap(EFFECT_NODE_MAP.nodes.paths)
    const pages = { effect: EFFECT_NODE_MAP, path, result: childMap(path.nodes.results) }
    const repeats = Object.entries(pages).flatMap(([page, { nodes }]) => {
      const own = sectionLabels(nodes)
      return shownWith(nodes).flatMap((nested) =>
        [...sectionLabels(nested.map)]
          .filter((label) => own.has(label))
          .map((label) => `${page} > ${nested.through}: ${label}`)
      )
    })

    expect([...new Set(repeats)].sort()).toEqual([])
  })
})

import { describe, expect, it } from 'vitest'

import {
  CREATURE_FEATURE_NODE_MAP,
  CREATURE_OPTION_NODE_MAP,
  FEATURE_NODE_MAP,
  OPTION_NODE_MAP,
  VEHICLE_FEATURE_NODE_MAP,
  VEHICLE_OPTION_NODE_MAP
} from '#maps'

type ChildMap = { mapId: string; nodes: Record<string, unknown> }

/** The node map a group node opens. */
function childMap(candidate: unknown) {
  const node = candidate as { kind: string; nodes?: ChildMap | (() => ChildMap) } | undefined
  if (node?.kind !== 'GROUP' || !node.nodes) throw new Error('Expected a group node.')
  return typeof node.nodes === 'function' ? node.nodes() : node.nodes
}

describe('Creature-only Feature authoring fields (D51, D57)', () => {
  it('offers a versatile grip and an option action reference only in Creature editors', () => {
    expect(childMap(CREATURE_FEATURE_NODE_MAP.nodes.effects).nodes.grip).toBeDefined()
    expect(childMap(CREATURE_FEATURE_NODE_MAP.nodes.options).mapId).toBe('creatureOption')
    expect(CREATURE_OPTION_NODE_MAP.nodes.actionReference).toBeDefined()
    expect(childMap(CREATURE_OPTION_NODE_MAP.nodes.effects).nodes.grip).toBeDefined()

    expect(childMap(FEATURE_NODE_MAP.nodes.effects).nodes.grip).toBeUndefined()
    expect(childMap(FEATURE_NODE_MAP.nodes.options).mapId).toBe('option')
    expect(OPTION_NODE_MAP.nodes.actionReference).toBeUndefined()
    expect(childMap(OPTION_NODE_MAP.nodes.effects).nodes.grip).toBeUndefined()
  })
})

describe('Creature restrictions, which nothing reads (RULES-10)', () => {
  it('offers no Restrictions of a Creature feature or option, nor On Use ones of their effects', () => {
    for (const [creature, other] of [
      [CREATURE_FEATURE_NODE_MAP, FEATURE_NODE_MAP],
      [CREATURE_OPTION_NODE_MAP, OPTION_NODE_MAP]
    ] as const) {
      expect(creature.nodes).not.toHaveProperty('restrictions')
      expect(other.nodes).toHaveProperty('restrictions')
      const paths = (map: typeof creature | typeof other) =>
        childMap(childMap(map.nodes.effects).nodes.paths).nodes
      const { useRestrictions, ...kept } = paths(other)
      expect(useRestrictions).toBeDefined()
      expect(paths(creature)).toEqual(kept)
    }
  })
})

describe('what a Creature or a Vehicle feature gives (RULES-10)', () => {
  it('offers the grants each reads, and none on their options', () => {
    expect(Object.keys(childMap(CREATURE_FEATURE_NODE_MAP.nodes.grants).nodes)).toEqual([
      'modifiers',
      'spells',
      'spellSlots'
    ])
    for (const map of [CREATURE_OPTION_NODE_MAP, VEHICLE_FEATURE_NODE_MAP, VEHICLE_OPTION_NODE_MAP])
      expect(map.nodes).not.toHaveProperty('grants')
    for (const map of [FEATURE_NODE_MAP, OPTION_NODE_MAP])
      expect(Object.keys(childMap(map.nodes.grants).nodes)).toHaveLength(6)
  })

  it('offers no restriction anywhere on a Vehicle', () => {
    expect(childMap(VEHICLE_FEATURE_NODE_MAP.nodes.options).mapId).toBe('vehicleOption')
    for (const map of [VEHICLE_FEATURE_NODE_MAP, VEHICLE_OPTION_NODE_MAP]) {
      expect(map.nodes).not.toHaveProperty('restrictions')
      const paths = childMap(childMap(map.nodes.effects).nodes.paths).nodes
      expect(Object.keys(paths).filter((nodeId) => /restrictions/i.test(nodeId))).toEqual([])
      expect(paths).toHaveProperty('results')
    }
  })
})

describe('Creature spellCast authoring (REACTION-4.T3h)', () => {
  it('authors a cast level from core nodes, only in Creature editors', () => {
    const creatureEffect = childMap(CREATURE_FEATURE_NODE_MAP.nodes.effects).nodes
    expect(Object.keys(childMap(creatureEffect.spellCast).nodes)).toEqual(['castLevel'])
    expect(
      childMap(childMap(CREATURE_OPTION_NODE_MAP.nodes.effects).nodes.spellCast).nodes
    ).toBeDefined()

    expect(childMap(FEATURE_NODE_MAP.nodes.effects).nodes.spellCast).toBeUndefined()
    expect(childMap(OPTION_NODE_MAP.nodes.effects).nodes.spellCast).toBeUndefined()
  })
})

describe('Creature attack slot authoring (ATTACK-11.3)', () => {
  it('authors alternatives of slots with fillers, flags and a condition, only in Creature editors', () => {
    const set = childMap(CREATURE_FEATURE_NODE_MAP.nodes.attackSlots)
    expect(Object.keys(set.nodes)).toEqual(['alternatives'])
    const slot = childMap(childMap(set.nodes.alternatives).nodes.slots)
    expect(Object.keys(slot.nodes)).toEqual([
      'count',
      'fillers',
      'optional',
      'comesFirst',
      'condition'
    ])
    expect(Object.keys(childMap(slot.nodes.fillers).nodes)).toEqual(['kind', 'featureId'])
    expect(Object.keys(childMap(slot.nodes.condition).nodes)).toEqual(['kind', 'size'])

    expect(FEATURE_NODE_MAP.nodes.attackSlots).toBeUndefined()
    expect(OPTION_NODE_MAP.nodes.attackSlots).toBeUndefined()
  })
})

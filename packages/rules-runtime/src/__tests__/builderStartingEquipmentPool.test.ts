import { describe, expect, it } from 'vitest'
import type { StartingEquipmentAuthored } from '@artificer-toolkit/shared/authored'
import { isEquipmentInStartingEquipmentPool } from '@artificer-toolkit/shared/authored'
import {
  CharacterStartingEquipmentChoice,
  CharacterStartingEquipmentSource
} from '@artificer-toolkit/shared/subjects/authored'
import { resolveEquipmentAuthored } from '@artificer-toolkit/shared/subjects/compilers'
import { srdClasses } from '@artificer-toolkit/source-data/srd/classes/index.js'
import { fighter } from '@artificer-toolkit/source-data/srd/classes/fighter.js'
import { longsword } from '@artificer-toolkit/source-data/srd/equipment/longsword.js'
import { srdEquipment } from '@artificer-toolkit/source-data/srd/equipment/index.js'
import { whipPlus1 } from '@artificer-toolkit/source-data/srd/equipment/whip-plus-1.js'
import { srdSystemRecord } from '@artificer-toolkit/source-data/srd/vocabulary.js'
import { createCharacterBuilderCatalog } from '../character/builderCatalog.js'
import { isStartingEquipmentDecisionComplete } from '../character/builderStartingEquipment.js'

const catalog = createCharacterBuilderCatalog({
  system: srdSystemRecord,
  races: [],
  classes: [],
  backgrounds: [],
  equipment: srdEquipment.map((document) =>
    resolveEquipmentAuthored(document, (id) => srdEquipment.find((parent) => parent.id === id))
  ),
  feats: [],
  spells: []
})

type PoolItem = Parameters<typeof isEquipmentInStartingEquipmentPool>[0]
const poolItems = srdClasses.flatMap((sourceClass) =>
  ('startingEquipment' in sourceClass ? (sourceClass.startingEquipment?.sets ?? []) : [])
    .flatMap((set) => set.groups.flatMap((group) => group.options))
    .flatMap((option) => option.items)
    .filter(
      (item): item is typeof item & PoolItem =>
        'selectionKind' in item &&
        item.selectionKind === 'CHOSEN' &&
        'authoringModeKind' in item &&
        item.authoringModeKind === 'ALL'
    )
)

describe('starting equipment kind pools', () => {
  it('offer no magic item to any SRD class pool, and still offer plain ones', () => {
    expect(poolItems.length).toBeGreaterThan(0)
    for (const item of poolItems) {
      const offered = catalog.equipment.filter((equipment) =>
        isEquipmentInStartingEquipmentPool(item, equipment)
      )
      expect(offered.length).toBeGreaterThan(0)
      expect(offered.filter((equipment) => equipment.properties.includes('MAGIC'))).toEqual([])
    }
  })

  it('refuses a magic item chosen from the Fighter martial weapon pool', () => {
    const pool = ('startingEquipment' in fighter ? (fighter.startingEquipment?.sets ?? []) : [])
      .flatMap((set) => set.groups.flatMap((group) => group.options))
      .flatMap((option) => option.items)
      .find(
        (item): item is typeof item & PoolItem & { id: string; count: number } =>
          'selectionKind' in item && item.selectionKind === 'CHOSEN'
      )
    if (!pool) throw new Error('Missing Fighter weapon pool.')
    const startingEquipment: StartingEquipmentAuthored = {
      id: crypto.randomUUID(),
      sets: [
        {
          id: crypto.randomUUID(),
          order: 0,
          groups: [
            {
              id: 'group',
              order: 0,
              options: [{ id: 'option', order: 0, items: [{ ...pool, count: 1 }] }]
            }
          ]
        }
      ]
    }
    const decisionFor = (equipmentId: string) => ({
      source: CharacterStartingEquipmentSource.CLASS,
      choice: CharacterStartingEquipmentChoice.EQUIPMENT,
      groups: [
        {
          groupId: 'group',
          optionId: 'option',
          selections: [{ selectionKey: pool.id, equipmentId, quantity: 1 }]
        }
      ]
    })
    expect(
      isStartingEquipmentDecisionComplete(
        startingEquipment,
        decisionFor(longsword.id),
        catalog,
        false
      )
    ).toBe(true)
    expect(
      isStartingEquipmentDecisionComplete(
        startingEquipment,
        decisionFor(whipPlus1.id),
        catalog,
        false
      )
    ).toBe(false)
  })
})

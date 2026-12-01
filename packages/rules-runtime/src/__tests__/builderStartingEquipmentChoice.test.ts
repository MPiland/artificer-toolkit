import { describe, expect, it } from 'vitest'
import { createEmptyCharacterAuthored } from '@artificer-toolkit/shared/character'
import type { StartingEquipmentAuthored } from '@artificer-toolkit/shared/authored'
import {
  CharacterStartingEquipmentChoice,
  CharacterStartingEquipmentSource
} from '@artificer-toolkit/shared/subjects/authored'
import { resolveEquipmentAuthored } from '@artificer-toolkit/shared/subjects/compilers'
import { diplomatsPack } from '@artificer-toolkit/source-data/srd/equipment/diplomats-pack.js'
import { explorersPack } from '@artificer-toolkit/source-data/srd/equipment/explorers-pack.js'
import { srdEquipment } from '@artificer-toolkit/source-data/srd/equipment/index.js'
import { srdSystemRecord } from '@artificer-toolkit/source-data/srd/vocabulary.js'
import { createCharacterBuilderCatalog } from '../character/builderCatalog.js'
import { isStartingEquipmentDecisionComplete } from '../character/builderStartingEquipment.js'
import {
  expandStartingEquipmentPacks,
  materializeCharacterStartingEquipment
} from '../character/characterStartingEquipmentState.js'

const resolved = srdEquipment.map((document) =>
  resolveEquipmentAuthored(document, (id) => srdEquipment.find((parent) => parent.id === id))
)
const catalog = createCharacterBuilderCatalog({
  system: srdSystemRecord,
  races: [],
  classes: [],
  backgrounds: [],
  equipment: resolved,
  feats: [],
  spells: []
})

const packageOnly: StartingEquipmentAuthored = {
  id: 'package',
  sets: [
    {
      id: 'set',
      order: 0,
      groups: [{ id: 'group', order: 0, options: [{ id: 'option', order: 0, items: [] }] }]
    }
  ]
}
const startingGold = { currencyId: 'gp', dieConfig: '5d4', multiplier: 10 }

function decision(
  choice: CharacterStartingEquipmentChoice,
  extra: Partial<{ groups: { groupId: string; optionId: string }[]; goldTotal: number }> = {}
) {
  return {
    source: CharacterStartingEquipmentSource.CLASS,
    choice,
    groups: extra.groups ?? [],
    ...(extra.goldTotal ? { gold: { goldOption: '5d4', totalGold: extra.goldTotal } } : {})
  }
}

const picked = { groups: [{ groupId: 'group', optionId: 'option' }] }

describe('starting equipment or starting gold', () => {
  it('is incomplete until a class with starting gold picks one', () => {
    for (const undecided of [
      undefined,
      decision(CharacterStartingEquipmentChoice.UNDECIDED, picked)
    ])
      expect(isStartingEquipmentDecisionComplete(packageOnly, undecided, catalog, true)).toBe(false)
  })

  it('completes with the equipment package picked, or with rolled gold', () => {
    expect(
      isStartingEquipmentDecisionComplete(
        packageOnly,
        decision(CharacterStartingEquipmentChoice.EQUIPMENT, picked),
        catalog,
        true
      )
    ).toBe(true)
    expect(
      isStartingEquipmentDecisionComplete(
        packageOnly,
        decision(CharacterStartingEquipmentChoice.GOLD, { goldTotal: 120 }),
        catalog,
        true
      )
    ).toBe(true)
    expect(
      isStartingEquipmentDecisionComplete(
        packageOnly,
        decision(CharacterStartingEquipmentChoice.GOLD),
        catalog,
        true
      )
    ).toBe(false)
  })

  it('treats a class without starting gold as package-only and refuses a gold choice there', () => {
    expect(
      isStartingEquipmentDecisionComplete(
        packageOnly,
        decision(CharacterStartingEquipmentChoice.UNDECIDED, picked),
        catalog,
        false
      )
    ).toBe(true)
    expect(
      isStartingEquipmentDecisionComplete(
        packageOnly,
        decision(CharacterStartingEquipmentChoice.GOLD, { goldTotal: 120 }),
        catalog,
        false
      )
    ).toBe(false)
  })

  function characterWith(chosen: ReturnType<typeof decision>) {
    const character = createEmptyCharacterAuthored({
      id: 'character',
      systemId: srdSystemRecord.id,
      userId: 'user'
    })
    character.intent.startingEquipment = { class: chosen }
    return character
  }

  it('materializes rolled gold for the gold choice and nothing while undecided', () => {
    const gold = materializeCharacterStartingEquipment(
      characterWith(decision(CharacterStartingEquipmentChoice.GOLD, { goldTotal: 120 })),
      { classStartingEquipment: packageOnly, classStartingGold: startingGold }
    )
    expect(gold.changed).toBe(true)
    expect(gold.character.state.currency[0]?.currencies).toEqual([
      { currencyId: 'gp', kind: 'RULESET', amount: 120 }
    ])

    const undecided = materializeCharacterStartingEquipment(
      characterWith(decision(CharacterStartingEquipmentChoice.UNDECIDED, picked)),
      { classStartingEquipment: packageOnly, classStartingGold: startingGold }
    )
    expect(undecided.changed).toBe(false)
  })
})

describe('starting equipment packs', () => {
  it('land as one container each holding the authored contents, not loose items', () => {
    const character = createEmptyCharacterAuthored({
      id: 'character',
      systemId: srdSystemRecord.id,
      userId: 'user'
    })
    character.state.equipment.inventory.push(
      { id: 'diplomat-stack', equipmentId: diplomatsPack.id, quantity: 1 },
      { id: 'explorer-stack', equipmentId: explorersPack.id, quantity: 1 }
    )

    const { character: packed, changed } = expandStartingEquipmentPacks(
      character,
      new Map([
        [diplomatsPack.id, 1],
        [explorersPack.id, 1]
      ]),
      resolved
    )

    expect(changed).toBe(true)
    const inventory = packed.state.equipment.inventory
    for (const pack of [diplomatsPack, explorersPack]) {
      const containers = inventory.filter((item) => item.equipmentId === pack.id)
      expect(containers).toHaveLength(1)
      expect(containers[0]?.containerId).toBeUndefined()
      const contents = inventory
        .filter((item) => item.containerId === containers[0]?.id)
        .map(({ equipmentId, quantity }) => ({ equipmentId, quantity }))
      expect(contents).toEqual(
        (resolved.find((record) => record.id === pack.id)?.contains ?? []).map(
          ({ equipmentId, quantity }) => ({ equipmentId, quantity })
        )
      )
    }
    expect(inventory.filter((item) => !item.containerId).map((item) => item.equipmentId)).toEqual([
      diplomatsPack.id,
      explorersPack.id
    ])
  })
})

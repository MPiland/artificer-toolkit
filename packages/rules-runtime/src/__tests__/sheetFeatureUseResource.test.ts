import { describe, expect, it } from 'vitest'
import { bard } from '@artificer-toolkit/source-data/srd/classes/bard.js'

import { prepareFixtureSheet, readyFighterFixture } from '../testing/characterContextFixtures.js'

async function bardSheet() {
  const { character, documents } = readyFighterFixture()
  if (bard.category !== 'BASE') throw new Error('Expected the canonical parent Bard class.')
  // Only the Bard's authored features and resource matter here; its choices are stripped so the Character is ready.
  const { spellcasting: _spellcasting, ...bardWithoutSpellcasting } = bard
  const playableBard = {
    ...bardWithoutSpellcasting,
    proficiencies: [],
    startingEquipment: { ...bard.startingEquipment!, sets: [] }
  }
  return prepareFixtureSheet({
    character: {
      ...character,
      intent: {
        ...character.intent,
        classes: [{ classId: bard.id, classLevel: 1 }],
        hitpoints: {
          method: 'FIXED',
          levels: [{ level: 1, classId: bard.id, classLevel: 1, value: 8 }]
        }
      }
    },
    documents: { ...documents, CLASS: [playableBard] }
  })
}

describe('Sheet feature use resource', () => {
  it('links a feature with an authored use resource to the same pool its Action spends', async () => {
    const { sheet } = await bardSheet()
    const action = sheet.actions.items.find((item) => item.label === 'Bardic Inspiration')
    const feature = sheet.reference.features.find((item) => item.label === 'Bardic Inspiration')

    expect(action?.resourceGrantId).toBeDefined()
    expect(feature?.resourceGrantId).toBe(action?.resourceGrantId)
    expect(feature?.resourceCost).toBe(action?.resourceCost)
    expect(sheet.resources.items.some((item) => item.id === feature?.resourceGrantId)).toBe(true)
  })
})

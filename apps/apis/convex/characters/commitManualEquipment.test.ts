import { describe, expect, it } from 'vitest'
import { SRD_CONTENT_SOURCE } from '@artificer-toolkit/source-data/srd/catalogue.js'
import { club } from '@artificer-toolkit/source-data/srd/equipment/club.js'
import { diplomatsPack } from '@artificer-toolkit/source-data/srd/equipment/diplomats-pack.js'
import { explorersPack } from '@artificer-toolkit/source-data/srd/equipment/explorers-pack.js'
import { srdEquipment } from '@artificer-toolkit/source-data/srd/equipment/index.js'
import { thievesTools } from '@artificer-toolkit/source-data/srd/equipment/thieves-tools.js'
import { SRD_CURRENCIES } from '@artificer-toolkit/source-data/srd/vocabulary.js'
import { api } from '../_generated/api'
import { importedSubject, importSeededSubjects } from '../../tests/fixtures/publication'
import { readyCharacterFixture } from '../../tests/fixtures/readyCharacter'

const currencyId = (code: string) => {
  const currency = SRD_CURRENCIES.find((candidate) => candidate.code === code)
  if (!currency) throw new Error(`Missing SRD currency ${code}.`)
  return currency.id
}

async function commitWithManualState(
  manual: (state: { equipment: { inventory: unknown[] }; currency: unknown[] }) => void
) {
  const fixture = await readyCharacterFixture()
  await importSeededSubjects(fixture.t, {
    contentSourceId: SRD_CONTENT_SOURCE.id,
    subjects: [
      importedSubject({ subjectKind: 'EQUIPMENT', ...thievesTools, document: thievesTools })
    ]
  })
  const { draft, character } = await fixture.createCharacter()
  const state = structuredClone(character.state)
  manual(state)
  await fixture.owner.caller.mutation(api.characters.commit.commit, {
    expectedDraftId: draft.id,
    mode: 'create',
    character: { ...character, state }
  })
  const sheet = await fixture.owner.caller.query(api.characters.sheet.get, { id: character.id })
  if (!sheet) throw new Error('Missing Sheet.')
  return sheet
}

describe.each([diplomatsPack, explorersPack])(
  'starting equipment pack $id reaches the committed Sheet',
  (pack) => {
    it('lands as one container per pack holding its authored contents', async () => {
      const fixture = await readyCharacterFixture({}, pack)
      const authoredContents = 'contains' in pack ? (pack.contains ?? []) : []
      const contents = srdEquipment.filter((document) =>
        authoredContents.some((content) => content.equipmentId === document.id)
      )
      for (let start = 0; start < contents.length; start += 10)
        await importSeededSubjects(fixture.t, {
          contentSourceId: SRD_CONTENT_SOURCE.id,
          subjects: contents
            .slice(start, start + 10)
            .map((document) => importedSubject({ subjectKind: 'EQUIPMENT', ...document, document }))
        })
      const { draft, character } = await fixture.createCharacter()
      await fixture.owner.caller.mutation(api.characters.commit.commit, {
        expectedDraftId: draft.id,
        mode: 'create',
        character
      })
      const sheet = await fixture.owner.caller.query(api.characters.sheet.get, { id: character.id })
      if (!sheet) throw new Error('Missing Sheet.')

      // The fixture's background grants two of the pack.
      const containers = (sheet.inventory.containers ?? []).filter(
        (container) =>
          sheet.inventory.items.find((item) => item.id === container.id)?.equipmentId === pack.id
      )
      expect(containers).toHaveLength(2)
      for (const container of containers) {
        const held = sheet.inventory.items
          .filter((item) => item.containerId === container.id)
          .map(({ equipmentId, quantity }) => ({ equipmentId, quantity }))
        const byEquipment = (left: { equipmentId: string }, right: { equipmentId: string }) =>
          left.equipmentId.localeCompare(right.equipmentId)
        expect([...held].sort(byEquipment)).toEqual(
          authoredContents
            .map(({ equipmentId, quantity }) => ({ equipmentId, quantity }))
            .sort(byEquipment)
        )
      }
      expect(
        sheet.inventory.items.filter(
          (item) =>
            !item.containerId && item.equipmentId !== pack.id && item.equipmentId !== club.id
        )
      ).toEqual([])
    })
  }
)

describe('Builder manual equipment reaches the committed Sheet', () => {
  it('keeps a manual inventory item the Builder added', async () => {
    const sheet = await commitWithManualState((state) => {
      state.equipment.inventory.push({
        id: crypto.randomUUID(),
        equipmentId: thievesTools.id,
        quantity: 1
      })
    })
    expect(sheet.inventory.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ equipmentId: thievesTools.id, quantity: 1 })
      ])
    )
  })

  it('keeps each manual currency denomination apart', async () => {
    const sheet = await commitWithManualState((state) => {
      state.currency.push(
        {
          id: crypto.randomUUID(),
          currencies: [{ kind: 'RULESET', currencyId: currencyId('PP'), amount: 1 }]
        },
        {
          id: crypto.randomUUID(),
          currencies: [{ kind: 'RULESET', currencyId: currencyId('SP'), amount: 5 }]
        }
      )
    })
    const amountOf = (code: string) =>
      sheet.inventory.currencies
        .filter((currency) => currency.currencyId === currencyId(code))
        .reduce((sum, currency) => sum + currency.amount, 0)
    expect(amountOf('PP')).toBe(1)
    expect(amountOf('SP')).toBe(5)
  })
})

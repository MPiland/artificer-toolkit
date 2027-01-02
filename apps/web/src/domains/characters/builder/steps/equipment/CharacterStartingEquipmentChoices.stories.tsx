import type { Meta, StoryObj } from '@storybook/tanstack-react'
import { useState } from 'react'
import type { CharacterBuilderStartingEquipmentViewDto } from '@artificer-toolkit/schema/api/characters'
import { CharacterStartingEquipmentChoice } from '@artificer-toolkit/shared/subjects/authored'
import type { CharacterStartingEquipmentDecision } from '../../core/characterBuilder.types'
import { CharacterStartingEquipmentChoices } from './CharacterStartingEquipmentChoices'
import { createStartingEquipmentDecision } from './startingEquipment'

const view = {
  source: 'CLASS',
  sourceLabel: 'Fighter',
  choiceLabels: {},
  startingGold: { dieConfig: '5d4', multiplier: 10, currencyId: 'gp' },
  startingEquipment: {
    id: 'fighter-starting-equipment',
    sets: [
      {
        id: 'fighter-set',
        order: 1,
        groups: [
          {
            id: 'armor',
            order: 1,
            options: [
              {
                id: 'chain-mail',
                order: 1,
                items: [
                  {
                    id: 'chain-mail-item',
                    order: 1,
                    startingEquipmentKind: 'EQUIPMENT',
                    selectionKind: 'GRANTED',
                    quantity: 1,
                    authoringModeKind: 'SELECTED',
                    equipmentIds: ['chain-mail']
                  }
                ]
              },
              {
                id: 'leather',
                order: 2,
                items: [
                  {
                    id: 'leather-item',
                    order: 1,
                    startingEquipmentKind: 'EQUIPMENT',
                    selectionKind: 'GRANTED',
                    quantity: 1,
                    authoringModeKind: 'SELECTED',
                    equipmentIds: ['leather-armor']
                  }
                ]
              }
            ]
          }
        ]
      }
    ]
  }
} satisfies CharacterBuilderStartingEquipmentViewDto

type StoryArgs = {
  choice: CharacterStartingEquipmentChoice
  hasStartingGold: boolean
}

const meta = {
  title: 'Domains/Characters/Builder/Starting equipment or gold',
  args: { choice: CharacterStartingEquipmentChoice.UNDECIDED, hasStartingGold: true },
  render: function StartingEquipmentOrGold({ choice, hasStartingGold }) {
    const [decision, setDecision] = useState<CharacterStartingEquipmentDecision>({
      ...createStartingEquipmentDecision('CLASS'),
      choice,
      ...(choice === CharacterStartingEquipmentChoice.GOLD
        ? { gold: { goldOption: '5d4', totalGold: 0 } }
        : {})
    })

    return (
      <div style={{ maxWidth: 760 }}>
        <CharacterStartingEquipmentChoices
          choiceId='class-equipment'
          currencyOptions={[{ id: 'gp', label: 'gp' }]}
          decision={decision}
          equipmentOptions={[
            { id: 'chain-mail', label: 'Chain Mail' },
            { id: 'leather-armor', label: 'Leather Armor' }
          ]}
          onChange={setDecision}
          readOnly={false}
          view={{ ...view, startingGold: hasStartingGold ? view.startingGold : undefined }}
        />
      </div>
    )
  }
} satisfies Meta<StoryArgs>

export default meta
type Story = StoryObj<typeof meta>

/** A Class with starting gold: two plain options, neither picked, no item choices yet. */
export const Undecided: Story = {}

/** The equipment package is picked, so its item choices show. */
export const Equipment: Story = { args: { choice: CharacterStartingEquipmentChoice.EQUIPMENT } }

/** Rolled gold is picked: the formula's roll and an editable total show instead. */
export const Gold: Story = { args: { choice: CharacterStartingEquipmentChoice.GOLD } }

/** A source without starting gold offers only its package. */
export const PackageOnly: Story = {
  args: { choice: CharacterStartingEquipmentChoice.EQUIPMENT, hasStartingGold: false }
}

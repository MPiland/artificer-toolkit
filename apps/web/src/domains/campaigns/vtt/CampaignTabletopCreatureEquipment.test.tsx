import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  encounterCommandInputDtoSchema,
  type EncounterCommandResultDto,
  type EncounterGmProjectionDto,
  type ReplaceCreatureEquipmentInputDto
} from '@artificer-toolkit/schema/api/encounters'
import { renderWithAppProviders } from '#test/renderWithAppProviders'
import {
  createTabletopCampaign,
  tabletopArmedCreature,
  tabletopArmedGmEncounter,
  tabletopCatalogueItem as catalogueItem,
  tabletopCreatureShield as shield,
  tabletopCreatureWeapon as weapon,
  tabletopGmEncounter,
  tabletopLiveScene,
  tabletopPlayerEncounter
} from './CampaignTabletop.stories.fixtures'
import { CampaignTabletopEncounterDrawer } from './CampaignTabletopEncounterDrawer'
import { LiveSessionCommandRejectedError } from './liveSessionClient'

const mocks = vi.hoisted(() => ({ useContentCatalogue: vi.fn() }))

vi.mock('#app/data/contentSnapshots/useContentCatalogue', () => ({
  useContentCatalogue: mocks.useContentCatalogue
}))

const loadedCatalogue = { items: [catalogueItem], isPending: false, isError: false }

/** The live table's drawer: what the room answers becomes the encounter the drawer shows next. */
function GmTable({
  initial = tabletopArmedGmEncounter,
  room
}: {
  initial?: EncounterGmProjectionDto
  room: (command: ReplaceCreatureEquipmentInputDto) => EncounterGmProjectionDto
}) {
  const [encounter, setEncounter] = useState(initial)
  return (
    <CampaignTabletopEncounterDrawer
      actorIdByTokenId={new Map()}
      connected
      currentActorMine={false}
      encounter={encounter}
      holds={[]}
      memberships={createTabletopCampaign('OWNER').memberships}
      pending={false}
      role='OWNER'
      scene={tabletopLiveScene}
      session={undefined}
      onCommand={() => undefined}
      onEndCharacterConcentration={() => undefined}
      onSendCommand={async (command) => {
        if (command.type !== 'REPLACE_CREATURE_EQUIPMENT')
          throw new Error(`Unexpected ${command.type}.`)
        const projection = room(command)
        setEncounter(projection)
        return {
          projection,
          roll: null,
          occurrence: null,
          evidenceRoll: null
        } satisfies EncounterCommandResultDto
      }}
    />
  )
}

/** The room's answer: the Creature with the given items and armor class. */
function roomAnswer(
  change: Pick<EncounterGmProjectionDto['actors'][number], 'equipment'> & { armorClass: number }
): EncounterGmProjectionDto {
  return {
    ...tabletopArmedGmEncounter,
    version: tabletopArmedGmEncounter.version + 1,
    actors: tabletopArmedGmEncounter.actors.map((actor) =>
      actor.id === tabletopArmedCreature.id
        ? {
            ...tabletopArmedCreature,
            equipment: change.equipment,
            statBlock: { ...tabletopArmedCreature.statBlock, armorClass: change.armorClass }
          }
        : actor
    )
  }
}

async function openEquipment(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: 'Open turn order' }))
  await user.click(
    await screen.findByRole('button', {
      name: `Equipment of ${tabletopArmedCreature.label}, Armor Class ${tabletopArmedCreature.statBlock.armorClass}`
    })
  )
  return within(screen.getByRole('region', { name: `Equipment of ${tabletopArmedCreature.label}` }))
}

const placeName = (label: string) => `Where ${tabletopArmedCreature.label} keeps ${label}`

describe('CampaignTabletopCreatureEquipment', () => {
  beforeEach(() => {
    mocks.useContentCatalogue.mockReset().mockReturnValue(loadedCatalogue)
  })

  it('shows the GM each item, where it is and the armor class the room reports', async () => {
    const user = userEvent.setup()
    renderWithAppProviders(<GmTable room={vi.fn()} />)
    const panel = await openEquipment(user)

    expect(panel.getByText('Armor Class 15')).toBeInTheDocument()
    expect(panel.getByRole('combobox', { name: placeName(weapon.label) })).toHaveValue('Main hand')
    expect(panel.getByRole('combobox', { name: placeName(shield.label) })).toHaveValue('Off hand')
    expect(panel.getAllByRole('listitem')).toHaveLength(2)
    expect(panel.getByRole('button', { name: 'Apply' })).toBeDisabled()
    expect(mocks.useContentCatalogue).toHaveBeenLastCalledWith('EQUIPMENT', {
      enabled: true,
      systemId: tabletopArmedCreature.systemId
    })
  })

  it('moves, adds and drops items in one command, then shows what the room answers', async () => {
    const user = userEvent.setup()
    const added = {
      loadoutEntryId: '55555555-5555-4555-8555-5555555555c3',
      equipmentId: catalogueItem.id,
      label: catalogueItem.label,
      quantity: 1,
      useState: 'OFF_HAND' as const
    }
    const room = vi.fn((_command: ReplaceCreatureEquipmentInputDto) =>
      roomAnswer({ equipment: [{ ...weapon, useState: 'CARRIED' }, added], armorClass: 16 })
    )
    renderWithAppProviders(<GmTable room={room} />)
    const panel = await openEquipment(user)

    await user.click(panel.getByRole('combobox', { name: placeName(weapon.label) }))
    await user.click(await panel.findByRole('option', { name: 'Carried' }))
    await user.click(panel.getByRole('button', { name: `Drop ${shield.label}` }))
    await user.click(
      panel.getByRole('combobox', { name: `Add an item to ${tabletopArmedCreature.label}` })
    )
    await user.click(await panel.findByRole('option', { name: catalogueItem.label }))
    await user.click(panel.getByRole('combobox', { name: placeName(catalogueItem.label) }))
    await user.click(await panel.findByRole('option', { name: 'Off hand' }))

    // Nothing is sent, and the armor class is not guessed, before the GM applies.
    expect(room).not.toHaveBeenCalled()
    expect(panel.getByText('Armor Class 15')).toBeInTheDocument()

    await user.click(panel.getByRole('button', { name: 'Apply' }))
    expect(await panel.findByText('Equipment updated.')).toBeInTheDocument()

    expect(room).toHaveBeenCalledTimes(1)
    const [command] = room.mock.calls[0]!
    expect(command).toEqual({
      type: 'REPLACE_CREATURE_EQUIPMENT',
      encounterId: tabletopArmedGmEncounter.id,
      commandId: expect.any(String),
      expectedVersion: tabletopArmedGmEncounter.version,
      actorId: tabletopArmedCreature.id,
      changed: [
        {
          loadoutEntryId: weapon.loadoutEntryId,
          equipmentId: weapon.equipmentId,
          useState: 'CARRIED'
        }
      ],
      added: [{ equipmentId: catalogueItem.id, useState: 'OFF_HAND' }],
      droppedLoadoutEntryIds: [shield.loadoutEntryId]
    })
    expect(encounterCommandInputDtoSchema.parse(command)).toEqual(command)

    expect(panel.getByText('Armor Class 16')).toBeInTheDocument()
    expect(panel.queryByText(shield.label)).not.toBeInTheDocument()
    expect(panel.getByRole('combobox', { name: placeName(catalogueItem.label) })).toHaveValue(
      'Off hand'
    )
    expect(panel.getByRole('button', { name: 'Apply' })).toBeDisabled()
  })

  it('shows the room’s refusal and keeps the changes for the GM to correct', async () => {
    const user = userEvent.setup()
    const message = 'A two-handed main-hand item blocks the off hand.'
    renderWithAppProviders(
      <GmTable
        room={(command) => {
          throw new LiveSessionCommandRejectedError({
            code: 'DOMAIN_REJECTED',
            commandId: command.commandId,
            currentSequence: 3,
            message,
            reason: 'SOURCE_REQUIREMENTS_NOT_MET',
            warnings: null,
            maintainedEffects: null
          })
        }}
      />
    )
    const panel = await openEquipment(user)

    await user.click(panel.getByRole('combobox', { name: placeName(weapon.label) }))
    await user.click(await panel.findByRole('option', { name: 'Worn' }))
    await user.click(panel.getByRole('button', { name: 'Apply' }))

    expect(await panel.findByRole('alert')).toHaveTextContent(message)
    expect(panel.getByRole('combobox', { name: placeName(weapon.label) })).toHaveValue('Worn')
    expect(panel.getByText('Armor Class 15')).toBeInTheDocument()
    expect(panel.getByRole('button', { name: 'Apply' })).toBeEnabled()
  })

  it('takes back a drop, an added item and every change without sending anything', async () => {
    const user = userEvent.setup()
    const room = vi.fn()
    renderWithAppProviders(<GmTable room={room} />)
    const panel = await openEquipment(user)

    await user.click(panel.getByRole('button', { name: `Drop ${shield.label}` }))
    expect(panel.getByText('Will be dropped')).toBeInTheDocument()
    await user.click(panel.getByRole('button', { name: `Keep ${shield.label}` }))
    expect(panel.getByRole('button', { name: 'Apply' })).toBeDisabled()

    await user.click(
      panel.getByRole('combobox', { name: `Add an item to ${tabletopArmedCreature.label}` })
    )
    await user.click(await panel.findByRole('option', { name: catalogueItem.label }))
    await user.click(panel.getByRole('button', { name: `Remove ${catalogueItem.label}` }))
    expect(panel.getByRole('button', { name: 'Apply' })).toBeDisabled()

    await user.click(panel.getByRole('button', { name: `Drop ${shield.label}` }))
    await user.click(panel.getByRole('button', { name: 'Undo changes' }))
    expect(panel.getByRole('combobox', { name: placeName(shield.label) })).toHaveValue('Off hand')
    expect(room).not.toHaveBeenCalled()
  })

  it('says when the equipment list could not be loaded', async () => {
    const user = userEvent.setup()
    mocks.useContentCatalogue.mockReturnValue({
      items: undefined,
      isPending: false,
      isError: true
    })
    renderWithAppProviders(<GmTable room={vi.fn()} />)
    const panel = await openEquipment(user)

    expect(panel.getByText('The equipment list could not be loaded.')).toBeInTheDocument()
    expect(panel.getByRole('button', { name: `Drop ${shield.label}` })).toBeEnabled()
  })

  it('offers no equipment to a player, a Character or a custom actor', async () => {
    const user = userEvent.setup()
    const { unmount } = renderWithAppProviders(
      <CampaignTabletopEncounterDrawer
        actorIdByTokenId={new Map()}
        connected
        currentActorMine={false}
        encounter={tabletopPlayerEncounter}
        holds={[]}
        memberships={createTabletopCampaign('PLAYER').memberships}
        pending={false}
        role='PLAYER'
        scene={tabletopLiveScene}
        session={undefined}
        onCommand={() => undefined}
        onEndCharacterConcentration={() => undefined}
        onSendCommand={vi.fn()}
      />
    )
    await user.click(screen.getByRole('button', { name: 'Open turn order' }))
    expect(screen.getByText(tabletopArmedCreature.label)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Equipment of/ })).not.toBeInTheDocument()
    unmount()

    // The GM's armed Creature has the control; the Character beside it does not.
    const armed = renderWithAppProviders(<GmTable room={vi.fn()} />)
    await user.click(screen.getByRole('button', { name: 'Open turn order' }))
    expect(screen.getAllByRole('button', { name: /^Equipment of/ })).toHaveLength(1)
    armed.unmount()

    // A custom actor has no stat block, so it has no loadout to change.
    renderWithAppProviders(<GmTable initial={tabletopGmEncounter} room={vi.fn()} />)
    await user.click(screen.getByRole('button', { name: 'Open turn order' }))
    expect(screen.getByRole('dialog', { name: 'Turn order' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Equipment of/ })).not.toBeInTheDocument()
  })
})

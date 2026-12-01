import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { vi } from 'vitest'
import type { CharacterSheetPanelDto } from '@artificer-toolkit/schema/api/characterSheetPanel'
import { renderWithAppProviders } from '#test/renderWithAppProviders'
import { CharacterSheetProficiencyPanels } from './CharacterSheetProficiencyPanels'

type ProficiencyPanel = Extract<CharacterSheetPanelDto, { kind: 'PROFICIENCIES' }>

const manualAdjustmentId = '00000000-0000-4000-8000-000000000321'

const panel: ProficiencyPanel = {
  kind: 'PROFICIENCIES',
  panelId: 'proficiencies',
  characterId: 'character-owned',
  target: { kind: 'PROFICIENCIES' },
  title: 'Proficiencies',
  state: 'DEFAULT',
  editable: true,
  allowedCommands: ['UPSERT_ADJUSTMENT', 'REMOVE_ADJUSTMENT'],
  proficiencies: [
    { kind: 'LANGUAGE', targetId: 'COMMON', label: 'Common', sourceLabel: 'Background: Sage' },
    { kind: 'WEAPON', targetId: 'SIMPLE', label: 'Simple Weapons', sourceLabel: 'Fighter' },
    { kind: 'ARMOR', targetId: 'LIGHT', label: 'Light Armor', sourceLabel: 'Fighter' },
    {
      kind: 'TOOL',
      targetId: 'THIEVES_TOOLS',
      label: "Thieves' Tools",
      sourceLabel: 'Manual',
      adjustmentId: manualAdjustmentId
    }
  ],
  additionOptions: [{ kind: 'LANGUAGE', targetId: 'ELVISH', label: 'Elvish' }]
}

function renderPanel(overrides: { canRemove?: boolean; canUpsert?: boolean } = {}) {
  const submitCommand = vi.fn().mockResolvedValue(true)
  const onRemoveAdjustment = vi.fn().mockResolvedValue(true)
  renderWithAppProviders(
    <CharacterSheetProficiencyPanels
      canRemove={overrides.canRemove ?? true}
      canUpsert={overrides.canUpsert ?? true}
      expectedVersion={4}
      panel={panel}
      pending={false}
      submitCommand={submitCommand}
      onRemoveAdjustment={onRemoveAdjustment}
    />
  )
  return { onRemoveAdjustment, submitCommand }
}

describe('Character Sheet Proficiencies panel', () => {
  it('groups entries under Armor, Weapons, Tools and Languages with plain sources', () => {
    renderPanel()

    expect(
      screen.getAllByRole('heading', { level: 3 }).map((heading) => heading.textContent)
    ).toEqual(['Armor', 'Weapons', 'Tools', 'Languages', 'Add proficiency'])
    const languages = screen.getByRole('heading', { name: 'Languages' }).closest('section')
    if (!languages) throw new Error('Expected the Languages group section.')
    expect(within(languages).getByText('Common')).toBeInTheDocument()
    expect(within(languages).getByText('Background: Sage')).toBeInTheDocument()
  })

  it('drops the count stat, training wording and raw kind codes', () => {
    renderPanel()

    expect(screen.queryByText(/training/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/LANGUAGE|WEAPON|ARMOR|TOOL/)).not.toBeInTheDocument()
  })

  it('removes a manual entry and keeps granted entries without a Remove control', async () => {
    const user = userEvent.setup()
    const { onRemoveAdjustment } = renderPanel()

    expect(screen.getAllByRole('button', { name: /^Remove / })).toHaveLength(1)
    await user.click(screen.getByRole('button', { name: "Remove Thieves' Tools" }))

    expect(onRemoveAdjustment).toHaveBeenCalledWith(manualAdjustmentId, 'PROFICIENCY')
  })

  it('adds a proficiency from the grouped options', async () => {
    const user = userEvent.setup()
    const { submitCommand } = renderPanel()

    await user.click(screen.getByPlaceholderText('Choose a proficiency'))
    await user.click(await screen.findByRole('option', { name: 'Elvish' }))

    expect(submitCommand).toHaveBeenCalledWith({
      type: 'UPSERT_SHEET_ADJUSTMENT',
      expectedVersion: 4,
      adjustment: {
        family: 'PROFICIENCY',
        proficiencyKind: 'LANGUAGE',
        targetId: 'ELVISH',
        field: 'ADDITION',
        value: true
      }
    })
  })
})

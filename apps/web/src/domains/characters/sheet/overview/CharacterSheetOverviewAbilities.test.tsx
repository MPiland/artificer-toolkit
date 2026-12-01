import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { vi } from 'vitest'
import { renderWithAppProviders } from '#test/renderWithAppProviders'
import { CharacterSheetRollContext } from '../dice/rollContext'
import { createSheet } from '../tests/sheetTestHarness'
import { CharacterSheetOverviewAbilities } from './CharacterSheetOverviewAbilities'

describe('Character Sheet ability strip', () => {
  it('shows and rolls the ability check modifier, not the pure ability modifier', async () => {
    const user = userEvent.setup()
    const executeRoll = vi.fn().mockResolvedValue(null)
    const [first, ...rest] = createSheet().overview.abilities
    if (!first) throw new Error('Expected the Sheet fixture to carry abilities.')
    // A check bonus (Jack of All Trades) lifts the check to +3 over the +2 modifier.
    const abilities = [{ ...first, modifier: 2, checkModifier: 3 }, ...rest]

    renderWithAppProviders(
      <CharacterSheetRollContext.Provider
        value={{ clearManualRoll: vi.fn(), executeRoll, hasManualRoll: false, pending: false }}
      >
        <CharacterSheetOverviewAbilities abilities={abilities} />
      </CharacterSheetRollContext.Provider>
    )

    const roll = screen.getByRole('button', { name: `Roll ${first.label} check: 1d20 + 3` })
    expect(within(roll).getByText('+3')).toBeInTheDocument()
    expect(screen.getByLabelText(`Score ${first.score}, modifier +3`)).toBeInTheDocument()

    await user.click(roll)
    expect(executeRoll).toHaveBeenCalledWith(
      expect.objectContaining({
        expression: '1d20 + 3',
        source: { kind: 'ABILITY_CHECK', label: `${first.label} check` }
      })
    )
  })

  describe('shared Sheet interaction pattern', () => {
    function renderStrip() {
      const executeRoll = vi.fn().mockResolvedValue(null)
      const openPanel = vi.fn()
      const [first] = createSheet().overview.abilities
      if (!first) throw new Error('Expected the Sheet fixture to carry abilities.')
      renderWithAppProviders(
        <CharacterSheetRollContext.Provider
          value={{ clearManualRoll: vi.fn(), executeRoll, hasManualRoll: false, pending: false }}
        >
          <CharacterSheetOverviewAbilities abilities={[first]} openPanel={openPanel} />
        </CharacterSheetRollContext.Provider>
      )
      return { executeRoll, first, openPanel }
    }

    it('opens the ability details from the card action', async () => {
      const user = userEvent.setup()
      const { executeRoll, first, openPanel } = renderStrip()

      await user.click(screen.getByRole('button', { name: `Inspect ${first.label} ability` }))

      expect(openPanel).toHaveBeenCalledWith({ kind: 'ABILITY', ability: first.ability })
      expect(executeRoll).not.toHaveBeenCalled()
    })

    it('rolls from the nested roll without opening the card', async () => {
      const user = userEvent.setup()
      const { executeRoll, first, openPanel } = renderStrip()

      await user.click(screen.getByRole('button', { name: /^Roll .* check/ }))

      expect(executeRoll).toHaveBeenCalledTimes(1)
      expect(openPanel).not.toHaveBeenCalled()
      expect(
        screen.getByRole('button', { name: `Inspect ${first.label} ability` })
      ).not.toContainElement(screen.getByRole('button', { name: /^Roll .* check/ }))
    })

    it('reaches the card action and the nested roll by keyboard, both labeled', async () => {
      const user = userEvent.setup()
      const { executeRoll, first, openPanel } = renderStrip()

      await user.tab()
      expect(screen.getByRole('button', { name: `Inspect ${first.label} ability` })).toHaveFocus()
      await user.keyboard('{Enter}')
      expect(openPanel).toHaveBeenCalledTimes(1)

      await user.tab()
      expect(screen.getByRole('button', { name: /^Roll .* check/ })).toHaveFocus()
      await user.keyboard('{Enter}')
      expect(executeRoll).toHaveBeenCalledTimes(1)
      expect(openPanel).toHaveBeenCalledTimes(1)
    })
  })
})

import { render, screen } from '@testing-library/react'
import { renderWithAppProviders } from '#test/renderWithAppProviders'
import { createSheet } from '../tests/sheetTestHarness'
import { CharacterSheetOverviewAbilities } from '../overview/CharacterSheetOverviewAbilities'
import { sheetSurface } from './sheetSurface.css'

describe('Sheet read-only text', () => {
  it('renders display values as plain, non-focusable text, not inputs', () => {
    const { overview } = createSheet()
    renderWithAppProviders(<CharacterSheetOverviewAbilities abilities={overview.abilities} />)

    const [ability] = overview.abilities
    if (!ability) throw new Error('Expected the Sheet fixture to carry abilities.')
    const values = screen.getByLabelText(new RegExp(`^Score ${ability.score},`))
    const score = screen.getAllByText(String(ability.score)).find((node) => values.contains(node))

    expect(score).toBeDefined()
    expect(score?.closest('input, textarea, select')).toBeNull()
    expect(score?.closest('[tabindex]')).toBeNull()
    expect(document.querySelectorAll('input[readonly], textarea[readonly]')).toHaveLength(0)
  })

  it('shows the arrow cursor on read-only text, which stays selectable', () => {
    render(<p className={sheetSurface}>Armor Class 16</p>)

    const text = screen.getByText('Armor Class 16')
    expect(getComputedStyle(text).cursor).toBe('default')
    expect(getComputedStyle(text).userSelect).not.toBe('none')
  })
})

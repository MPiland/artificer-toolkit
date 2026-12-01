import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { HITPOINT_CALCULATION_METHOD_CODE } from '@artificer-toolkit/shared/core'
import { renderWithAppProviders } from '#test/renderWithAppProviders'
import { CharacterHitpointProgression } from './CharacterHitpointProgression'
import { createHitpointProgressionFixture } from './hitpointProgression.fixtures'

const FIGHTER_2 = [{ classId: 'class-fighter', classLevel: 2 }]

function HitpointHarness({
  classes = FIGHTER_2,
  method,
  readOnly = false
}: {
  classes?: { classId: string; classLevel: number }[]
  method:
    | typeof HITPOINT_CALCULATION_METHOD_CODE.FIXED
    | typeof HITPOINT_CALCULATION_METHOD_CODE.MANUAL
  readOnly?: boolean
}) {
  const fixture = createHitpointProgressionFixture({ classes, method })
  const [rows, setRows] = useState(fixture.rows)
  return (
    <CharacterHitpointProgression {...fixture} readOnly={readOnly} rows={rows} onChange={setRows} />
  )
}

function levelRows() {
  return within(screen.getByRole('list', { name: 'Fighter levels' })).getAllByRole('listitem')
}

describe('CharacterHitpointProgression', () => {
  it('summarizes fixed hit points per level without interactive affordances', () => {
    renderWithAppProviders(<HitpointHarness method={HITPOINT_CALCULATION_METHOD_CODE.FIXED} />)

    expect(screen.getByText('Maximum HP')).toBeInTheDocument()
    expect(screen.getByTestId('hitpoint-maximum')).toHaveTextContent('18')
    const [first, second] = levelRows()
    expect(first).toHaveTextContent('Fighter 1')
    expect(first).toHaveTextContent('10 (d10 maximum)')
    expect(first).toHaveTextContent('+1 Constitution')
    expect(first).toHaveTextContent('11 HP')
    expect(second).toHaveTextContent('Fighter 2')
    expect(second).toHaveTextContent('6 (d10 average)')
    expect(second).toHaveTextContent('+1 Constitution')
    expect(second).toHaveTextContent('7 HP')
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
    expect(screen.queryByTestId('hitpoint-unrolled')).not.toBeInTheDocument()
  })

  it('offers a hit-die roll field for later manual levels and updates the gain', async () => {
    const user = userEvent.setup()
    renderWithAppProviders(<HitpointHarness method={HITPOINT_CALCULATION_METHOD_CODE.MANUAL} />)

    const [first, second] = levelRows()
    expect(within(first).queryByRole('textbox')).not.toBeInTheDocument()
    expect(first).toHaveTextContent('10 (d10 maximum)')
    expect(screen.getByTestId('hitpoint-unrolled')).toHaveTextContent('1 level not rolled')
    const roll = within(second).getByRole('textbox', { name: 'Fighter 2 d10 roll' })
    await user.type(roll, '8')

    expect(second).toHaveTextContent('+1 Constitution')
    expect(second).toHaveTextContent('9 HP')
    expect(screen.getByTestId('hitpoint-maximum')).toHaveTextContent('20')
    expect(screen.queryByTestId('hitpoint-unrolled')).not.toBeInTheDocument()
  })

  it('shows manual rolls as text when the Builder is read-only', () => {
    renderWithAppProviders(
      <HitpointHarness method={HITPOINT_CALCULATION_METHOD_CODE.MANUAL} readOnly />
    )

    const [, second] = levelRows()
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
    expect(second).toHaveTextContent('d10 not rolled')
  })

  it('names the character level beside each class level for a multiclass Character', () => {
    renderWithAppProviders(
      <HitpointHarness
        classes={[...FIGHTER_2, { classId: 'class-wizard', classLevel: 1 }]}
        method={HITPOINT_CALCULATION_METHOD_CODE.FIXED}
      />
    )

    const [wizardFirst] = within(screen.getByRole('list', { name: 'Wizard levels' })).getAllByRole(
      'listitem'
    )
    expect(wizardFirst).toHaveTextContent('Wizard 1')
    expect(wizardFirst).toHaveTextContent('Character level 3')
    expect(wizardFirst).toHaveTextContent('4 (d6 average)')
    expect(wizardFirst).toHaveTextContent('5 HP')
    expect(levelRows()[1]).toHaveTextContent('Character level 2')
    expect(screen.getByTestId('hitpoint-maximum')).toHaveTextContent('23')
  })
})

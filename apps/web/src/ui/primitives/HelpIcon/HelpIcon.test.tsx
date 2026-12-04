import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithAppProviders } from '#test/renderWithAppProviders'
import { HelpIcon } from './HelpIcon'

function renderHelp() {
  return renderWithAppProviders(
    <>
      <HelpIcon label='Session zero'>A talk before play about what the table wants.</HelpIcon>
      <button type='button'>elsewhere</button>
    </>
  )
}

const explanation = 'A talk before play about what the table wants.'

describe('HelpIcon', () => {
  it('is a labelled button that starts closed', () => {
    renderHelp()
    expect(screen.getByRole('button', { name: 'About Session zero' })).toHaveAttribute(
      'type',
      'button'
    )
    expect(screen.queryByText(explanation)).not.toBeInTheDocument()
  })

  it('opens when it receives keyboard focus and closes on Escape', async () => {
    const user = userEvent.setup()
    renderHelp()

    await user.tab()
    expect(await screen.findByText(explanation)).toBeVisible()

    await user.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByText(explanation)).not.toBeInTheDocument())
  })

  it('opens on click or tap, and a second click closes it', async () => {
    const user = userEvent.setup()
    renderHelp()
    const trigger = screen.getByRole('button', { name: 'About Session zero' })

    await user.click(trigger)
    expect(await screen.findByText(explanation)).toBeVisible()

    await user.click(trigger)
    await waitFor(() => expect(screen.queryByText(explanation)).not.toBeInTheDocument())
  })

  it('opens on mouse hover and closes when the pointer leaves', async () => {
    const user = userEvent.setup()
    renderHelp()

    await user.hover(screen.getByRole('button', { name: 'About Session zero' }))
    expect(await screen.findByText(explanation)).toBeVisible()

    await user.unhover(screen.getByRole('button', { name: 'About Session zero' }))
    await waitFor(() => expect(screen.queryByText(explanation)).not.toBeInTheDocument())
  })

  it('closes when the user clicks outside', async () => {
    const user = userEvent.setup()
    renderHelp()
    await user.click(screen.getByRole('button', { name: 'About Session zero' }))
    expect(await screen.findByText(explanation)).toBeVisible()

    await user.click(screen.getByRole('button', { name: 'elsewhere' }))
    await waitFor(() => expect(screen.queryByText(explanation)).not.toBeInTheDocument())
  })
})

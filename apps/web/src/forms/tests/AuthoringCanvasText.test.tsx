import { cleanup, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it } from 'vitest'
import { AuthoringCanvasText } from '#app/forms/canvas/AuthoringCanvasText'
import '#test/canvasMeasurements'
import { renderWithAppProviders } from '#test/renderWithAppProviders'

const text = 'Bludgeoning, Piercing, Slashing except Magical'

/** jsdom lays nothing out: the test says how wide the text is and how much of it fits. */
function fit(scrollWidth: number, clientWidth: number) {
  Object.defineProperties(HTMLElement.prototype, {
    scrollWidth: { configurable: true, get: () => scrollWidth },
    clientWidth: { configurable: true, get: () => clientWidth }
  })
}

/** How tall the text is, and how much of that shows, for text that runs over lines. */
function fitLines(scrollHeight: number, clientHeight: number) {
  Object.defineProperties(HTMLElement.prototype, {
    scrollHeight: { configurable: true, get: () => scrollHeight },
    clientHeight: { configurable: true, get: () => clientHeight }
  })
}

afterEach(() => {
  cleanup()
  fit(0, 0)
  fitLines(0, 0)
})

describe('one line of text on the canvas', () => {
  it('that fits takes no keyboard stop and shows nothing more', async () => {
    fit(100, 100)
    const user = userEvent.setup()
    renderWithAppProviders(<AuthoringCanvasText text={text} />)
    await Promise.resolve()

    await user.tab()
    expect(screen.getByText(text)).not.toHaveFocus()
    await user.hover(screen.getByText(text))
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()
  })

  it('that is cut shows whole on hover and on its own keyboard focus', async () => {
    fit(300, 100)
    const user = userEvent.setup()
    renderWithAppProviders(<AuthoringCanvasText text={text} />)

    await user.hover(await screen.findByText(text))
    expect(await screen.findByRole('tooltip')).toHaveTextContent(text)
    await user.unhover(screen.getByText(text, { ignore: '[role="tooltip"]' }))

    await user.tab()
    expect(screen.getByText(text, { ignore: '[role="tooltip"]' })).toHaveFocus()
    expect(await screen.findByRole('tooltip')).toHaveTextContent(text)
  })

  it('that runs over its lines, as a title of two lines can, shows whole the same way', async () => {
    fit(100, 100)
    fitLines(66, 44)
    const user = userEvent.setup()
    renderWithAppProviders(<AuthoringCanvasText text={text} />)

    await user.hover(await screen.findByText(text))
    expect(await screen.findByRole('tooltip')).toHaveTextContent(text)
    await user.unhover(screen.getByText(text, { ignore: '[role="tooltip"]' }))
    await user.tab()
    expect(screen.getByText(text, { ignore: '[role="tooltip"]' })).toHaveFocus()
  })

  it('that is cut inside a button shows whole when the button takes keyboard focus', async () => {
    fit(300, 100)
    const user = userEvent.setup()
    renderWithAppProviders(
      <button type='button'>
        <AuthoringCanvasText text={text} />
      </button>
    )
    await screen.findByText(text)

    await user.tab()
    expect(screen.getByRole('button')).toHaveFocus()
    expect(await screen.findByRole('tooltip')).toHaveTextContent(text)
    // The text is no stop of its own inside a button.
    await user.tab()
    expect(screen.getByText(text, { ignore: '[role="tooltip"]' })).not.toHaveFocus()
  })
})

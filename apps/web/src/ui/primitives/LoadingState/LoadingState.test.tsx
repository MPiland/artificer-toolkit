import { screen } from '@testing-library/react'
import { renderWithAppProviders } from '#test/renderWithAppProviders'
import { LoadingState } from './LoadingState'

describe('LoadingState', () => {
  it('announces a centered indicator through a labelled status region', async () => {
    renderWithAppProviders(<LoadingState label='Loading notes' />)

    const status = await screen.findByRole('status', { name: 'Loading notes' })
    expect(status.className).toMatch(/loadingIndicator/)
    expect(status.querySelector('.mantine-Loader-root')).not.toBeNull()
  })

  it('shows a slim centered indicator under a list that loads more', async () => {
    renderWithAppProviders(<LoadingState label='Loading more notes' variant='footer' />)

    const status = await screen.findByRole('status', { name: 'Loading more notes' })
    expect(status.className).toMatch(/loadingFooter/)
  })

  it('keeps skeleton rows static when the user prefers reduced motion', async () => {
    const original = window.matchMedia
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      writable: true,
      value: (query: string) => ({
        matches: query.includes('prefers-reduced-motion'),
        media: query,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
        addListener: () => undefined,
        removeListener: () => undefined
      })
    })
    try {
      renderWithAppProviders(<LoadingState label='Loading notes' variant='rows' />)

      const status = await screen.findByRole('status', { name: 'Loading notes' })
      const rows = status.querySelectorAll('.mantine-Skeleton-root')
      expect(rows.length).toBeGreaterThan(0)
      rows.forEach((row) => expect(row).not.toHaveAttribute('data-animate'))
    } finally {
      Object.defineProperty(window, 'matchMedia', {
        configurable: true,
        writable: true,
        value: original
      })
    }
  })

  it('previews list content as skeleton rows inside the labelled status region', async () => {
    renderWithAppProviders(<LoadingState label='Loading listings' variant='rows' />)

    const status = await screen.findByRole('status', { name: 'Loading listings' })
    expect(status.className).toMatch(/loadingRows/)
    expect(status.querySelectorAll('.mantine-Skeleton-root').length).toBeGreaterThan(1)
  })
})

import { screen } from '@testing-library/react'
import { ConvexReactClient } from 'convex/react'
import { renderWithAppProviders } from '#test/renderWithAppProviders'
import { createSheet } from '../tests/sheetTestHarness'
import { CharacterSheetFeaturePanel } from './CharacterSheetFeaturePanel'

describe('Character Sheet feature panel', () => {
  it('shows a centered labelled loading state while the tab slice is pending', async () => {
    const convexClient = new ConvexReactClient('https://sheet-test.convex.cloud')
    vi.spyOn(convexClient, 'query').mockReturnValue(new Promise(() => undefined))
    vi.spyOn(convexClient, 'watchQuery').mockReturnValue({
      localQueryResult: () => undefined,
      journal: () => undefined,
      onUpdate: () => () => undefined
    })

    renderWithAppProviders(
      <CharacterSheetFeaturePanel
        meta={createSheet().meta}
        pending={false}
        submitCommand={vi.fn()}
        tab='features'
      />,
      { convexClient }
    )

    const status = await screen.findByRole('status', { name: 'Loading character collection' })
    expect(status.className).toMatch(/loadingIndicator/)
  })
})

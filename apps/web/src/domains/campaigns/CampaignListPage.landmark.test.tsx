import { screen } from '@testing-library/react'
import { getFunctionName } from 'convex/server'
import { describe, expect, it, vi } from 'vitest'
import { Shell } from '#app/shell'
import { renderWithAppProviders } from '#test/renderWithAppProviders'
import { createTabletopCampaign } from './vtt/CampaignTabletop.stories.fixtures'
import { CampaignListPage } from './CampaignListPage'

vi.mock('#app/data/campaigns/queries', () => ({
  useGetCampaignList: () => ({ data: [createTabletopCampaign('OWNER')], isLoading: false })
}))

vi.mock('./components/CampaignCopy', () => ({ CampaignCopy: () => null }))

vi.mock('#app/data/media', () => ({ useMediaImage: () => ({ data: null }) }))

/** The shell's notification queries are out of scope here; they only need a stable key. */
vi.mock('@convex-dev/react-query', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@convex-dev/react-query')>()),
  convexQuery: (reference: Parameters<typeof getFunctionName>[0], args: object) => ({
    queryKey: [getFunctionName(reference), args],
    queryFn: () => null
  })
}))

describe('Campaign list landmarks', () => {
  it('leaves the app shell as the only main landmark (CAMPAIGN-5)', () => {
    renderWithAppProviders(
      <Shell currentPath='/campaigns' isAuthenticated navigation={[]}>
        <CampaignListPage />
      </Shell>
    )
    expect(screen.getAllByRole('main')).toHaveLength(1)
    expect(screen.getByTestId('app-shell-main')).toContainElement(
      screen.getByRole('heading', { name: 'Campaigns', level: 1 })
    )
  })
})

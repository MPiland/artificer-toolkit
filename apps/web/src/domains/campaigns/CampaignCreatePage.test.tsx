import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ConvexError } from 'convex/values'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderWithAppProviders } from '#test/renderWithAppProviders'
import { buildCampaignRouteParams } from '#app/routing/authoredRouteParams'
import { CampaignCreatePage } from './CampaignCreatePage'

const mocks = vi.hoisted(() => ({ create: vi.fn(), navigate: vi.fn() }))

vi.mock('@tanstack/react-router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@tanstack/react-router')>()),
  useNavigate: () => mocks.navigate
}))
vi.mock('convex/react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('convex/react')>()),
  useMutation: () => mocks.create
}))
vi.mock('#app/data/systems/useSystemList', () => ({
  useSystemList: () => ({
    data: [
      {
        id: 'system',
        label: 'Test System',
        rulesCatalogues: [{ id: 'catalogue', label: 'Test Catalogue', description: null }]
      }
    ],
    isPending: false,
    isError: false
  })
}))

const created = {
  id: '11111111-1111-4111-8111-111111111111',
  publicId: 'abc123',
  name: 'Second table'
}

async function fillRequiredFields(user: ReturnType<typeof userEvent.setup>) {
  await user.type(await screen.findByRole('textbox', { name: /Campaign name/ }), 'Second table')
  await user.click(screen.getByRole('combobox', { name: /Game System/ }))
  await user.click(await screen.findByRole('option', { name: 'Test System' }))
  await user.click(screen.getByRole('combobox', { name: /Primary Rules Catalogue/ }))
  await user.click(await screen.findByRole('option', { name: 'Test Catalogue' }))
}

describe('CampaignCreatePage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.create.mockResolvedValue(created)
  })

  it('defaults to Private and opens the new Campaign', async () => {
    const user = userEvent.setup()
    renderWithAppProviders(<CampaignCreatePage />)
    expect(screen.getByRole('radio', { name: /Private/ })).toBeChecked()
    await fillRequiredFields(user)
    await user.click(screen.getByRole('button', { name: 'Create Campaign' }))
    await waitFor(() =>
      expect(mocks.navigate).toHaveBeenCalledWith({
        to: '/campaigns/$campaignPublicId/$campaignSlug',
        params: buildCampaignRouteParams(created.publicId, created.name)
      })
    )
  })

  it('creates a Public Campaign and continues to its Social Hub listing form', async () => {
    const user = userEvent.setup()
    renderWithAppProviders(<CampaignCreatePage />)
    await user.click(screen.getByRole('radio', { name: /Public/ }))
    await fillRequiredFields(user)
    await user.click(screen.getByRole('button', { name: 'Create and set up listing' }))
    await waitFor(() =>
      expect(mocks.navigate).toHaveBeenCalledWith({
        to: '/social/hosting/new',
        search: { campaignId: created.id, audience: 'PUBLIC' }
      })
    )
    expect(mocks.create).toHaveBeenCalledOnce()
    expect(mocks.create.mock.calls[0]?.[0]).not.toHaveProperty('visibility')
  })

  it('shows why the server refused the Campaign when Convex redacts the error message', async () => {
    const message = 'Your plan allows 1 active hosted Campaign. Archive or delete one to make room.'
    const refusal = new ConvexError({ code: 'DOMAIN_REJECTED', reason: 'LIMIT_REACHED', message })
    refusal.message = '[CONVEX M(campaigns/create:create)] Server Error Called by client'
    mocks.create.mockRejectedValue(refusal)
    const user = userEvent.setup()
    renderWithAppProviders(<CampaignCreatePage />)

    await user.type(await screen.findByRole('textbox', { name: /Campaign name/ }), 'Second table')
    await user.click(screen.getByRole('combobox', { name: /Game System/ }))
    await user.click(await screen.findByRole('option', { name: 'Test System' }))
    await user.click(screen.getByRole('combobox', { name: /Primary Rules Catalogue/ }))
    await user.click(await screen.findByRole('option', { name: 'Test Catalogue' }))
    await user.click(screen.getByRole('button', { name: 'Create Campaign' }))

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent(message)
    expect(alert).not.toHaveTextContent('Server Error')
  })
})

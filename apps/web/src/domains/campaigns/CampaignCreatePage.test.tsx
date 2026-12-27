import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ConvexError } from 'convex/values'
import { describe, expect, it, vi } from 'vitest'
import { renderWithAppProviders } from '#test/renderWithAppProviders'
import { CampaignCreatePage } from './CampaignCreatePage'

const mocks = vi.hoisted(() => ({ create: vi.fn() }))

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

describe('CampaignCreatePage', () => {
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

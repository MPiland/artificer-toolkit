import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { renderWithAppProviders } from '#test/renderWithAppProviders'
import {
  createEmptySocialListingDraft,
  type SocialListingDraft
} from '#domains/social/socialFormModel'
import { tableSafetyPracticeOptions } from '../../tableSafetyPractices'
import { SocialListingExpectationsSection } from '#domains/social/components/listing-editor/SocialListingExpectationsSection'
import { TableSafetyPracticeBadge } from './TableSafetyPractice'

function ExpectationsHarness() {
  const [draft, setDraft] = useState<SocialListingDraft>(createEmptySocialListingDraft)
  return <SocialListingExpectationsSection draft={draft} setDraft={setDraft} />
}

describe('table safety practice explanations', () => {
  it('gives every option a one-sentence explanation', () => {
    for (const option of tableSafetyPracticeOptions) {
      expect(option.description).toMatch(/^[A-Z].*\.$/)
      expect(option.description.match(/\. /g) ?? []).toHaveLength(0)
    }
  })

  it.each(tableSafetyPracticeOptions.map((option) => [option.label, option] as const))(
    'shows the %s explanation in the listing form when its help icon is tapped',
    async (_label, option) => {
      const user = userEvent.setup()
      renderWithAppProviders(<ExpectationsHarness />)
      expect(screen.queryByText(option.description)).not.toBeInTheDocument()

      await user.click(screen.getByRole('button', { name: `About ${option.label}` }))

      expect(await screen.findByText(option.description)).toBeVisible()
    }
  )

  it('does not toggle the checkbox when its help icon is tapped', async () => {
    const user = userEvent.setup()
    renderWithAppProviders(<ExpectationsHarness />)
    const sessionZero = tableSafetyPracticeOptions[0]
    const checkbox = screen.getByRole('checkbox', { name: sessionZero.label })
    expect(checkbox).toBeChecked()

    await user.click(screen.getByRole('button', { name: `About ${sessionZero.label}` }))

    expect(await screen.findByText(sessionZero.description)).toBeVisible()
    expect(checkbox).toBeChecked()
  })

  it('shows the explanation next to each practice players see on a listing', async () => {
    const user = userEvent.setup()
    const option = tableSafetyPracticeOptions.find((candidate) => candidate.value === 'X_CARD')!
    renderWithAppProviders(<TableSafetyPracticeBadge option={option} />)

    await user.click(screen.getByRole('button', { name: `About ${option.label}` }))

    expect(screen.getByText(option.label)).toBeVisible()
    expect(await screen.findByText(option.description)).toBeVisible()
  })
})

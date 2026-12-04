import { screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  socialEligibilityDtoSchema,
  type SocialEligibilityDto
} from '@artificer-toolkit/schema/api/socialHub'
import { renderWithAppProviders } from '#test/renderWithAppProviders'
import { SocialEligibility } from './SocialEligibility'

type EligibilityFixture = {
  data: SocialEligibilityDto | undefined
  isPending: boolean
  isError: boolean
}

const eligibility = (
  overrides: Pick<SocialEligibilityDto, 'status' | 'eligible'>
): SocialEligibilityDto =>
  socialEligibilityDtoSchema.parse({
    profilePublicId: overrides.status ? '22222222-2222-4222-8222-222222222222' : null,
    adultAttestedAt: null,
    contentPreference: 'STANDARD',
    ...overrides
  })

const mocks = vi.hoisted(() => ({
  eligibility: { data: undefined, isPending: true, isError: false } as EligibilityFixture,
  query: vi.fn()
}))

vi.mock('@convex-dev/react-query', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@convex-dev/react-query')>()),
  convexQuery: (...args: unknown[]) => {
    mocks.query(...args)
    return { queryKey: ['social-eligibility'] }
  }
}))
vi.mock('@tanstack/react-query', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@tanstack/react-query')>()),
  useQuery: () => mocks.eligibility
}))
vi.mock('@tanstack/react-router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@tanstack/react-router')>()),
  Outlet: () => <div>Social outlet</div>
}))

describe('SocialEligibility', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.eligibility = {
      data: eligibility({ status: 'ACTIVE', eligible: true }),
      isPending: false,
      isError: false
    }
  })

  it('renders the outlet for an active eligible profile', () => {
    renderWithAppProviders(<SocialEligibility />)
    expect(screen.getByText('Social outlet')).toBeVisible()
  })

  it.each([
    ['suspended', eligibility({ status: 'SUSPENDED', eligible: false })],
    // Accounts get their profile at creation; a missing one waits for the backfill.
    ['missing', eligibility({ status: null, eligible: false })]
  ])('keeps a %s profile out of the Social Hub', (_label, data) => {
    mocks.eligibility = { data, isPending: false, isError: false }
    renderWithAppProviders(<SocialEligibility />)
    expect(screen.getByText('Social Hub unavailable')).toBeVisible()
    expect(screen.queryByText('Social outlet')).not.toBeInTheDocument()
  })

  it('keeps query failures unavailable', () => {
    mocks.eligibility = { data: undefined, isPending: false, isError: true }
    renderWithAppProviders(<SocialEligibility />)
    expect(
      screen.getByText('Social Hub is unavailable. Reload the page to try again.')
    ).toBeVisible()
  })
})

import { MantineProvider } from '@mantine/core'
import { fireEvent, render, screen, within } from '@testing-library/react'
import type { ReactElement } from 'react'
import { afterEach, beforeEach, vi } from 'vitest'
import { resolver, theme } from '#css/theme'
import { MarketingHeader } from './components'
import { getMarketingNavigation } from './data/marketingContent'
import {
  landingFeatures,
  landingFinal,
  landingHero,
  landingPhone,
  landingTagline
} from './data/marketingLandingContent'
import { MarketingLandingPage } from './pages'

function renderMarketing(ui: ReactElement) {
  return render(
    <MantineProvider theme={theme} cssVariablesResolver={resolver} defaultColorScheme='dark'>
      {ui}
    </MantineProvider>
  )
}

describe('MarketingLandingPage', () => {
  // The platform: jsdom has no scroll observer or motion preference, so the page's reveals get
  // inert stand-ins and render in their resting state.
  beforeEach(() => {
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        observe = vi.fn()
        unobserve = vi.fn()
        disconnect = vi.fn()
      }
    )
    vi.stubGlobal(
      'matchMedia',
      vi.fn().mockReturnValue({
        matches: false,
        media: '(prefers-reduced-motion: reduce)',
        onchange: null,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        addListener: vi.fn(),
        removeListener: vi.fn(),
        dispatchEvent: vi.fn()
      })
    )
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('offers one primary action above the fold and every section in order', () => {
    renderMarketing(<MarketingLandingPage publicSignUpEnabled />)

    expect(
      screen.getByRole('heading', { level: 1, name: landingHero.titleLines.join(' ') })
    ).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Skip to content' })).toHaveAttribute(
      'href',
      '#main-content'
    )
    // The hero, the feature grid and the final section carry the one primary action; the header adds none.
    expect(screen.getAllByRole('link', { name: landingHero.primaryCta })).toHaveLength(3)
    expect(screen.queryByRole('link', { name: 'Create free account' })).not.toBeInTheDocument()
    // The hero and the final section each carry the line under their button.
    expect(screen.getAllByText('Join for free with no payment information required.')).toHaveLength(
      2
    )
    expect(landingHero.riskReversal).toBe(landingFinal.riskReversal)
    expect(screen.queryByText(/browse open tables/i)).not.toBeInTheDocument()

    const headings = screen
      .getAllByRole('heading', { level: 2 })
      .map((heading) => heading.textContent)
    expect(headings).toEqual([
      landingPhone.title,
      'Everything in one kit',
      ...landingFeatures.map((feature) => feature.heading),
      landingFinal.title
    ])

    expect(landingFeatures).toHaveLength(6)
    for (const feature of landingFeatures) {
      expect(screen.getByRole('heading', { level: 3, name: feature.title })).toBeInTheDocument()
      expect(screen.getByText(feature.blurb)).toBeInTheDocument()
      expect(screen.getByText(feature.body)).toBeInTheDocument()
    }
    expect(screen.getByText(landingPhone.copy)).toBeInTheDocument()
    expect(
      screen.queryByText(/SRD|testimonial|import|D&D Beyond|Foundry|Roll20/i)
    ).not.toBeInTheDocument()
  })

  it('shows each capture with alt text and loads only the hero eagerly', () => {
    renderMarketing(<MarketingLandingPage publicSignUpEnabled />)

    const captures = [...screen.getByRole('main').querySelectorAll('img')]
    const expectedCount =
      1 + 2 + landingFeatures.reduce((sum, feature) => sum + ('phone' in feature ? 2 : 1), 0)

    expect(captures).toHaveLength(expectedCount)
    expect(captures[0]).toHaveAttribute('src', landingHero.image.src)
    expect(captures[0]).toHaveAttribute('loading', 'eager')
    for (const image of captures.slice(1)) expect(image).toHaveAttribute('loading', 'lazy')
    for (const image of captures) expect(image.getAttribute('alt')).toMatch(/\S/)
  })

  it('splits the tagline into words that the reveal can activate one at a time', () => {
    renderMarketing(<MarketingLandingPage publicSignUpEnabled />)

    for (const word of new Set(landingTagline.split(' '))) {
      expect(screen.getAllByText(word, { exact: true }).length).toBeGreaterThan(0)
    }
  })

  it('renders mobile guest header actions without client state', () => {
    renderMarketing(<MarketingHeader publicSignUpEnabled />)

    const signInLinks = screen.getAllByRole('link', { name: 'Sign in' })

    expect(screen.queryByText('Menu')).not.toBeInTheDocument()
    expect(signInLinks).toHaveLength(2)
    expect(signInLinks[1]).toHaveAttribute('href', '/sign-in')
    expect(screen.getByRole('button', { name: 'Switch to light mode' })).toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: 'Create free account' })).toHaveLength(1)
  })

  it('removes public registration calls to action when sign-up is disabled', () => {
    const { container } = renderMarketing(<MarketingLandingPage />)

    expect(container.querySelectorAll('a[href="/sign-up"]')).toHaveLength(0)
    expect(screen.queryByText(landingHero.riskReversal)).not.toBeInTheDocument()
    expect(screen.queryByText(landingFinal.title)).not.toBeInTheDocument()
    expect(
      screen.getByRole('heading', { level: 2, name: landingFinal.signInTitle })
    ).toBeInTheDocument()
    // The header holds two (navigation and phone); the hero, the final section and the footer add one each.
    expect(screen.getAllByRole('link', { name: 'Sign in' })).toHaveLength(5)
    expect(
      within(screen.getByTestId('marketing-footer')).getByRole('link', { name: 'Sign in' })
    ).toHaveAttribute('href', '/sign-in')
    expect(getMarketingNavigation().map((item) => item.href)).toEqual(['#features', '/sign-in'])
  })

  it('smoothly scrolls the features anchor with header offset', () => {
    const replaceState = vi.spyOn(window.history, 'replaceState')

    renderMarketing(<MarketingLandingPage publicSignUpEnabled />)

    const rect = (top: number) => ({
      x: 0,
      y: 0,
      top,
      right: 0,
      bottom: 0,
      left: 0,
      width: 0,
      height: 0,
      toJSON: () => ({})
    })
    const marketingPage = screen.getByTestId('marketing-page')
    const scrollTo = vi.fn()
    marketingPage.scrollTop = 120
    marketingPage.scrollTo = scrollTo
    marketingPage.getBoundingClientRect = vi.fn(() => rect(0))

    Object.defineProperty(screen.getByTestId('marketing-header'), 'offsetHeight', {
      configurable: true,
      value: 72
    })

    const target = document.querySelector<HTMLElement>('[data-marketing-scroll-target="features"]')
    expect(target).not.toBeNull()
    expect(document.getElementById('features')).toBe(target)
    target!.getBoundingClientRect = vi.fn(() => rect(960))

    fireEvent.click(screen.getAllByRole('link', { name: 'Features' })[0])

    expect(replaceState).toHaveBeenCalledWith(null, '', '#features')
    expect(scrollTo).toHaveBeenCalledWith({ top: 992, behavior: 'smooth' })
  })
})

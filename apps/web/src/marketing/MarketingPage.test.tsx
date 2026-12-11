import { MantineProvider } from '@mantine/core'
import { fireEvent, screen } from '@testing-library/react'
import { render } from '@testing-library/react'
import type { ReactElement } from 'react'
import { afterEach, beforeEach, vi } from 'vitest'
import { resolver, theme } from '#css/theme'
import { MarketingHeader } from './components'
import {
  getMarketingNavigation,
  isMarketingSectionEnabled,
  marketingAudiences,
  marketingBand,
  marketingClosingTitle,
  marketingHeroVariants,
  marketingPillars,
  marketingThread
} from './data/marketingContent'
import { MarketingLandingPage, MarketingPage } from './pages'
import {
  landingBenefits,
  landingFaq,
  landingHero,
  landingPhone,
  landingSteps,
  landingTagline
} from './data/marketingLandingContent'

function renderMarketing(ui: ReactElement) {
  return render(
    <MantineProvider theme={theme} cssVariablesResolver={resolver} defaultColorScheme='dark'>
      {ui}
    </MantineProvider>
  )
}

describe('MarketingPage', () => {
  it('renders marketing sections with public navigation', () => {
    renderMarketing(<MarketingPage publicSignUpEnabled />)

    expect(screen.getByTestId('marketing-page')).toBeInTheDocument()
    expect(
      screen.getByRole('heading', { level: 1, name: marketingHeroVariants.homebrew.title })
    ).toBeInTheDocument()
    expect(screen.getByText(marketingBand)).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: marketingClosingTitle })).toBeInTheDocument()
    if (isMarketingSectionEnabled('#pricing')) {
      expect(screen.getByRole('heading', { name: /Start free/ })).toBeInTheDocument()
      expect(screen.getByRole('link', { name: 'View pricing' })).toBeInTheDocument()
    } else {
      expect(screen.queryByRole('heading', { name: /Start free/ })).not.toBeInTheDocument()
      expect(screen.queryByRole('link', { name: 'View pricing' })).not.toBeInTheDocument()
    }
    expect(screen.getAllByRole('link', { name: 'Sign in' })[0]).toHaveAttribute('href', '/sign-in')
  })

  it('shows each product area with its real capture', () => {
    renderMarketing(<MarketingPage publicSignUpEnabled />)

    for (const pillar of marketingPillars) {
      expect(screen.getByRole('heading', { level: 2, name: pillar.title })).toBeInTheDocument()
      expect(screen.getByText(pillar.copy)).toBeInTheDocument()
    }
    expect(screen.getByRole('heading', { name: marketingThread.title })).toBeInTheDocument()
    for (const step of marketingThread.steps) {
      expect(screen.getByText(step)).toBeInTheDocument()
    }
    for (const audience of marketingAudiences) {
      expect(screen.getByText(audience.title)).toBeInTheDocument()
      expect(screen.getByText(audience.copy)).toBeInTheDocument()
    }

    const captures = [...screen.getByRole('main').querySelectorAll('img')]
    expect(captures.map((image) => image.getAttribute('src'))).toEqual([
      marketingHeroVariants.homebrew.image.src,
      ...marketingPillars.map(({ image }) => image.src)
    ])
    expect(captures[0]).toHaveAttribute('loading', 'eager')
    for (const image of captures.slice(1)) expect(image).toHaveAttribute('loading', 'lazy')
    for (const image of captures) expect(image.getAttribute('alt')).toMatch(/\S/)
  })

  it('renders the alternate hero with its own heading and capture', () => {
    renderMarketing(<MarketingPage publicSignUpEnabled heroVariant='spells' />)

    expect(
      screen.getByRole('heading', { level: 1, name: marketingHeroVariants.spells.title })
    ).toBeInTheDocument()
    expect(screen.getByText(marketingHeroVariants.spells.copy)).toBeInTheDocument()
    expect(screen.getAllByRole('img')[0]).toHaveAttribute(
      'src',
      marketingHeroVariants.spells.image.src
    )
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
    const { container } = renderMarketing(<MarketingPage />)

    expect(container.querySelectorAll('a[href="/sign-up"]')).toHaveLength(0)
    expect(screen.getAllByRole('link', { name: 'Sign in' })).not.toHaveLength(0)
    expect(getMarketingNavigation(false).some((item) => item.href === '#pricing')).toBe(false)
  })

  it('smoothly scrolls enabled in-page marketing anchors with header offset', () => {
    const replaceState = vi.spyOn(window.history, 'replaceState')
    const matchMedia = vi.fn().mockReturnValue({
      matches: false,
      media: '(prefers-reduced-motion: reduce)',
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn()
    })

    vi.stubGlobal('matchMedia', matchMedia)

    renderMarketing(<MarketingPage publicSignUpEnabled />)

    const marketingPage = screen.getByTestId('marketing-page')
    const scrollTo = vi.fn()
    marketingPage.scrollTop = 120
    marketingPage.scrollTo = scrollTo
    marketingPage.getBoundingClientRect = vi.fn(() => ({
      x: 0,
      y: 0,
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
      width: 0,
      height: 0,
      toJSON: () => ({})
    }))

    const header = screen.getByTestId('marketing-header')
    Object.defineProperty(header, 'offsetHeight', {
      configurable: true,
      value: 72
    })

    const targetHash = isMarketingSectionEnabled('#pricing') ? '#pricing' : '#features'
    const targetLabel = targetHash === '#pricing' ? 'View pricing' : 'Features'
    const targetId = targetHash.slice(1)
    const targetSection = document.getElementById(targetId)
    const targetScrollTarget = document.querySelector<HTMLElement>(
      `[data-marketing-scroll-target="${targetId}"]`
    )

    expect(targetSection).not.toBeNull()
    expect(targetScrollTarget).not.toBeNull()

    targetScrollTarget!.getBoundingClientRect = vi.fn(() => ({
      x: 0,
      y: 0,
      top: 960,
      right: 0,
      bottom: 0,
      left: 0,
      width: 0,
      height: 0,
      toJSON: () => ({})
    }))

    fireEvent.click(screen.getAllByRole('link', { name: targetLabel })[0])

    expect(replaceState).toHaveBeenCalledWith(null, '', targetHash)
    expect(scrollTo).toHaveBeenCalledWith({
      top: 992,
      behavior: 'smooth'
    })
  })
})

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
      vi
        .fn()
        .mockReturnValue({
          matches: false,
          addEventListener: vi.fn(),
          removeEventListener: vi.fn()
        })
    )
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('offers one primary action above the fold and every section in order', () => {
    renderMarketing(<MarketingLandingPage publicSignUpEnabled />)

    expect(
      screen.getByRole('heading', { level: 1, name: landingHero.titleLines.join(' ') })
    ).toBeInTheDocument()
    expect(screen.getAllByText(landingHero.riskReversal)).toHaveLength(2)
    expect(landingHero.titleLines.join(' ')).toBe(marketingHeroVariants.homebrew.title)
    expect(screen.getByRole('link', { name: 'Skip to content' })).toHaveAttribute(
      'href',
      '#main-content'
    )
    // The hero and the final call to action carry the one primary action; the header adds none.
    expect(screen.getAllByRole('link', { name: landingHero.primaryCta })).toHaveLength(2)
    expect(screen.queryByRole('link', { name: 'Create free account' })).not.toBeInTheDocument()

    for (const step of landingSteps) {
      expect(screen.getByRole('heading', { level: 3, name: step.title })).toBeInTheDocument()
    }
    for (const benefit of landingBenefits) {
      expect(screen.getByText(benefit.lead)).toBeInTheDocument()
      expect(screen.getByText(benefit.detail)).toBeInTheDocument()
    }
    expect(screen.getByRole('heading', { name: landingPhone.title })).toBeInTheDocument()
    expect(
      screen.queryByText(/SRD|testimonial|import|D&D Beyond|Foundry|Roll20/i)
    ).not.toBeInTheDocument()
    expect(landingFaq.map((item) => item.question)).toEqual([
      'Is it free?',
      'Can I use it on my phone?'
    ])
    for (const item of landingFaq) {
      expect(screen.getByText(item.question)).toBeInTheDocument()
    }
    expect(screen.getByRole('main').querySelectorAll('img')).toHaveLength(
      1 + landingPhone.images.length
    )
  })

  it('splits the tagline into words that the reveal can activate one at a time', () => {
    renderMarketing(<MarketingLandingPage publicSignUpEnabled />)

    const words = landingTagline.split(' ')
    for (const word of new Set(words)) {
      expect(screen.getAllByText(word, { exact: true }).length).toBeGreaterThan(0)
    }
  })
})

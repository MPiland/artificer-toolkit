import { marketingShowcases } from '../data/marketingContent'
import {
  ctaRow,
  heroContent,
  heroCopy,
  heroFrame,
  heroSection,
  heroTitle,
  primaryLink,
  secondaryLink
} from '../marketing.css'
import { MarketingHashLink, MarketingRouteLink } from './MarketingLinks'
import { ProductImage } from './ProductImage'

interface MarketingHeroProps {
  publicSignUpEnabled?: boolean
  showPricingLink?: boolean
}

export function MarketingHero({
  publicSignUpEnabled = false,
  showPricingLink = true
}: MarketingHeroProps) {
  return (
    <section className={heroSection} aria-labelledby='marketing-hero-title'>
      <div className={heroContent}>
        <h1 id='marketing-hero-title' className={heroTitle}>
          Build the character. Run the table.
        </h1>
        <p className={heroCopy}>
          Artificer Toolkit is where you build characters, write homebrew and prepare Encounters.
          What you make is what you play with, with nothing to copy between tools.
        </p>
        <div className={ctaRow}>
          {publicSignUpEnabled ? (
            <MarketingRouteLink className={primaryLink} to='/sign-up'>
              Create free account
            </MarketingRouteLink>
          ) : null}
          {showPricingLink ? (
            <MarketingHashLink className={secondaryLink} href='#pricing'>
              View pricing
            </MarketingHashLink>
          ) : null}
        </div>
      </div>
      <ProductImage className={heroFrame} image={marketingShowcases[0].image} priority />
    </section>
  )
}

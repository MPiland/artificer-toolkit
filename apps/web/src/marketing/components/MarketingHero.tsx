import clsx from 'clsx'
import { marketingHeroVariants, type MarketingHeroVariant } from '../data/marketingContent'
import {
  ctaRow,
  heroContent,
  heroCopy,
  heroFrame,
  heroSection,
  heroTitle,
  heroTitleLong,
  primaryLink,
  secondaryLink
} from '../marketing.css'
import { MarketingHashLink, MarketingRouteLink } from './MarketingLinks'
import { ProductImage } from './ProductImage'

interface MarketingHeroProps {
  publicSignUpEnabled?: boolean
  showPricingLink?: boolean
  variant?: MarketingHeroVariant
}

export function MarketingHero({
  publicSignUpEnabled = false,
  showPricingLink = false,
  variant = 'homebrew'
}: MarketingHeroProps) {
  const hero = marketingHeroVariants[variant]
  return (
    <section className={heroSection} aria-labelledby='marketing-hero-title'>
      <div className={heroContent}>
        <h1
          id='marketing-hero-title'
          className={clsx(heroTitle, variant === 'spells' && heroTitleLong)}
        >
          {hero.title}
        </h1>
        <p className={heroCopy}>{hero.copy}</p>
        <div className={ctaRow}>
          {publicSignUpEnabled ? (
            <MarketingRouteLink className={primaryLink} to='/sign-up'>
              Start building free
            </MarketingRouteLink>
          ) : null}
          <MarketingHashLink className={secondaryLink} href='#find'>
            Browse open tables
          </MarketingHashLink>
          {showPricingLink ? (
            <MarketingHashLink className={secondaryLink} href='#pricing'>
              View pricing
            </MarketingHashLink>
          ) : null}
        </div>
      </div>
      <ProductImage className={heroFrame} image={hero.image} priority />
    </section>
  )
}

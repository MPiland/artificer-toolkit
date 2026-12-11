import { marketingRoot } from '../marketing.css'
import { isMarketingSectionEnabled, type MarketingHeroVariant } from '../data/marketingContent'
import {
  MarketingFinalCta,
  MarketingFooter,
  MarketingHeader,
  MarketingHero,
  MarketingPricingSection,
  MarketingShowcaseSection
} from '../components'

export function MarketingPage({
  publicSignUpEnabled = false,
  heroVariant
}: {
  publicSignUpEnabled?: boolean
  heroVariant?: MarketingHeroVariant
}) {
  const showFeatures = isMarketingSectionEnabled('#features')
  const showPricing = publicSignUpEnabled && isMarketingSectionEnabled('#pricing')

  return (
    <div
      id='top'
      className={marketingRoot}
      data-marketing-scroll-root='true'
      data-testid='marketing-page'
    >
      <MarketingHeader publicSignUpEnabled={publicSignUpEnabled} />
      <main>
        <MarketingHero
          publicSignUpEnabled={publicSignUpEnabled}
          showPricingLink={showPricing}
          variant={heroVariant}
        />
        {showFeatures ? <MarketingShowcaseSection /> : null}
        {showPricing ? <MarketingPricingSection publicSignUpEnabled /> : null}
        <MarketingFinalCta publicSignUpEnabled={publicSignUpEnabled} />
      </main>
      <MarketingFooter />
    </div>
  )
}

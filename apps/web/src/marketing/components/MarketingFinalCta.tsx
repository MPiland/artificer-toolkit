import { marketingClosingTitle } from '../data/marketingContent'
import { finalCta, finalCtaPanel, primaryLink, sectionTitle } from '../marketing.css'
import { MarketingRouteLink } from './MarketingLinks'

export function MarketingFinalCta({
  publicSignUpEnabled = false
}: {
  publicSignUpEnabled?: boolean
}) {
  if (!publicSignUpEnabled) return null

  return (
    <section className={finalCta} aria-labelledby='final-cta-title'>
      <div className={finalCtaPanel}>
        <h2 id='final-cta-title' className={sectionTitle}>
          {marketingClosingTitle}
        </h2>
        <MarketingRouteLink className={primaryLink} to='/sign-up'>
          Start building free
        </MarketingRouteLink>
      </div>
    </section>
  )
}

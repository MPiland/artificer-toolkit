import { finalCta, finalCtaPanel, primaryLink, sectionCopy, sectionTitle } from '../marketing.css'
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
          Start with a character. Bring the homebrew when you want it.
        </h2>
        <p className={sectionCopy}>
          Build from the SRD, write your own content later, and keep everything on one Sheet and one
          table.
        </p>
        <MarketingRouteLink className={primaryLink} to='/sign-up'>
          Create free account
        </MarketingRouteLink>
      </div>
    </section>
  )
}

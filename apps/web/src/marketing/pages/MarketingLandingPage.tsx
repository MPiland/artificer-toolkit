import {
  LandingBenefits,
  LandingFaq,
  LandingFinalCta,
  LandingHero,
  LandingHowItWorks,
  LandingImport,
  LandingPhone,
  LandingTagline,
  MarketingFooter,
  MarketingHeader
} from '../components'
import { marketingRoot } from '../marketing.css'
import { landingPage, skipLink } from '../marketingLanding.css'

/** Comp F: the landing page layout, with one primary action and the sections in conversion order. */
export function MarketingLandingPage({
  publicSignUpEnabled = false
}: {
  publicSignUpEnabled?: boolean
}) {
  return (
    <div
      id='top'
      className={`${marketingRoot} ${landingPage}`}
      data-marketing-scroll-root='true'
      data-testid='marketing-page'
    >
      <a className={skipLink} href='#main-content'>
        Skip to content
      </a>
      <MarketingHeader publicSignUpEnabled={publicSignUpEnabled} showSignUpLink={false} />
      <main id='main-content'>
        <LandingHero publicSignUpEnabled={publicSignUpEnabled} />
        <LandingTagline />
        <LandingHowItWorks />
        <LandingImport />
        <LandingPhone />
        <LandingBenefits />
        <LandingFaq />
        <LandingFinalCta publicSignUpEnabled={publicSignUpEnabled} />
      </main>
      <MarketingFooter />
    </div>
  )
}

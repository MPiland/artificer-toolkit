import {
  IconChevronDown,
  IconCircleCheck,
  IconTools,
  IconUsersGroup,
  IconMap2
} from '@tabler/icons-react'
import clsx from 'clsx'
import {
  landingBenefits,
  landingFaq,
  landingFinal,
  landingHero as hero,
  landingImport,
  landingPhone,
  landingSteps,
  landingTagline
} from '../data/marketingLandingContent'
import {
  benefitItem,
  benefitList,
  body1,
  body3,
  caption2,
  faqAnswer,
  faqChevron,
  faqItem,
  faqList,
  faqQuestion,
  finalActions,
  finalPanel,
  heading1,
  heading2,
  heading3,
  heading5,
  heroProof,
  heroProofIcon,
  heroSub,
  heroTitleLine,
  importDetails,
  importPanel,
  landingHero,
  landingHeroFrame,
  landingHeroText,
  landingSection,
  landingSectionRaised,
  mutedCopy,
  phoneImage,
  phoneRow,
  primaryButton,
  secondaryButton,
  stepIcon,
  stepItem,
  stepList,
  title2
} from '../marketingLanding.css'
import { LandingReveal } from './LandingReveal'
import { LandingTaglineReveal } from './LandingTaglineReveal'
import { MarketingRouteLink } from './MarketingLinks'
import { ProductImage } from './ProductImage'

const stepIcons = {
  build: IconTools,
  find: IconUsersGroup,
  play: IconMap2
} as const

export function LandingHero({ publicSignUpEnabled }: { publicSignUpEnabled: boolean }) {
  return (
    <section className={landingHero} aria-labelledby='landing-hero-title'>
      <div className={landingHeroText}>
        <h1 id='landing-hero-title' className={heading1}>
          {hero.titleLines.map((line) => (
            <span key={line} className={heroTitleLine}>
              {line}{' '}
            </span>
          ))}
        </h1>
        <p className={clsx(title2, heroSub)}>{hero.copy}</p>
        {publicSignUpEnabled ? (
          <MarketingRouteLink className={primaryButton} to='/sign-up'>
            {hero.primaryCta}
          </MarketingRouteLink>
        ) : null}
        <p className={clsx(caption2, heroProof)}>
          <IconCircleCheck className={heroProofIcon} size={16} aria-hidden='true' />
          {hero.riskReversal}
        </p>
      </div>
      <ProductImage className={landingHeroFrame} image={hero.image} priority />
    </section>
  )
}

export function LandingTagline() {
  return (
    <section className={landingSection} aria-label='What it is'>
      <LandingTaglineReveal text={landingTagline} />
    </section>
  )
}

export function LandingHowItWorks() {
  return (
    <section
      id='features'
      className={landingSectionRaised}
      aria-labelledby='how-it-works-title'
      data-marketing-scroll-target='features'
    >
      <LandingReveal>
        <h2 id='how-it-works-title' className={heading2}>
          How it works
        </h2>
        <ol className={stepList}>
          {landingSteps.map((step) => {
            const Icon = stepIcons[step.id]
            return (
              <li key={step.id} className={stepItem}>
                <span className={stepIcon}>
                  <Icon size={24} aria-hidden='true' />
                </span>
                <h3 className={heading5}>{step.title}</h3>
                <p className={clsx(body3, mutedCopy)}>{step.copy}</p>
              </li>
            )
          })}
        </ol>
      </LandingReveal>
    </section>
  )
}

export function LandingBenefits() {
  return (
    <section className={landingSection} aria-labelledby='benefits-title'>
      <LandingReveal>
        <h2 id='benefits-title' className={heading2}>
          What you get
        </h2>
        <ul className={benefitList}>
          {landingBenefits.map((benefit) => (
            <li key={benefit.lead} className={benefitItem}>
              <strong className={body1}>{benefit.lead}</strong>
              <span className={clsx(body3, mutedCopy)}>{benefit.detail}</span>
            </li>
          ))}
        </ul>
      </LandingReveal>
    </section>
  )
}

export function LandingImport() {
  return (
    <section className={landingSection} aria-labelledby='import-title'>
      <LandingReveal>
        <div className={importPanel}>
          <h2 id='import-title' className={heading3}>
            {landingImport.title}
          </h2>
          <p className={clsx(title2, mutedCopy)}>{landingImport.copy}</p>
          <ul className={importDetails}>
            {landingImport.details.map((detail) => (
              <li key={detail} className={clsx(body3, mutedCopy)}>
                {detail}
              </li>
            ))}
          </ul>
        </div>
      </LandingReveal>
    </section>
  )
}

export function LandingPhone() {
  return (
    <section className={landingSectionRaised} aria-labelledby='phone-title'>
      <LandingReveal>
        <div className={importPanel}>
          <h2 id='phone-title' className={heading3}>
            {landingPhone.title}
          </h2>
          <p className={clsx(title2, mutedCopy)}>{landingPhone.copy}</p>
        </div>
        <div className={phoneRow}>
          {landingPhone.images.map((image) => (
            <img
              key={image.src}
              className={phoneImage}
              src={image.src}
              alt={image.alt}
              width={image.width}
              height={image.height}
              loading='lazy'
              decoding='async'
            />
          ))}
        </div>
      </LandingReveal>
    </section>
  )
}

export function LandingFaq() {
  return (
    <section className={landingSection} aria-labelledby='faq-title'>
      <LandingReveal>
        <h2 id='faq-title' className={heading3}>
          Questions
        </h2>
        <div className={faqList}>
          {landingFaq.map((item) => (
            <details key={item.question} className={faqItem}>
              <summary className={faqQuestion}>
                {item.question}
                <IconChevronDown className={faqChevron} size={20} aria-hidden='true' />
              </summary>
              <p className={clsx(body3, faqAnswer)}>{item.answer}</p>
            </details>
          ))}
        </div>
      </LandingReveal>
    </section>
  )
}

export function LandingFinalCta({ publicSignUpEnabled }: { publicSignUpEnabled: boolean }) {
  return (
    <section className={landingSectionRaised} aria-labelledby='landing-final-title'>
      <LandingReveal>
        <div className={finalPanel}>
          <h2 id='landing-final-title' className={heading2}>
            {hero.titleLines.join(' ')}
          </h2>
          <p className={clsx(title2, heroSub)}>{hero.copy}</p>
          <div className={finalActions}>
            {publicSignUpEnabled ? (
              <MarketingRouteLink className={primaryButton} to='/sign-up'>
                {hero.primaryCta}
              </MarketingRouteLink>
            ) : null}
            <MarketingRouteLink className={secondaryButton} to='/sign-in'>
              {landingFinal.secondaryCta}
            </MarketingRouteLink>
          </div>
          <p className={clsx(caption2, mutedCopy)}>{hero.riskReversal}</p>
        </div>
      </LandingReveal>
    </section>
  )
}

import {
  IconChevronDown,
  IconMap2,
  IconMessages,
  IconNotebook,
  IconSwords,
  IconUsersGroup,
  IconWand
} from '@tabler/icons-react'
import clsx from 'clsx'
import { Fragment } from 'react'
import {
  landingFaq,
  landingFeatures,
  landingFinal,
  landingHero as hero,
  landingPhone,
  landingTagline
} from '../data/marketingLandingContent'
import {
  body3,
  caption2,
  devicePair,
  devicePairDesktop,
  devicePairPhone,
  faqAnswer,
  faqChevron,
  faqItem,
  faqList,
  faqQuestion,
  featureCta,
  featureGrid,
  featureIcon,
  featureItem,
  featureMedia,
  featureRow,
  featureRowFlipped,
  featureText,
  featureTextFlipped,
  finalPanel,
  heading1,
  heading2,
  heading3,
  heading5,
  heroProof,
  heroTitleLine,
  landingHero,
  landingHeroFrame,
  landingHeroText,
  landingSection,
  landingSectionRaised,
  mutedCopy,
  primaryButton,
  secondaryButton,
  sectionIntro,
  title2
} from '../marketingLanding.css'
import { LandingReveal } from './LandingReveal'
import { LandingTaglineReveal } from './LandingTaglineReveal'
import { MarketingRouteLink } from './MarketingLinks'
import { ProductImage } from './ProductImage'

const featureIcons = {
  homebrew: IconWand,
  'social-hub': IconUsersGroup,
  'virtual-tabletop': IconMap2,
  encounters: IconSwords,
  chat: IconMessages,
  campaigns: IconNotebook
} as const

type LandingImage = { src: string; alt: string; width: number; height: number }

/** A phone capture over the corner of a desktop capture, or the desktop capture alone. */
function DeviceImages({ desktop, phone }: { desktop: LandingImage; phone?: LandingImage }) {
  if (!phone) return <ProductImage image={desktop} />
  return (
    <div className={devicePair}>
      <ProductImage className={devicePairDesktop} image={desktop} />
      <img
        className={devicePairPhone}
        src={phone.src}
        alt={phone.alt}
        width={phone.width}
        height={phone.height}
        loading='lazy'
        decoding='async'
      />
    </div>
  )
}

function SignUpButton({
  publicSignUpEnabled,
  label
}: {
  publicSignUpEnabled: boolean
  label: string
}) {
  return publicSignUpEnabled ? (
    <MarketingRouteLink className={primaryButton} to='/sign-up'>
      {label}
    </MarketingRouteLink>
  ) : (
    <MarketingRouteLink className={secondaryButton} to='/sign-in'>
      Sign in
    </MarketingRouteLink>
  )
}

export function LandingHero({ publicSignUpEnabled }: { publicSignUpEnabled: boolean }) {
  return (
    <section className={landingHero} aria-labelledby='landing-hero-title'>
      <div className={landingHeroText}>
        <h1 id='landing-hero-title' className={heading1}>
          {hero.titleLines.map((line, index) => (
            <Fragment key={line}>
              {index > 0 && ' '}
              <span className={heroTitleLine}>{line}</span>
            </Fragment>
          ))}
        </h1>
        <SignUpButton publicSignUpEnabled={publicSignUpEnabled} label={hero.primaryCta} />
        {publicSignUpEnabled ? (
          <p className={clsx(caption2, heroProof)}>{hero.riskReversal}</p>
        ) : null}
      </div>
      <ProductImage className={landingHeroFrame} image={hero.image} priority />
    </section>
  )
}

export function LandingPhone() {
  return (
    <section className={landingSectionRaised} aria-labelledby='phone-title'>
      <LandingReveal>
        <div className={sectionIntro}>
          <h2 id='phone-title' className={heading3}>
            {landingPhone.title}
          </h2>
          <p className={clsx(title2, mutedCopy)}>{landingPhone.copy}</p>
        </div>
        <div className={featureMedia}>
          <DeviceImages desktop={landingPhone.desktop} phone={landingPhone.phone} />
        </div>
      </LandingReveal>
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

export function LandingFeatures({ publicSignUpEnabled }: { publicSignUpEnabled: boolean }) {
  return (
    <section
      id='features'
      className={landingSectionRaised}
      aria-labelledby='features-title'
      data-marketing-scroll-target='features'
    >
      <LandingReveal>
        <h2 id='features-title' className={heading2}>
          Everything in one kit
        </h2>
        <ul className={featureGrid}>
          {landingFeatures.map((feature) => {
            const Icon = featureIcons[feature.id]
            return (
              <li key={feature.id} className={featureItem}>
                <span className={featureIcon}>
                  <Icon size={24} aria-hidden='true' />
                </span>
                <h3 className={heading5}>{feature.title}</h3>
                <p className={clsx(body3, mutedCopy)}>{feature.blurb}</p>
              </li>
            )
          })}
        </ul>
        {publicSignUpEnabled ? (
          <div className={featureCta}>
            <SignUpButton publicSignUpEnabled label={hero.primaryCta} />
          </div>
        ) : null}
      </LandingReveal>
    </section>
  )
}

export function LandingFeatureSections() {
  return landingFeatures.map((feature, index) => {
    const flipped = index % 2 === 1
    return (
      <section
        key={feature.id}
        id={`feature-${feature.id}`}
        className={index % 2 === 0 ? landingSection : landingSectionRaised}
        aria-labelledby={`feature-${feature.id}-title`}
      >
        <LandingReveal>
          <div className={clsx(featureRow, flipped && featureRowFlipped)}>
            <div className={clsx(featureText, flipped && featureTextFlipped)}>
              <h2 id={`feature-${feature.id}-title`} className={heading3}>
                {feature.heading}
              </h2>
              <p className={clsx(title2, mutedCopy)}>{feature.body}</p>
            </div>
            <DeviceImages
              desktop={feature.desktop}
              phone={'phone' in feature ? feature.phone : undefined}
            />
          </div>
        </LandingReveal>
      </section>
    )
  })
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
            {landingFinal.title}
          </h2>
          <SignUpButton publicSignUpEnabled={publicSignUpEnabled} label={landingFinal.primaryCta} />
          {publicSignUpEnabled ? (
            <p className={clsx(caption2, heroProof)}>{landingFinal.riskReversal}</p>
          ) : null}
        </div>
      </LandingReveal>
    </section>
  )
}

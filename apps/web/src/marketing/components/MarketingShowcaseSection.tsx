import clsx from 'clsx'
import {
  marketingAudiences,
  marketingBand,
  marketingPillars,
  marketingThread
} from '../data/marketingContent'
import {
  audienceCopy,
  audienceItem,
  audienceList,
  audienceTitle,
  bandCopy,
  bandSection,
  section,
  sectionAlt,
  sectionTitle,
  showcaseCopy,
  showcaseList,
  showcaseRow,
  showcaseRowReversed,
  showcaseText,
  showcaseTextReversed,
  showcaseTitle,
  threadList,
  threadSection,
  threadStep,
  threadStepNumber
} from '../marketing.css'
import { ProductImage } from './ProductImage'

export function MarketingShowcaseSection() {
  return (
    <>
      <section className={bandSection} aria-label='How the app fits together'>
        <p className={bandCopy}>{marketingBand}</p>
      </section>

      <section id='features' className={section} aria-label='What you can do'>
        <div className={showcaseList} data-marketing-scroll-target='features'>
          {marketingPillars.map((pillar, index) => {
            const reversed = index % 2 === 1
            return (
              <article
                key={pillar.id}
                id={pillar.id}
                className={clsx(showcaseRow, reversed && showcaseRowReversed)}
                data-marketing-scroll-target={pillar.id}
              >
                <div className={clsx(showcaseText, reversed && showcaseTextReversed)}>
                  <h2 className={showcaseTitle}>{pillar.title}</h2>
                  <p className={showcaseCopy}>{pillar.copy}</p>
                </div>
                <ProductImage image={pillar.image} />
              </article>
            )
          })}
        </div>
      </section>

      <section className={clsx(section, sectionAlt, threadSection)} aria-labelledby='thread-title'>
        <h2 id='thread-title' className={sectionTitle}>
          {marketingThread.title}
        </h2>
        <ol className={threadList}>
          {marketingThread.steps.map((step, index) => (
            <li key={step} className={threadStep}>
              <span className={threadStepNumber}>{index + 1}</span>
              {step}
            </li>
          ))}
        </ol>
      </section>

      <section className={section} aria-label='Who it is for'>
        <dl className={audienceList}>
          {marketingAudiences.map((audience) => (
            <div key={audience.title} className={audienceItem}>
              <dt className={audienceTitle}>{audience.title}</dt>
              <dd className={audienceCopy}>{audience.copy}</dd>
            </div>
          ))}
        </dl>
      </section>
    </>
  )
}

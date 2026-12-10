import clsx from 'clsx'
import { marketingExtras, marketingShowcases } from '../data/marketingContent'
import {
  extraCopy,
  extraItem,
  extraTitle,
  extrasList,
  section,
  sectionHeader,
  sectionTitle,
  showcaseCopy,
  showcaseList,
  showcasePoint,
  showcasePoints,
  showcaseRow,
  showcaseRowReversed,
  showcaseText,
  showcaseTextReversed,
  showcaseTitle
} from '../marketing.css'
import { ProductImage } from './ProductImage'

export function MarketingShowcaseSection() {
  return (
    <section id='features' className={section} aria-labelledby='features-title'>
      <div className={sectionHeader} data-marketing-scroll-target='features'>
        <h2 id='features-title' className={sectionTitle}>
          One place for preparation and play
        </h2>
      </div>

      <div className={showcaseList}>
        {marketingShowcases.map((showcase, index) => {
          const reversed = index % 2 === 1
          return (
            <article
              key={showcase.id}
              className={clsx(showcaseRow, reversed && showcaseRowReversed)}
            >
              <div className={clsx(showcaseText, reversed && showcaseTextReversed)}>
                <h3 className={showcaseTitle}>{showcase.title}</h3>
                <p className={showcaseCopy}>{showcase.copy}</p>
                <ul className={showcasePoints}>
                  {showcase.points.map((point) => (
                    <li key={point} className={showcasePoint}>
                      {point}
                    </li>
                  ))}
                </ul>
              </div>
              <ProductImage image={showcase.image} />
            </article>
          )
        })}
      </div>

      <dl className={extrasList}>
        {marketingExtras.map((extra) => (
          <div key={extra.title} className={extraItem}>
            <dt className={extraTitle}>{extra.title}</dt>
            <dd className={extraCopy}>{extra.copy}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}

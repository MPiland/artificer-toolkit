import clsx from 'clsx'
import type { LandingImage } from '../data/marketingLandingContent'
import { productFrame, productImage } from '../marketing.css'

/** A real capture of the app, shown in a frame. Only the first image on the page loads eagerly. A tighter mobile crop replaces it on a phone. */
export function ProductImage({
  image,
  className,
  priority = false
}: {
  image: LandingImage
  className?: string
  priority?: boolean
}) {
  return (
    <div className={clsx(productFrame, className)}>
      <picture>
        {image.mobile ? (
          <source
            media='(max-width: 760px)'
            srcSet={image.mobile.src}
            width={image.mobile.width}
            height={image.mobile.height}
          />
        ) : null}
        <img
          className={productImage}
          src={image.src}
          alt={image.alt}
          width={image.width}
          height={image.height}
          loading={priority ? 'eager' : 'lazy'}
          fetchPriority={priority ? 'high' : 'auto'}
          decoding='async'
        />
      </picture>
    </div>
  )
}

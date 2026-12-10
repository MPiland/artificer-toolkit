import clsx from 'clsx'
import type { marketingShowcases } from '../data/marketingContent'
import { productFrame, productImage } from '../marketing.css'

type ProductImageData = (typeof marketingShowcases)[number]['image']

/** A real capture of the app, shown in a frame. Only the first image on the page loads eagerly. */
export function ProductImage({
  image,
  className,
  priority = false
}: {
  image: ProductImageData
  className?: string
  priority?: boolean
}) {
  return (
    <div className={clsx(productFrame, className)}>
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
    </div>
  )
}

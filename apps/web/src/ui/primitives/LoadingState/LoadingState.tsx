import { Loader, Skeleton, VisuallyHidden } from '@mantine/core'
import { useReducedMotion } from '@mantine/hooks'
import { loadingFooter, loadingIndicator, loadingRows } from './LoadingState.css.ts'

const rowKeys = ['first', 'second', 'third'] as const

/**
 * Block-level loading state that fills the area its content will occupy.
 * `rows` previews list/table/card content; `indicator` centers a spinner for small or
 * unknown-shaped areas; `footer` is the slim centered indicator under a list that loads more.
 * Inline button and field spinners stay plain `Loader`s. The label is both the accessible name
 * and hidden text, so assistive tech announces it even when the region mounts already populated.
 */
export function LoadingState({
  label,
  variant = 'indicator'
}: {
  label: string
  variant?: 'indicator' | 'rows' | 'footer'
}) {
  const reduceMotion = useReducedMotion()
  if (variant === 'rows') {
    return (
      <div role='status' aria-label={label} className={loadingRows}>
        <VisuallyHidden>{label}</VisuallyHidden>
        {rowKeys.map((key) => (
          <Skeleton key={key} height={56} animate={!reduceMotion} />
        ))}
      </div>
    )
  }
  return (
    <div
      role='status'
      aria-label={label}
      className={variant === 'footer' ? loadingFooter : loadingIndicator}
    >
      <VisuallyHidden>{label}</VisuallyHidden>
      <Loader size='sm' aria-hidden='true' />
    </div>
  )
}

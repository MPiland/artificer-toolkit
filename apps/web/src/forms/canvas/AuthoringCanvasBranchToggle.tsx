import * as styles from './AuthoringCanvas.css'

/**
 * The control of a row that leads to boxes: on the box's border, where the row's line leaves.
 * Outlined while its boxes are hidden, filled while they show.
 */
export function AuthoringCanvasBranchToggle({
  label,
  onToggle,
  open
}: {
  /** What the row leads to, such as "Acid Breath". */
  label: string
  onToggle: () => void
  open: boolean
}) {
  return (
    <button
      type='button'
      className={`${styles.branchButton} nopan`}
      aria-expanded={open}
      aria-label={`${open ? 'Hide' : 'Show'} ${label}`}
      data-open={open || undefined}
      onClick={onToggle}
    >
      <svg viewBox='0 0 24 24' width={16} height={16} aria-hidden='true'>
        <rect x='2.5' y='3.5' width='8' height='8' rx='2' fill='currentColor' />
        <path
          d='M6.5 11v3.5a2.5 2.5 0 0 0 2.5 2.5h4'
          fill='none'
          stroke='currentColor'
          strokeWidth='2'
          strokeLinecap='round'
          strokeLinejoin='round'
        />
        <rect x='13.5' y='13' width='8' height='8' rx='2' fill='currentColor' />
      </svg>
    </button>
  )
}

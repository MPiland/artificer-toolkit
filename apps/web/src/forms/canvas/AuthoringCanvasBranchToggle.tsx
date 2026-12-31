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
        <rect x='2' y='2' width='6.5' height='6.5' rx='1.5' fill='currentColor' />
        <path
          d='M5.25 8v10.75H15'
          fill='none'
          stroke='currentColor'
          strokeWidth='2.5'
          strokeLinejoin='miter'
        />
        <rect x='15.5' y='15.5' width='6.5' height='6.5' rx='1.5' fill='currentColor' />
      </svg>
    </button>
  )
}

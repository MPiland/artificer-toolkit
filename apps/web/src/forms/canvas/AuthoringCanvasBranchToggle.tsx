import { AuthoringCanvasBranchIcon } from './AuthoringCanvasBranchIcon'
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
      <AuthoringCanvasBranchIcon />
    </button>
  )
}

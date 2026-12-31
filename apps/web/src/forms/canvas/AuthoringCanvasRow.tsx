import type { ReactNode } from 'react'
import { ActionIcon } from '@mantine/core'
import { ChevronDown, Trash2 } from 'lucide-react'
import { HelpIcon } from '#app/ui/primitives/HelpIcon'
import { RequiredNote } from '../rendering/RequiredNote'
import { AuthoringCanvasBranchIcon } from './AuthoringCanvasBranchIcon'
import { AuthoringCanvasBranchToggle } from './AuthoringCanvasBranchToggle'
import { AuthoringCanvasText } from './AuthoringCanvasText'
import * as styles from './AuthoringCanvas.css'

type AuthoringCanvasRowProps = {
  label: string
  help?: string
  required?: boolean
  /** What the row holds, read beside its name. */
  summary?: string
  missing?: 'to-fill' | 'failed'
  /** Said in place of the required note, such as "Check value". */
  problem?: string
  /** Marks beside the summary, such as "Not offered here". */
  children?: ReactNode
  /** Names what the bin removes. */
  removeLabel?: string
  onRemove?: () => void
  /** Opens the row's fields under it, in the same box. */
  fold?: { open: boolean; onToggle: () => void }
  /** Shows and hides the boxes the row leads to. */
  branch?: { open: boolean; onToggle: () => void }
  /** Opens what the row leads to, where no boxes are drawn beside it. The whole row takes the tap. */
  jump?: () => void
  /** The + that adds a box to the right. */
  add?: ReactNode
}

/**
 * One line of a box, the same on every box: name, help, summary, bin, and at the right the control
 * that says what the line does. A caret opens fields in place, the round button on the border shows
 * the boxes the line leads to, and the + on the border adds one.
 */
export function AuthoringCanvasRow({
  add,
  branch,
  children,
  fold,
  help,
  jump,
  label,
  missing,
  onRemove,
  problem,
  removeLabel = label,
  required,
  summary
}: AuthoringCanvasRowProps) {
  return (
    <div
      className={styles.row}
      data-canvas-row
      data-missing={missing}
      data-borders={branch || add ? (branch && add ? 'both' : 'one') : undefined}
      data-summarized={(problem ?? summary) ? true : undefined}
    >
      <AuthoringCanvasText className={styles.rowLabel} text={label}>
        {required ? <span aria-hidden='true'> *</span> : null}
      </AuthoringCanvasText>
      {help ? <HelpIcon label={label}>{help}</HelpIcon> : null}
      <AuthoringCanvasText className={styles.rowSummary} text={problem ?? summary ?? ''} />
      {children}
      {missing && !problem ? <RequiredNote failed={missing === 'failed'} label={label} /> : null}
      {onRemove ? (
        <ActionIcon
          type='button'
          variant='subtle'
          color='gray'
          className={styles.rowRemove}
          aria-label={`Remove ${removeLabel}`}
          onClick={onRemove}
        >
          <Trash2 size={16} aria-hidden='true' />
        </ActionIcon>
      ) : null}
      {fold ? (
        <button
          type='button'
          className={styles.rowCaret}
          aria-expanded={fold.open}
          aria-invalid={missing === 'failed' || undefined}
          aria-label={label}
          onClick={fold.onToggle}
        >
          <ChevronDown
            size={16}
            className={styles.chevron}
            data-open={fold.open || undefined}
            aria-hidden='true'
          />
        </button>
      ) : null}
      {add}
      {branch ? <AuthoringCanvasBranchToggle label={label} {...branch} /> : null}
      {jump ? (
        <button
          type='button'
          className={`${styles.branchButton} ${styles.rowJump}`}
          aria-haspopup='dialog'
          aria-label={`Open ${label}`}
          onClick={jump}
        >
          <AuthoringCanvasBranchIcon />
        </button>
      ) : null}
    </div>
  )
}

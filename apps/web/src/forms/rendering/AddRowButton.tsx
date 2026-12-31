import type { ComponentPropsWithRef } from 'react'
import { Plus } from 'lucide-react'
import * as styles from './AddRowButton.css'

/**
 * A list's own last row, wherever a list is drawn: plain and full width, with one + that adds the
 * next item. Named by what it adds, such as "Add restriction".
 */
export function AddRowButton({
  children,
  className,
  item,
  ...button
}: { item: string } & ComponentPropsWithRef<'button'>) {
  return (
    <button
      type='button'
      aria-label={`Add ${item.toLocaleLowerCase()}`}
      {...button}
      className={className ? `${styles.addRow} ${className}` : styles.addRow}
    >
      <Plus size={16} aria-hidden='true' />
      {children}
    </button>
  )
}

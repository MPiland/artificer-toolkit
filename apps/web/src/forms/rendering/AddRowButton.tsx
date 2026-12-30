import { Button } from '@mantine/core'
import { Plus } from 'lucide-react'
import type { MouseEvent } from 'react'

/** A list's own last row: one full width + that adds the next item. */
export function AddRowButton({
  item,
  onClick
}: {
  item: string
  onClick: (event: MouseEvent<HTMLButtonElement>) => void
}) {
  return (
    <Button
      type='button'
      variant='default'
      fullWidth
      aria-label={`Add ${item.toLocaleLowerCase()}`}
      onClick={onClick}
    >
      <Plus size={16} aria-hidden='true' />
    </Button>
  )
}

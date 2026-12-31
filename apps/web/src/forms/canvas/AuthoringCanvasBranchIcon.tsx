/** A box with a line to another box: the mark of a row that leads to boxes of its own. */
export function AuthoringCanvasBranchIcon() {
  return (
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
  )
}

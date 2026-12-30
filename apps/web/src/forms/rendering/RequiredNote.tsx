/**
 * What an empty required control says about itself, in one place for every control: it needs a
 * value, or activation was refused for want of one. The surface that marks draws it on the
 * control's border, so neither state moves anything.
 */
export function RequiredNote({
  failed = false,
  label,
  needed = 'Required'
}: {
  failed?: boolean
  label: string
  needed?: string
}) {
  return (
    <span data-required-note={failed ? 'failed' : 'needed'}>
      {failed ? `${label} is required.` : needed}
    </span>
  )
}

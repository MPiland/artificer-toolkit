import { useLayoutEffect, useRef, useState } from 'react'

/**
 * What an empty required control says about itself, in one place for every control: it needs a
 * value, or activation was refused for want of one. The surface that marks draws it on the
 * control's border, so neither state moves anything. A refusal too long for the room the surface
 * gives it says only that a value is required, since the control's own label names it.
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
  const note = useRef<HTMLSpanElement>(null)
  const refusal = `${label} is required.`
  const [cutRefusal, setCutRefusal] = useState<string>()
  useLayoutEffect(() => {
    const element = note.current
    if (failed && element && element.scrollWidth > element.clientWidth) setCutRefusal(refusal)
  }, [failed, refusal])

  return (
    <span ref={note} data-required-note={failed ? 'failed' : 'needed'}>
      {failed ? (cutRefusal === refusal ? 'Required.' : refusal) : needed}
    </span>
  )
}

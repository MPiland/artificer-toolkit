const ANCHOR_ATTRIBUTE = 'data-builder-choice'

/** Marks the element that holds a choice's controls, so a missing choice can be opened by its id. */
export const choiceAnchor = (choiceId: string) => ({ [ANCHOR_ATTRIBUTE]: choiceId })

/** Brings a choice into view and focuses its first empty control, or its first control. */
export function focusBuilderChoice(root: ParentNode, choiceId: string): void {
  const anchor = [...root.querySelectorAll(`[${ANCHOR_ATTRIBUTE}]`)].find(
    (candidate) => candidate.getAttribute(ANCHOR_ATTRIBUTE) === choiceId
  )
  if (!anchor) return
  const controls = [
    ...anchor.querySelectorAll<HTMLElement>(
      'input:not([type="hidden"]), textarea, select, button:not([tabindex="-1"])'
    )
  ].filter((control) => !control.matches(':disabled'))
  const control =
    controls.find((candidate) => candidate instanceof HTMLInputElement && !candidate.value) ??
    controls[0]
  ;(control ?? anchor).scrollIntoView({ block: 'center' })
  control?.focus({ preventScroll: true })
}

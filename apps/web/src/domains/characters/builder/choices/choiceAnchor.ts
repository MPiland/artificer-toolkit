const ANCHOR_ATTRIBUTE = 'data-builder-choice'

/** Marks the element that shows a choice or a feature, so it can be opened by any of its ids. */
export const choiceAnchor = (...choiceIds: string[]) => ({
  [ANCHOR_ATTRIBUTE]: choiceIds.join('\n')
})

/** Brings a choice into view and focuses its first empty control, its first control, or itself. */
export function focusBuilderChoice(root: ParentNode, choiceId: string): void {
  const anchor = [...root.querySelectorAll(`[${ANCHOR_ATTRIBUTE}]`)].find((candidate) =>
    candidate.getAttribute(ANCHOR_ATTRIBUTE)?.split('\n').includes(choiceId)
  )
  if (!(anchor instanceof HTMLElement)) return
  const controls = [
    ...anchor.querySelectorAll<HTMLElement>(
      'input:not([type="hidden"]), textarea, select, button:not([tabindex="-1"])'
    )
  ].filter((control) => !control.matches(':disabled'))
  const control =
    controls.find((candidate) => candidate instanceof HTMLInputElement && !candidate.value) ??
    controls[0]
  // What asks for nothing is not in the tab order, but takes focus so a reader continues from it.
  if (!control) anchor.tabIndex = -1
  const target = control ?? anchor
  target.scrollIntoView({ block: 'center' })
  target.focus({ preventScroll: true })
}

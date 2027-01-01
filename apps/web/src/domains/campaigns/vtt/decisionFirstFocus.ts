import type { KeyboardEvent } from 'react'

/**
 * Props for what a decision modal asks or says. It takes the first focus instead of an answer, so a
 * key meant for the table answers nothing; a focused button keeps its own keys.
 */
export function decisionFirstFocus({
  onEnter,
  onEscape
}: {
  /** What Enter answers while the focus is here, for an offer that runs out. */
  onEnter?: () => void
  onEscape: () => void
}) {
  return {
    'data-autofocus': true,
    // Mantine's Esc would also close a drawer open beneath, so Esc is answered here.
    'data-mantine-stop-propagation': true,
    style: { outline: 'none' },
    tabIndex: -1,
    onKeyDown: (event: KeyboardEvent) => {
      if (event.target !== event.currentTarget || event.repeat) return
      if (event.key === 'Escape') onEscape()
      if (event.key === 'Enter' && onEnter) {
        event.preventDefault()
        onEnter()
      }
    }
  }
}

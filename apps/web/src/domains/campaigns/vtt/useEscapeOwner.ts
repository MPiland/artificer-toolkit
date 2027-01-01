import { useEffect, useEffectEvent } from 'react'

const MANTINE_LEAVES_ESCAPE = 'data-mantine-stop-propagation'

/**
 * Keeps Esc for this dialog while the focus is inside it. Every open Mantine drawer and modal hears
 * Esc on the window and skips it only when the focused element carries the mark, so whatever takes
 * the focus here is marked, again after a list inside removes the mark as it closes.
 */
export function useEscapeOwner(dialog: HTMLElement | null, onEscape: () => void) {
  const handleKey = useEffectEvent((event: KeyboardEvent) => {
    if (event.key !== 'Escape' || event.repeat || event.isComposing) return
    // An open list closes first.
    if (event.target instanceof Element && event.target.getAttribute('aria-expanded') === 'true')
      return
    onEscape()
  })
  useEffect(() => {
    if (!dialog) return
    const mark = () => {
      const focused = document.activeElement
      if (dialog.contains(focused) && focused?.getAttribute(MANTINE_LEAVES_ESCAPE) !== 'true')
        focused?.setAttribute(MANTINE_LEAVES_ESCAPE, 'true')
    }
    const marks = new MutationObserver(mark)
    marks.observe(dialog, { attributeFilter: [MANTINE_LEAVES_ESCAPE], subtree: true })
    dialog.addEventListener('focusin', mark)
    dialog.addEventListener('keydown', handleKey)
    mark()
    return () => {
      marks.disconnect()
      dialog.removeEventListener('focusin', mark)
      dialog.removeEventListener('keydown', handleKey)
    }
  }, [dialog])
}

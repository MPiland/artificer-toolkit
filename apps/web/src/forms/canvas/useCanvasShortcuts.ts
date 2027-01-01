import { useEffect } from 'react'
import { isTextEntry } from './useCanvasHistory'

/**
 * The canvas's own Ctrl or Cmd keys: Z and Y (or Shift+Z) step the history, D duplicates and C
 * copies the selected entry. Each is left out where it has nothing to do. A field being typed in
 * keeps its own undo and copy, and so does selected text.
 */
export function useCanvasShortcuts({
  copy,
  duplicate,
  redo,
  undo
}: {
  copy: (() => void) | undefined
  duplicate: (() => void) | undefined
  redo: (() => void) | undefined
  undo: (() => void) | undefined
}) {
  // Listens on the window: after a click on the empty canvas nothing inside it has the focus.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || !(event.ctrlKey || event.metaKey) || event.altKey) return
      if (isTextEntry(event.target)) return
      const key = event.key.toLowerCase()
      if (key === 'z' || key === 'y') {
        event.preventDefault()
        if (key === 'z' && !event.shiftKey) undo?.()
        else redo?.()
      } else if (key === 'd' && duplicate) {
        event.preventDefault()
        duplicate()
      } else if (key === 'c' && copy && window.getSelection()?.isCollapsed !== false) {
        event.preventDefault()
        copy()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  })
}

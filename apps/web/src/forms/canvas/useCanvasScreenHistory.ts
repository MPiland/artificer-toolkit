import { useEffect, useRef, useSyncExternalStore } from 'react'
import { useRouter } from '@tanstack/react-router'

declare module '@tanstack/history' {
  interface HistoryState {
    /** How many screens under the record's own a phone's canvas was at in this entry. */
    __authoringCanvasDepth?: number
  }
}

/**
 * Gives each screen a phone goes into an entry of the browser's history, so its back button goes
 * one screen back and only leaves the record from the record's own screen. The history is kept as
 * deep as the screen is; when the browser moves back by itself, `onBack` is told where to.
 */
export function useCanvasScreenHistory(depth: number, onBack: (depth: number) => void) {
  const { history } = useRouter()
  const historyDepth = useSyncExternalStore(
    history.subscribe,
    () => history.location.state.__authoringCanvasDepth ?? 0,
    () => 0
  )
  /** The depth the history was last sent to, until it is there: going back is not immediate. */
  const sentTo = useRef<number>(undefined)
  const seen = useRef({ depth, historyDepth })

  useEffect(() => {
    const previous = seen.current
    seen.current = { depth, historyDepth }
    if (sentTo.current !== undefined) {
      if (historyDepth !== sentTo.current) return
      sentTo.current = undefined
    }
    if (historyDepth === depth) return
    if (depth === previous.depth && historyDepth < previous.historyDepth) {
      onBack(historyDepth)
      return
    }
    sentTo.current = depth
    // Going forward again has no screen to go to: it is undone like any other step out of place.
    if (depth < historyDepth) {
      history.go(depth - historyDepth, { ignoreBlocker: true })
      return
    }
    const { href, state } = history.location
    for (let next = historyDepth + 1; next <= depth; next++)
      history.push(href, { ...state, __authoringCanvasDepth: next }, { ignoreBlocker: true })
  }, [depth, historyDepth])

  // What draws in the canvas's place on the same page has no screens to go back through.
  useEffect(
    () => () => {
      const left = history.location.state.__authoringCanvasDepth
      if (left) history.go(-left, { ignoreBlocker: true })
    },
    [history]
  )
}

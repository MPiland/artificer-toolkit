import { useEffect, useState } from 'react'

/**
 * Whole seconds until `answerBy`, ticking while it is set; null without one, and until a new offer's
 * first tick reads the clock, so it never counts from the last tick of the offer before it.
 */
export function useSecondsLeft(answerBy: number | null): number | null {
  const [clock, setClock] = useState(() => ({ answerBy, now: Date.now() }))
  useEffect(() => {
    if (answerBy === null) return
    const tick = () => setClock({ answerBy, now: Date.now() })
    const first = setTimeout(tick)
    const timer = setInterval(tick, 250)
    return () => {
      clearTimeout(first)
      clearInterval(timer)
    }
  }, [answerBy])
  return answerBy === null || clock.answerBy !== answerBy
    ? null
    : Math.max(0, Math.ceil((answerBy - clock.now) / 1000))
}

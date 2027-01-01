import { useEffect, useRef, useState } from 'react'
import { isTextEntry } from '#app/lib/isTextEntry'

/**
 * Whether the modal shows the decision `decisionKey` names. It opens by itself once per decision for
 * whoever must answer, and stays set aside until they open it again or another decision comes.
 *
 * Opening never interrupts: while a pointer is pressed (a token mid-drag) it waits for the release,
 * and while the person types, `typing` keeps the focus in their field until they leave it.
 */
export function useDecisionModal({
  decisionKey,
  opensItself
}: {
  decisionKey: string | null
  opensItself: boolean
}) {
  const [shown, setShown] = useState<{ key: string; typing: boolean } | null>(null)
  const offeredKey = useRef<string | null>(null)
  const pressed = useRef(false)

  useEffect(() => {
    const press = () => {
      pressed.current = true
    }
    const release = () => {
      pressed.current = false
    }
    window.addEventListener('pointerdown', press, true)
    window.addEventListener('pointerup', release, true)
    window.addEventListener('pointercancel', release, true)
    return () => {
      window.removeEventListener('pointerdown', press, true)
      window.removeEventListener('pointerup', release, true)
      window.removeEventListener('pointercancel', release, true)
    }
  }, [])

  useEffect(() => {
    if (!opensItself || decisionKey === null || offeredKey.current === decisionKey) return
    const offer = () => {
      offeredKey.current = decisionKey
      setShown({ key: decisionKey, typing: isTextEntry(document.activeElement) })
    }
    if (!pressed.current) {
      offer()
      return
    }
    window.addEventListener('pointerup', offer, { once: true })
    window.addEventListener('pointercancel', offer, { once: true })
    return () => {
      window.removeEventListener('pointerup', offer)
      window.removeEventListener('pointercancel', offer)
    }
  }, [decisionKey, opensItself])

  const typing = shown?.typing ?? false
  useEffect(() => {
    if (!typing) return
    const leave = () => setShown((current) => current && { ...current, typing: false })
    document.addEventListener('focusout', leave, { once: true })
    return () => document.removeEventListener('focusout', leave)
  }, [typing])

  return {
    opened: decisionKey !== null && shown?.key === decisionKey,
    typing,
    open: () => {
      if (decisionKey !== null) setShown({ key: decisionKey, typing: false })
    },
    setAside: () => setShown(null)
  }
}

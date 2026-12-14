import clsx from 'clsx'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { reveal, revealHidden } from '../marketingLanding.css'

/**
 * Rises into place once when it first scrolls into view. It renders visible, so server output and
 * anything already on screen never flash; only blocks below the fold hide and then reveal.
 */
export function LandingReveal({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  const [hidden, setHidden] = useState(false)

  useEffect(() => {
    const node = ref.current
    if (!node || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return

    let seenFirst = false
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry) return
        if (entry.isIntersecting) {
          setHidden(false)
          observer.disconnect()
        } else if (!seenFirst) {
          setHidden(true)
        }
        seenFirst = true
      },
      { rootMargin: '0px 0px -10% 0px' }
    )
    observer.observe(node)
    return () => observer.disconnect()
  }, [])

  return (
    <div ref={ref} className={clsx(reveal, hidden && revealHidden)}>
      {children}
    </div>
  )
}

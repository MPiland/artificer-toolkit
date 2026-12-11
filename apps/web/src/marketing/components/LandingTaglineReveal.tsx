import clsx from 'clsx'
import { useEffect, useMemo, useRef, useState } from 'react'
import { heading3, taglineText, taglineWord, taglineWordActive } from '../marketingLanding.css'

/** Each word moves from a muted tone to full color, in reading order, as it crosses a trigger line. */
export function LandingTaglineReveal({ text }: { text: string }) {
  const words = useMemo(() => text.split(' '), [text])
  const wordRefs = useRef<(HTMLSpanElement | null)[]>([])
  const [active, setActive] = useState<ReadonlySet<number>>(new Set())

  useEffect(() => {
    // Under reduced motion the stylesheet already shows every word at full color.
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const observer = new IntersectionObserver(
      (entries) => {
        const reached = entries
          .filter(
            (entry) =>
              entry.isIntersecting || entry.boundingClientRect.bottom < (entry.rootBounds?.top ?? 0)
          )
          .flatMap((entry) =>
            entry.target instanceof HTMLElement ? [Number(entry.target.dataset.index)] : []
          )
        if (reached.length === 0) return
        setActive((current) => new Set([...current, ...reached]))
        for (const index of reached) {
          const node = wordRefs.current[index]
          if (node) observer.unobserve(node)
        }
      },
      { rootMargin: '0px 0px -40% 0px' }
    )
    for (const node of wordRefs.current) if (node) observer.observe(node)
    return () => observer.disconnect()
  }, [words])

  return (
    <p className={clsx(heading3, taglineText)}>
      {words.map((word, index) => (
        <span key={`${word}-${index}`}>
          <span
            ref={(node) => {
              wordRefs.current[index] = node
            }}
            data-index={index}
            className={clsx(taglineWord, active.has(index) && taglineWordActive)}
          >
            {word}
          </span>{' '}
        </span>
      ))}
    </p>
  )
}

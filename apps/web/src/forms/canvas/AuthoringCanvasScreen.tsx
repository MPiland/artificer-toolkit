import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { ActionIcon, Menu } from '@mantine/core'
import { ChevronLeft, ChevronRight, Ellipsis } from 'lucide-react'
import type { AuthoringCanvasNodeData } from './authoringCanvasNode.types'
import { AuthoringCanvasBoxBody } from './AuthoringCanvasBoxBody'
import { AuthoringCanvasBoxHeader } from './AuthoringCanvasBoxHeader'
import * as styles from './AuthoringCanvas.css'

type Step = { id: string; title: string }

/**
 * The canvas on a phone: one box of the tree as the whole screen, with the same header, fields and
 * rows as on the canvas. A row goes to the box it leads to, and the path over the screen leads back.
 */
export function AuthoringCanvasScreen({
  children,
  data,
  onGo,
  onScreen,
  path
}: {
  /** Stands at the end of the path's line. */
  children?: ReactNode
  /** What the shown box holds; absent only while there is no box to show. */
  data: AuthoringCanvasNodeData | undefined
  onGo: (id: string) => void
  /** Told the screen's element once it is drawn, and null when it goes. */
  onScreen: (screen: HTMLElement | null) => void
  /** From the record's own box to the one shown, which is last. */
  path: readonly Step[]
}) {
  const shown = path[path.length - 1]
  const before = path.slice(0, -1)
  const ids = path.map((step) => step.id).join(' ')
  const scroller = useRef<HTMLDivElement>(null)
  const title = useRef<HTMLHeadingElement>(null)
  const whole = useRef<HTMLOListElement>(null)
  const steps = useRef<HTMLElement>(null)
  const scrolls = useRef(new Map<string, number>())
  const cameFrom = useRef(ids)
  const [isCut, setIsCut] = useState(false)

  // Going in starts a screen at its top, with its title said. Going out returns to where the
  // screen was left, at the row that was gone through.
  useLayoutEffect(() => {
    const left = cameFrom.current.split(' ')
    cameFrom.current = ids
    const area = scroller.current
    if (!area || !shown || left[left.length - 1] === shown.id) return
    const throughId = left[left.indexOf(shown.id) + 1]
    const isBack = left.includes(shown.id)
    area.scrollTop = isBack ? (scrolls.current.get(shown.id) ?? 0) : 0
    const row = isBack
      ? area.querySelector<HTMLElement>(
          `[data-row-part="${CSS.escape(throughId ?? '')}"] .${styles.rowJump}`
        )
      : null
    ;(row ?? title.current)?.focus({ preventScroll: true })
  }, [ids, shown])

  // The path is cut to its last step when the whole of it is wider than its line.
  useLayoutEffect(() => {
    const line = steps.current
    const list = whole.current
    if (!line || !list) return
    const measure = () => setIsCut(list.scrollWidth > line.clientWidth)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(line)
    return () => observer.disconnect()
  }, [ids])

  if (!shown || !data) return null
  const parent = before[before.length - 1]
  const stepTo = ({ id, title: label }: Step) => (
    <li key={id} className={styles.pathStepItem}>
      <ChevronRight size={14} aria-hidden='true' />
      <button type='button' className={styles.pathStep} onClick={() => onGo(id)}>
        {label}
      </button>
    </li>
  )

  return (
    <>
      <div className={styles.pathBar}>
        {parent ? (
          <nav ref={steps} className={styles.path} aria-label='Path'>
            <ActionIcon
              type='button'
              variant='subtle'
              color='gray'
              size={44}
              aria-label={`Back to ${parent.title}`}
              onClick={() => onGo(parent.id)}
            >
              <ChevronLeft size={20} aria-hidden='true' />
            </ActionIcon>
            {/* The whole path, only measured. */}
            <ol ref={whole} className={styles.pathSteps} data-measure aria-hidden='true' inert>
              {before.map(stepTo)}
            </ol>
            <ol className={styles.pathSteps}>
              {isCut ? (
                <>
                  <li className={styles.pathStepItem}>
                    <Menu position='bottom-start' withinPortal>
                      <Menu.Target>
                        <button
                          type='button'
                          className={styles.pathStep}
                          aria-label={`All ${path.length} steps of the path`}
                        >
                          <Ellipsis size={18} aria-hidden='true' />
                        </button>
                      </Menu.Target>
                      <Menu.Dropdown>
                        {path.map(({ id, title: label }) => (
                          <Menu.Item
                            key={id}
                            aria-current={id === shown.id ? 'step' : undefined}
                            className={styles.pathListStep}
                            onClick={() => onGo(id)}
                          >
                            {label}
                          </Menu.Item>
                        ))}
                      </Menu.Dropdown>
                    </Menu>
                  </li>
                  {stepTo(parent)}
                </>
              ) : (
                before.map(stepTo)
              )}
            </ol>
          </nav>
        ) : null}
        {children}
      </div>
      <div
        ref={scroller}
        className={styles.screen}
        onScroll={(event) => scrolls.current.set(shown.id, event.currentTarget.scrollTop)}
      >
        <section key={shown.id} ref={onScreen} data-canvas-node={shown.id} aria-label={data.title}>
          {/* The bar over the screen already names the record, so its own box does not. */}
          {data.isRoot ? null : <AuthoringCanvasBoxHeader data={data} titleRef={title} />}
          <AuthoringCanvasBoxBody data={data} inFlow={false} />
        </section>
      </div>
    </>
  )
}

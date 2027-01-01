import { type ReactNode, useEffect, useRef, useState } from 'react'
import { Tooltip } from '@mantine/core'
import * as styles from './AuthoringCanvas.css'

type AuthoringCanvasTextProps = {
  text: string
  className?: string
  /** Where the whole text shows; two cut texts of one button take a side each. */
  position?: 'top' | 'bottom'
  /** Follows the text and is cut with it, such as the mark of a required field. */
  children?: ReactNode
}

/**
 * Text that ends in an ellipsis where it does not fit its line, or its lines where its class gives
 * it more than one: the same for every name, summary and title of the canvas. Cut text shows whole
 * on hover, on touch and on keyboard focus: its own
 * focus, or that of the button it is part of.
 */
export function AuthoringCanvasText({
  children,
  className,
  position,
  text
}: AuthoringCanvasTextProps) {
  const element = useRef<HTMLSpanElement>(null)
  const [isCut, setIsCut] = useState(false)
  const [holder, setHolder] = useState<HTMLButtonElement | null>(null)
  const [isHolderFocused, setIsHolderFocused] = useState(false)

  useEffect(() => {
    const span = element.current
    if (!span) return
    const observer = new ResizeObserver(() => {
      setIsCut(span.scrollWidth > span.clientWidth || span.scrollHeight > span.clientHeight)
      setHolder(span.closest('button'))
    })
    observer.observe(span)
    return () => observer.disconnect()
  }, [text])

  useEffect(() => {
    if (!holder || !isCut) return
    const onFocus = () => setIsHolderFocused(holder.matches(':focus-visible'))
    const onBlur = () => setIsHolderFocused(false)
    holder.addEventListener('focus', onFocus)
    holder.addEventListener('blur', onBlur)
    return () => {
      holder.removeEventListener('focus', onFocus)
      holder.removeEventListener('blur', onBlur)
      setIsHolderFocused(false)
    }
  }, [holder, isCut])

  return (
    <Tooltip
      label={text}
      position={position}
      disabled={!isCut}
      opened={isHolderFocused || undefined}
      events={{ hover: true, focus: true, touch: true }}
      multiline
      maw='20rem'
    >
      <span
        ref={element}
        className={className ? `${styles.cutText} ${className}` : styles.cutText}
        // Cut text outside a button takes the keyboard itself, so that it can be read whole.
        tabIndex={isCut && !holder ? 0 : undefined}
      >
        {text}
        {children}
      </span>
    </Tooltip>
  )
}

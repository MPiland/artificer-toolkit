import { Popover } from '@mantine/core'
import { IconHelpCircle } from '@tabler/icons-react'
import { type KeyboardEvent, type ReactNode, useRef, useState } from 'react'
import * as styles from './HelpIcon.css'

/**
 * Question-mark help affordance. The popover opens on mouse hover, click or tap, and keyboard
 * focus; it closes on Escape, outside click and mouse leave. `label` names the subject (for
 * example "Session zero"); the accessible name becomes "About <label>".
 */
export function HelpIcon({ children, label }: { children: ReactNode; label: string }) {
  const [hovered, setHovered] = useState(false)
  const [pinned, setPinned] = useState(false)
  const [focused, setFocused] = useState(false)
  const pointerDown = useRef(false)
  const hoverSuppressed = useRef(false)

  function close() {
    setHovered(false)
    setPinned(false)
    setFocused(false)
  }

  function handleKeyDown(event: KeyboardEvent) {
    if (event.key === 'Escape') close()
  }

  return (
    <Popover
      onChange={(opened) => {
        if (!opened) close()
      }}
      opened={hovered || pinned || focused}
      position='top-start'
      width={288}
      withArrow
      // Above the live table's drawers (400 to 410), which hold some of these triggers.
      zIndex={420}
    >
      <Popover.Target>
        <button
          aria-label={`About ${label}`}
          className={styles.trigger}
          onBlur={() => setFocused(false)}
          onClick={() => {
            pointerDown.current = false
            if (pinned) {
              close()
              hoverSuppressed.current = true
            } else {
              setPinned(true)
            }
          }}
          onFocus={() => {
            if (!pointerDown.current) setFocused(true)
          }}
          onKeyDown={handleKeyDown}
          onPointerDown={() => {
            pointerDown.current = true
          }}
          onPointerEnter={(event) => {
            if (event.pointerType === 'mouse' && !hoverSuppressed.current) setHovered(true)
          }}
          onPointerLeave={() => {
            hoverSuppressed.current = false
            setHovered(false)
          }}
          type='button'
        >
          <IconHelpCircle aria-hidden className={styles.icon} />
        </button>
      </Popover.Target>
      <Popover.Dropdown className={styles.dropdown} onKeyDown={handleKeyDown}>
        {children}
      </Popover.Dropdown>
    </Popover>
  )
}

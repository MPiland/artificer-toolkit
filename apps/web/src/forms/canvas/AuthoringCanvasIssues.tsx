import { Popover } from '@mantine/core'
import { ChevronDown } from 'lucide-react'
import * as styles from './AuthoringCanvas.css'

type AuthoringCanvasIssue = {
  key: string
  /** The box it is in, when one holds it. */
  place?: string
  text: string
  /** Brings it into view. Left out for an issue no box holds, which is only read here. */
  onShow?: () => void
}

/**
 * What still stands between the record and activation, counted in the bar and listed on request.
 * Every entry is here whether or not its box is on screen, and leads to its box when it has one.
 */
export function AuthoringCanvasIssues({
  count,
  failed,
  covers,
  issues,
  onToggle,
  opened
}: {
  count: number
  /** The list lies over what it leads to, as on a phone, so choosing an entry closes it. */
  covers?: boolean
  /** Activation was refused: the list says why, in the colour of a refusal. */
  failed: boolean
  /** Read only while the list is open. */
  issues: readonly AuthoringCanvasIssue[]
  onToggle: () => void
  opened: boolean
}) {
  if (count === 0) return <span className={styles.barProgress}>All required fields filled in</span>
  const title = failed
    ? `${count} ${count === 1 ? 'problem' : 'problems'} to fix`
    : `${count} ${count === 1 ? 'field' : 'fields'} still needed`

  return (
    <Popover
      opened={opened}
      position='bottom-start'
      closeOnClickOutside={false}
      closeOnEscape={false}
      trapFocus={false}
      withinPortal={false}
      shadow='none'
    >
      <Popover.Target>
        <button
          type='button'
          className={styles.barIssues}
          data-failed={failed}
          aria-expanded={opened}
          onClick={onToggle}
        >
          {title}
          <ChevronDown size={14} aria-hidden='true' data-open={opened} />
        </button>
      </Popover.Target>
      <Popover.Dropdown className={styles.issues} aria-label={title} role='region'>
        <ul className={styles.issueList}>
          {issues.map(({ key, onShow, place, text }) => {
            const line = (
              <>
                {place ? <span className={styles.issuePlace}>{place}</span> : null}
                <span>{text}</span>
              </>
            )
            return (
              <li key={key}>
                {onShow ? (
                  <button
                    type='button'
                    className={styles.issue}
                    onClick={() => {
                      onShow()
                      if (covers) onToggle()
                    }}
                  >
                    {line}
                  </button>
                ) : (
                  <p className={styles.issue}>{line}</p>
                )}
              </li>
            )
          })}
        </ul>
      </Popover.Dropdown>
    </Popover>
  )
}

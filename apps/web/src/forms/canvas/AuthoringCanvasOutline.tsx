import { useEffect, useRef } from 'react'
import { Button, Drawer, FocusTrap } from '@mantine/core'
import { ChevronDown } from 'lucide-react'
import { HelpIcon } from '#app/ui/primitives/HelpIcon'
import type { AuthoringCanvasNodeData } from './authoringCanvasNode.types'
import { AuthoringCanvasBoxBody } from './AuthoringCanvasBoxBody'
import { getCanvasPartIcon, ROOT_PART_ICON } from './canvasPartIcons'
import { AuthoringCanvasText } from './AuthoringCanvasText'
import * as styles from './AuthoringCanvas.css'

/**
 * Every level steps in from the one over it. Past the first few the step is smaller, so that a
 * deep part still stands apart and its name keeps room on a narrow screen.
 */
const WIDE_STEPS = 4
const WIDE_STEP_REM = 0.875
const NARROW_STEP_REM = 0.5

type OutlinePart = {
  key: string
  depth: number
  title: string
  /** What the row leading to the part says of it on the canvas. */
  summary?: string
  /** The box and what it holds. Without them the line is a row whose boxes are not under it. */
  id?: string
  data?: AuthoringCanvasNodeData
  /** Shows and hides what is under the line, in the state the canvas has it in. */
  caret?: { open: boolean; onToggle: () => void }
  onOpen: () => void
}

/**
 * The canvas on a phone: every part as one indented list, each opening a sheet that holds what its
 * box holds on the canvas.
 */
export function AuthoringCanvasOutline({
  label,
  onClose,
  onSheet,
  openId,
  parts,
  spot
}: {
  label: string
  onClose: () => void
  /** Told the sheet's element once it is drawn, and null when it goes. */
  onSheet: (sheet: HTMLElement | null) => void
  openId: string | undefined
  parts: readonly OutlinePart[]
  /** The part the list stands at once no sheet is open. */
  spot: string | undefined
}) {
  const open = parts.flatMap(({ data, id }) => (data && id === openId ? [{ data, id }] : []))[0]
  const iconOf = ({ isRoot, kind }: AuthoringCanvasNodeData) =>
    isRoot ? ROOT_PART_ICON : getCanvasPartIcon(kind)
  const OpenIcon = open && iconOf(open.data)
  const list = useRef<HTMLUListElement>(null)
  // A closed sheet leaves the reader at the part they were last sent to.
  useEffect(() => {
    if (openId === undefined && spot !== undefined)
      list.current?.querySelector<HTMLElement>(`[data-outline-part="${CSS.escape(spot)}"]`)?.focus()
  }, [openId, spot])

  return (
    <div className={styles.outline}>
      <ul ref={list} className={styles.outlineList} aria-label={label}>
        {parts.map(({ caret, data, depth, id, key, onOpen, summary, title }) => {
          const { Icon, tone } = data ? iconOf(data) : getCanvasPartIcon(undefined)
          return (
            <li
              key={key}
              style={{
                paddingInlineStart: `${Math.min(depth, WIDE_STEPS) * WIDE_STEP_REM + Math.max(depth - WIDE_STEPS, 0) * NARROW_STEP_REM}rem`
              }}
            >
              <div className={styles.outlineRow}>
                <button
                  type='button'
                  className={styles.outlinePart}
                  aria-haspopup='dialog'
                  data-outline-part={id}
                  onClick={onOpen}
                >
                  <Icon size={18} className={styles.partIcon} data-tone={tone} aria-hidden='true' />
                  <span className={styles.outlineText}>
                    <AuthoringCanvasText className={styles.nodeTitle} text={title} />
                    {data?.problem || summary ? (
                      <span className={styles.outlineSummary} data-problem={Boolean(data?.problem)}>
                        <AuthoringCanvasText
                          position='bottom'
                          text={data?.problem ?? summary ?? ''}
                        />
                      </span>
                    ) : null}
                  </span>
                </button>
                {caret ? (
                  <button
                    type='button'
                    className={styles.outlineCaret}
                    aria-expanded={caret.open}
                    aria-label={`${caret.open ? 'Hide' : 'Show'} what ${title} leads to`}
                    onClick={caret.onToggle}
                  >
                    <ChevronDown
                      size={18}
                      className={styles.chevron}
                      data-open={caret.open || undefined}
                      aria-hidden='true'
                    />
                  </button>
                ) : null}
              </div>
            </li>
          )
        })}
      </ul>
      <Drawer
        position='bottom'
        size='min(85dvh, 44rem)'
        opened={open !== undefined}
        returnFocus={false}
        onClose={onClose}
        closeButtonProps={{ 'aria-label': 'Close', size: 44 }}
        classNames={{ body: styles.sheet }}
        title={
          open && OpenIcon ? (
            <span className={styles.sheetTitle}>
              <OpenIcon.Icon
                size={18}
                className={styles.partIcon}
                data-tone={OpenIcon.tone}
                aria-hidden='true'
              />
              <AuthoringCanvasText className={styles.nodeTitle} text={open.data.title} />
              {open.data.description ? (
                <HelpIcon label={open.data.title}>{open.data.description}</HelpIcon>
              ) : null}
            </span>
          ) : null
        }
      >
        {open ? (
          <>
            <div className={styles.sheetBody} ref={onSheet}>
              {/* A sheet opens with nothing said: focus on the title's help would open it. */}
              <FocusTrap.InitialFocus />
              <div data-canvas-node={open.id}>
                <AuthoringCanvasBoxBody data={open.data} inFlow={false} />
              </div>
            </div>
            <div className={styles.sheetActions}>
              {open.data.onCopy ? (
                <>
                  <Button
                    type='button'
                    variant='default'
                    disabled={!open.data.onDuplicate}
                    onClick={open.data.onDuplicate}
                  >
                    Duplicate
                  </Button>
                  <Button type='button' variant='default' onClick={open.data.onCopy}>
                    Copy
                  </Button>
                </>
              ) : null}
              {open.data.onRemove ? (
                <Button type='button' variant='default' onClick={open.data.onRemove}>
                  Remove
                </Button>
              ) : null}
              <Button type='button' className={styles.sheetDone} onClick={onClose}>
                Done
              </Button>
            </div>
          </>
        ) : null}
      </Drawer>
    </div>
  )
}

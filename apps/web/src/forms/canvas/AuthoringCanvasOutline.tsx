import { useEffect, useRef } from 'react'
import { Button, Drawer } from '@mantine/core'
import { ChevronDown } from 'lucide-react'
import { HelpIcon } from '#app/ui/primitives/HelpIcon'
import type { AuthoringCanvasNodeData } from './authoringCanvasNode.types'
import { AuthoringCanvasBoxBody } from './AuthoringCanvasBoxBody'
import { getCanvasPartIcon, ROOT_PART_ICON } from './canvasPartIcons'
import * as styles from './AuthoringCanvas.css'

/** Deeper parts stay in line with these, so that their names keep room on a narrow screen. */
const MOST_INDENTS = 6

type OutlinePart = {
  id: string
  depth: number
  data: AuthoringCanvasNodeData
  /** What the row leading to the part says of it on the canvas. */
  summary?: string
}

/**
 * The canvas on a phone: every part as one indented list, each opening a sheet that holds what its
 * box holds on the canvas.
 */
export function AuthoringCanvasOutline({
  label,
  onClose,
  onOpen,
  onSheet,
  openId,
  parts,
  spot
}: {
  label: string
  onClose: () => void
  onOpen: (id: string) => void
  /** Told the sheet's element once it is drawn, and null when it goes. */
  onSheet: (sheet: HTMLElement | null) => void
  openId: string | undefined
  parts: readonly OutlinePart[]
  /** The part the list stands at once no sheet is open. */
  spot: string | undefined
}) {
  const open = parts.find((part) => part.id === openId)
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
        {parts.map(({ data, depth, id, summary }) => {
          const { Icon, tone } = iconOf(data)
          // One caret shows and hides everything the part's rows lead to.
          const branches = data.rows.filter((row) => row.onToggle)
          const isOpen = branches.some((row) => row.open)
          return (
            <li
              key={id}
              style={{ paddingInlineStart: `${Math.min(depth, MOST_INDENTS) * 0.875}rem` }}
            >
              <div className={styles.outlineRow}>
                <button
                  type='button'
                  className={styles.outlinePart}
                  aria-haspopup='dialog'
                  data-outline-part={id}
                  onClick={() => onOpen(id)}
                >
                  <Icon size={18} className={styles.partIcon} data-tone={tone} aria-hidden='true' />
                  <span className={styles.outlineText}>
                    <span className={styles.outlineTitle}>{data.title}</span>
                    {data.problem || summary ? (
                      <span className={styles.outlineSummary} data-problem={Boolean(data.problem)}>
                        {data.problem ?? summary}
                      </span>
                    ) : null}
                  </span>
                </button>
                {branches.length ? (
                  <button
                    type='button'
                    className={styles.outlineCaret}
                    aria-expanded={isOpen}
                    aria-label={`${isOpen ? 'Hide' : 'Show'} what ${data.title} leads to`}
                    onClick={() => {
                      for (const row of branches) if (Boolean(row.open) === isOpen) row.onToggle?.()
                    }}
                  >
                    <ChevronDown
                      size={18}
                      className={styles.chevron}
                      data-open={isOpen || undefined}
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
              {open.data.title}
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

import { Button, Drawer } from '@mantine/core'
import { ChevronRight } from 'lucide-react'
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
  parts
}: {
  label: string
  onClose: () => void
  onOpen: (id: string) => void
  /** Told the sheet's element once it is drawn, and null when it goes. */
  onSheet: (sheet: HTMLElement | null) => void
  openId: string | undefined
  parts: readonly OutlinePart[]
}) {
  const open = parts.find((part) => part.id === openId)
  const iconOf = ({ isRoot, kind }: AuthoringCanvasNodeData) =>
    isRoot ? ROOT_PART_ICON : getCanvasPartIcon(kind)
  const OpenIcon = open && iconOf(open.data)

  return (
    <div className={styles.outline}>
      <ul className={styles.outlineList} aria-label={label}>
        {parts.map(({ data, depth, id, summary }) => {
          const { Icon, tone } = iconOf(data)
          return (
            <li
              key={id}
              style={{ paddingInlineStart: `${Math.min(depth, MOST_INDENTS) * 0.875}rem` }}
            >
              <button
                type='button'
                className={styles.outlineRow}
                aria-haspopup='dialog'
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
                <ChevronRight size={18} className={styles.outlineChevron} aria-hidden='true' />
              </button>
            </li>
          )
        })}
      </ul>
      <Drawer
        position='bottom'
        size='min(85dvh, 44rem)'
        opened={open !== undefined}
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

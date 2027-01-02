import type { Ref } from 'react'
import { ActionIcon, Menu } from '@mantine/core'
import { Copy, CopyPlus, Ellipsis, Trash2 } from 'lucide-react'
import { HelpIcon } from '#app/ui/primitives/HelpIcon'
import type { AuthoringCanvasNodeData } from './authoringCanvasNode.types'
import { getCanvasPartIcon, ROOT_PART_ICON } from './canvasPartIcons'
import { AuthoringCanvasText } from './AuthoringCanvasText'
import * as styles from './AuthoringCanvas.css'

/**
 * The first line of a box, the same on the canvas and on a phone's screen: what kind it is, its
 * name and help, and what is done to the box as a whole.
 */
export function AuthoringCanvasBoxHeader({
  data,
  titleRef
}: {
  data: AuthoringCanvasNodeData
  /** Given where the title takes the focus as its box is reached. */
  titleRef?: Ref<HTMLHeadingElement>
}) {
  const { description, kindUnlisted, onCopy, onDuplicate, onRemove, title } = data
  const { Icon, tone } = data.isRoot ? ROOT_PART_ICON : getCanvasPartIcon(data.kind)

  return (
    <div className={styles.nodeHeader}>
      <Icon size={18} className={styles.partIcon} data-tone={tone} aria-hidden='true' />
      <div className={styles.titleCell}>
        <h2
          ref={titleRef}
          className={`${styles.nodeTitle} ${styles.screenTitle}`}
          tabIndex={titleRef ? -1 : undefined}
        >
          <AuthoringCanvasText className={styles.twoLines} text={title} />
        </h2>
        {description ? <HelpIcon label={title}>{description}</HelpIcon> : null}
      </div>
      {kindUnlisted ? <span className={styles.warningBadge}>Not offered here</span> : null}
      {onCopy ? (
        <Menu position='bottom-end' withinPortal>
          <Menu.Target>
            <ActionIcon
              type='button'
              variant='subtle'
              color='gray'
              className={`${styles.removeAction} nopan`}
              aria-label={`More for ${title}`}
            >
              <Ellipsis size={16} aria-hidden='true' />
            </ActionIcon>
          </Menu.Target>
          <Menu.Dropdown className='nopan'>
            <Menu.Item
              leftSection={<CopyPlus size={16} aria-hidden='true' />}
              rightSection={<kbd className={styles.menuKeys}>Ctrl+D</kbd>}
              disabled={!onDuplicate}
              onClick={onDuplicate}
            >
              Duplicate
            </Menu.Item>
            <Menu.Item
              leftSection={<Copy size={16} aria-hidden='true' />}
              rightSection={<kbd className={styles.menuKeys}>Ctrl+C</kbd>}
              onClick={onCopy}
            >
              Copy
            </Menu.Item>
          </Menu.Dropdown>
        </Menu>
      ) : null}
      {onRemove ? (
        <ActionIcon
          type='button'
          variant='subtle'
          color='gray'
          className={`${styles.removeAction} nopan`}
          aria-label={`Remove ${title}`}
          onClick={onRemove}
        >
          <Trash2 size={16} aria-hidden='true' />
        </ActionIcon>
      ) : null}
    </div>
  )
}

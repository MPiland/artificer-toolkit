import { HelpIcon } from '#app/ui/primitives/HelpIcon'
import { memo, useEffect } from 'react'
import { Handle, Position, useUpdateNodeInternals, type NodeProps } from '@xyflow/react'
import { ActionIcon, Menu } from '@mantine/core'
import { Copy, CopyPlus, Ellipsis, Trash2 } from 'lucide-react'
import type { AuthoringCanvasFlowNode } from './authoringCanvasNode.types'
import { AuthoringCanvasBoxBody } from './AuthoringCanvasBoxBody'
import { getCanvasPartIcon, ROOT_PART_ICON } from './canvasPartIcons'
import { AuthoringCanvasText } from './AuthoringCanvasText'
import * as styles from './AuthoringCanvas.css'

/** Drawn again only when its own contents, or whether it is the selected one, change. */
export const AuthoringCanvasNode = memo(function AuthoringCanvasNode({
  data,
  id,
  selected
}: NodeProps<AuthoringCanvasFlowNode>) {
  const { description, isDetail, kindUnlisted, onCopy, onDuplicate, onRemove, parentTitle, rows } =
    data
  const { title } = data
  const { Icon, tone } = data.isRoot ? ROOT_PART_ICON : getCanvasPartIcon(data.kind)

  // Lines start at the rows' connectors, which React Flow only measures again when asked.
  const updateNodeInternals = useUpdateNodeInternals()
  const rowIds = rows.map((row) => `${row.id} ${row.place?.itemId ?? ''}`).join(' ')
  useEffect(() => updateNodeInternals(id), [id, rowIds, updateNodeInternals])

  return (
    <div
      className={styles.node}
      role='group'
      aria-label={
        parentTitle === undefined
          ? title
          : `${title}, ${isDetail ? 'detail of' : 'under'} ${parentTitle}`
      }
      data-canvas-node={id}
      data-selected={selected || undefined}
      tabIndex={-1}
      onFocusCapture={data.onSelect}
    >
      <Handle
        className={`${styles.handle} ${styles.entryHandle}`}
        type='target'
        position={Position.Left}
        isConnectable={false}
      />
      <div className={styles.nodeHeader}>
        <Icon size={18} className={styles.partIcon} data-tone={tone} aria-hidden='true' />
        <div className={styles.titleCell}>
          <h2 className={styles.nodeTitle}>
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
      <AuthoringCanvasBoxBody data={data} inFlow />
    </div>
  )
})

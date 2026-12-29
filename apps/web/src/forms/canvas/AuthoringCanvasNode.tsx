import { Handle, Position, type NodeProps } from '@xyflow/react'
import { ActionIcon } from '@mantine/core'
import { Trash2 } from 'lucide-react'
import type { AuthoringCanvasFlowNode } from './authoringCanvasNode.types'
import { getCanvasPartIcon, ROOT_PART_ICON } from './canvasPartIcons'
import * as styles from './AuthoringCanvas.css'

export function AuthoringCanvasNode({ data, id }: NodeProps<AuthoringCanvasFlowNode>) {
  const { kindUnlisted, missingCount, onRemove, parentTitle, title } = data
  const { Icon, tone } = data.isRoot ? ROOT_PART_ICON : getCanvasPartIcon(data.kind)

  return (
    <div
      className={styles.node}
      role='group'
      aria-label={parentTitle === undefined ? title : `${title}, under ${parentTitle}`}
      data-canvas-node={id}
      data-selected={data.isSelected || undefined}
      tabIndex={-1}
      onFocusCapture={data.onSelect}
    >
      <Handle
        className={styles.handle}
        type='target'
        position={Position.Left}
        isConnectable={false}
      />
      <div className={styles.nodeHeader}>
        <Icon size={18} className={styles.partIcon} data-tone={tone} aria-hidden='true' />
        <h2 className={styles.nodeTitle}>{title}</h2>
        {kindUnlisted ? <span className={styles.missingBadge}>Not offered here</span> : null}
        {missingCount ? (
          <span className={styles.missingBadge}>{`${missingCount} required`}</span>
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
      <div className={`${styles.nodeBody} nopan`}>{data.fields}</div>
      {data.addMenu}
      <Handle
        className={styles.handle}
        type='source'
        position={Position.Right}
        isConnectable={false}
      />
    </div>
  )
}

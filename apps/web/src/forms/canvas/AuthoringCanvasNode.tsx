import { Handle, Position, type NodeProps } from '@xyflow/react'
import { ActionIcon } from '@mantine/core'
import { Plus, Trash2 } from 'lucide-react'
import type { AuthoringCanvasFlowNode } from './authoringCanvasNode.types'
import { getCanvasPartIcon, ROOT_PART_ICON } from './canvasPartIcons'
import * as styles from './AuthoringCanvas.css'

export function AuthoringCanvasNode({ data, id }: NodeProps<AuthoringCanvasFlowNode>) {
  const { emptyAdd, isDetail, kindUnlisted, onRemove, parentTitle, title } = data
  const { Icon, tone } = data.isRoot ? ROOT_PART_ICON : getCanvasPartIcon(data.kind)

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
      data-selected={data.isSelected || undefined}
      data-detail={isDetail || undefined}
      tabIndex={-1}
      onFocusCapture={data.onSelect}
    >
      <Handle
        className={styles.handle}
        type='target'
        position={Position.Left}
        isConnectable={false}
      />
      <Handle
        className={styles.handle}
        type='target'
        id='detail'
        position={Position.Top}
        isConnectable={false}
      />
      <div className={styles.nodeHeader}>
        <Icon size={18} className={styles.partIcon} data-tone={tone} aria-hidden='true' />
        <h2 className={styles.nodeTitle}>{title}</h2>
        {kindUnlisted ? <span className={styles.warningBadge}>Not offered here</span> : null}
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
      <div className={`${styles.nodeBody} nopan`}>
        {data.fields}
        {emptyAdd ? (
          <button
            type='button'
            className={styles.emptyAdd}
            data-missing={emptyAdd.missing}
            disabled={emptyAdd.disabled}
            onClick={emptyAdd.onOpen}
          >
            <Plus size={16} aria-hidden='true' />
            {emptyAdd.label}{' '}
            {emptyAdd.missing ? (
              <span className={styles.emptyAddStatus}>
                {emptyAdd.missing === 'failed' ? 'Required' : 'To fill in'}
              </span>
            ) : null}
          </button>
        ) : null}
      </div>
      {data.addMenu}
      <Handle
        className={styles.handle}
        type='source'
        position={Position.Right}
        isConnectable={false}
      />
      <Handle
        className={styles.handle}
        type='source'
        id='detail'
        position={Position.Bottom}
        isConnectable={false}
      />
    </div>
  )
}

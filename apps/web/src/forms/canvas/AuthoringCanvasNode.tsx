import { HelpIcon } from '#app/ui/primitives/HelpIcon'
import { useEffect } from 'react'
import { Handle, Position, useUpdateNodeInternals, type NodeProps } from '@xyflow/react'
import { ActionIcon } from '@mantine/core'
import { Trash2 } from 'lucide-react'
import { RequiredNote } from '../rendering/RequiredNote'
import type { AuthoringCanvasFlowNode } from './authoringCanvasNode.types'
import { getCanvasPartIcon, ROOT_PART_ICON } from './canvasPartIcons'
import * as styles from './AuthoringCanvas.css'

export function AuthoringCanvasNode({ data, id }: NodeProps<AuthoringCanvasFlowNode>) {
  const { description, isDetail, kindUnlisted, onRemove, parentTitle, rows, title } = data
  const { Icon, tone } = data.isRoot ? ROOT_PART_ICON : getCanvasPartIcon(data.kind)

  // Lines start at the rows' connectors, which React Flow only measures again when asked.
  const updateNodeInternals = useUpdateNodeInternals()
  const rowIds = rows.map((row) => row.id).join(' ')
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
      data-selected={data.isSelected || undefined}
      data-detail={isDetail || undefined}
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
          <h2 className={styles.nodeTitle}>{title}</h2>
          {description ? <HelpIcon label={title}>{description}</HelpIcon> : null}
        </div>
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
      <div className={`${styles.nodeBody} nopan`}>{data.fields}</div>
      {rows.length ? (
        <ul className={`${styles.ports} nopan`} data-missing={data.missingResult}>
          {rows.map((row) => (
            <li
              key={row.id}
              className={styles.port}
              data-missing={row.missing}
              data-row-fields={row.fieldNames.join(' ')}
            >
              <span className={styles.portLabel}>{row.label}</span>
              {row.description ? <HelpIcon label={row.label}>{row.description}</HelpIcon> : null}
              {row.unlisted ? <span className={styles.warningBadge}>Not offered here</span> : null}
              {row.missing ? (
                <RequiredNote failed={row.missing === 'failed'} label={row.label} />
              ) : null}
              {row.control}
              <Handle
                className={styles.handle}
                type='source'
                id={row.id}
                position={Position.Right}
                isConnectable={false}
              />
            </li>
          ))}
          {data.missingResult ? (
            <li>
              <RequiredNote
                failed={data.missingResult === 'failed'}
                label='At least one result'
                needed='Required: at least one result'
              />
            </li>
          ) : null}
        </ul>
      ) : null}
    </div>
  )
}

import { memo, useEffect } from 'react'
import { Handle, Position, useUpdateNodeInternals, type NodeProps } from '@xyflow/react'
import type { AuthoringCanvasFlowNode } from './authoringCanvasNode.types'
import { AuthoringCanvasBoxBody } from './AuthoringCanvasBoxBody'
import { AuthoringCanvasBoxHeader } from './AuthoringCanvasBoxHeader'
import * as styles from './AuthoringCanvas.css'

/** Drawn again only when its own contents, or whether it is the selected one, change. */
export const AuthoringCanvasNode = memo(function AuthoringCanvasNode({
  data,
  id,
  selected
}: NodeProps<AuthoringCanvasFlowNode>) {
  const { isDetail, parentTitle, rows, title } = data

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
      <AuthoringCanvasBoxHeader data={data} />
      <AuthoringCanvasBoxBody data={data} inFlow />
    </div>
  )
})

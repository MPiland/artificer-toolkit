import { useEffect, useRef } from 'react'
import { Handle, Position, type NodeProps } from '@xyflow/react'
import { Plus } from 'lucide-react'
import type { AuthoringCanvasFlowNode } from './authoringCanvasNode.types'
import * as styles from './AuthoringCanvas.css'

export function AuthoringCanvasNode({ id, data }: NodeProps<AuthoringCanvasFlowNode>) {
  const { focusTarget, isSelected, kindLabel, onAttach, onSelect, placing, title } = data
  const selectRef = useRef<HTMLButtonElement>(null)
  const attachRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (focusTarget) (focusTarget === 'attach' ? attachRef : selectRef).current?.focus()
  }, [focusTarget])

  return (
    <div
      className={styles.node}
      data-selected={isSelected || undefined}
      data-drop={placing ? (placing.accepts ? 'target' : 'refused') : undefined}
      // A node that does not accept the part never cancels dragover, so the browser refuses it.
      onDragOver={placing?.accepts ? (event) => event.preventDefault() : undefined}
      onDrop={(event) => {
        event.preventDefault()
        onAttach(id)
      }}
    >
      <Handle
        className={styles.handle}
        type='target'
        position={Position.Left}
        isConnectable={false}
      />
      <button
        ref={selectRef}
        type='button'
        className={`${styles.nodeButton} nopan`}
        aria-pressed={isSelected}
        onClick={() => onSelect(id)}
      >
        <span className={styles.nodeTitle}>{title}</span>
        {kindLabel === title ? null : <span className={styles.nodeKind}>{kindLabel}</span>}
      </button>
      {placing?.accepts ? (
        <button
          ref={attachRef}
          type='button'
          className={`${styles.attach} nopan`}
          aria-label={`Add ${placing.label} to ${title}`}
          onClick={() => onAttach(id)}
        >
          <Plus size={14} aria-hidden='true' />
          Add here
        </button>
      ) : null}
      <Handle
        className={styles.handle}
        type='source'
        position={Position.Right}
        isConnectable={false}
      />
    </div>
  )
}

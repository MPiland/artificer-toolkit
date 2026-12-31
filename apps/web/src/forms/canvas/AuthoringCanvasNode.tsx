import { HelpIcon } from '#app/ui/primitives/HelpIcon'
import { useEffect } from 'react'
import { Handle, Position, useUpdateNodeInternals, type NodeProps } from '@xyflow/react'
import { ActionIcon } from '@mantine/core'
import { ChevronRight, Trash2 } from 'lucide-react'
import {
  ManualCollectionOrderingProvider,
  ManualCollectionOrderingRow
} from '../rendering/ManualCollectionOrdering'
import { RequiredNote } from '../rendering/RequiredNote'
import type { AuthoringCanvasFlowNode } from './authoringCanvasNode.types'
import { getCanvasPartIcon, ROOT_PART_ICON } from './canvasPartIcons'
import * as styles from './AuthoringCanvas.css'

export function AuthoringCanvasNode({ data, id }: NodeProps<AuthoringCanvasFlowNode>) {
  const { description, isDetail, kindUnlisted, onRemove, parentTitle, rows, title } = data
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
      {data.problem ? <p className={styles.nodeProblem}>{data.problem}</p> : null}
      <div className={`${styles.nodeBody} nopan`}>{data.fields}</div>
      {segmentRows(rows).map((segment, segmentIndex, segments) => {
        const list = (
          <ul className={`${styles.ports} nopan`} data-missing={data.missingResult}>
            {segment.rows.map((row) => {
              const named = (
                <>
                  <span className={styles.portLabel}>{row.label}</span>
                  {row.description ? (
                    <HelpIcon label={row.label}>{row.description}</HelpIcon>
                  ) : null}
                  {row.value ? <span className={styles.portValue}>{row.value}</span> : null}
                </>
              )
              const content = (
                <>
                  {row.onToggle ? (
                    <button
                      type='button'
                      className={styles.rowToggle}
                      aria-expanded={row.open}
                      onClick={row.onToggle}
                    >
                      <ChevronRight
                        size={16}
                        className={styles.chevron}
                        data-open={row.open || undefined}
                        aria-hidden='true'
                      />
                      {named}
                    </button>
                  ) : (
                    named
                  )}
                  {row.unlisted ? (
                    <span className={styles.warningBadge}>Not offered here</span>
                  ) : null}
                  {row.missing ? (
                    <RequiredNote failed={row.missing === 'failed'} label={row.label} />
                  ) : null}
                  {row.control}
                  {row.onRemove ? (
                    <ActionIcon
                      type='button'
                      variant='subtle'
                      color='gray'
                      aria-label={`Remove ${[row.label, row.value].filter(Boolean).join(', ')}`}
                      onClick={row.onRemove}
                    >
                      <Trash2 size={16} aria-hidden='true' />
                    </ActionIcon>
                  ) : null}
                </>
              )
              return (
                <li
                  key={row.place?.itemId ?? row.id}
                  className={styles.port}
                  data-arranged={segment.arranged || undefined}
                  data-entry={row.onToggle ? true : undefined}
                  data-missing={row.missing}
                  data-row-fields={row.fieldNames.join(' ')}
                >
                  {segment.arranged && row.place ? (
                    <ManualCollectionOrderingRow
                      disabled={!data.onMoveRow}
                      id={row.place.itemId}
                      index={row.place.index}
                      label={row.label}
                    >
                      <div className={styles.arrangedRow}>{content}</div>
                    </ManualCollectionOrderingRow>
                  ) : (
                    content
                  )}
                  <Handle
                    className={styles.handle}
                    type='source'
                    id={row.id}
                    position={Position.Right}
                    isConnectable={false}
                  />
                </li>
              )
            })}
            {data.missingResult && segmentIndex === segments.length - 1 ? (
              <li>
                <RequiredNote
                  failed={data.missingResult === 'failed'}
                  label='At least one result'
                  needed='Required: at least one result'
                />
              </li>
            ) : null}
          </ul>
        )
        return (
          <ManualCollectionOrderingProvider
            key={segment.key}
            disabled={!data.onMoveRow}
            enabled={segment.arranged}
            items={segment.rows.map((row) => ({
              id: row.place?.itemId ?? row.id,
              label: row.label
            }))}
            onMove={(fromIndex, toIndex) => {
              const place = segment.rows[fromIndex]?.place
              if (place) data.onMoveRow?.(place, toIndex)
            }}
          >
            {list}
          </ManualCollectionOrderingProvider>
        )
      })}
    </div>
  )
}

type Row = AuthoringCanvasFlowNode['data']['rows'][number]

/** A box's rows in runs, one for each list the author can drag and one for the rows between. */
function segmentRows(rows: readonly Row[]) {
  const segments: { key: string; arranged: boolean; rows: Row[] }[] = []
  for (const row of rows) {
    const key = row.place?.list ?? `fixed:${row.id}`
    const last = segments.at(-1)
    if (last && (row.place ? last.key === key : !last.rows[0]?.place)) last.rows.push(row)
    else segments.push({ key, arranged: false, rows: [row] })
  }
  // One row has nowhere to be dragged to.
  for (const segment of segments)
    segment.arranged = Boolean(segment.rows[0]?.place) && segment.rows.length > 1
  return segments
}

import { Handle, Position } from '@xyflow/react'
import {
  ManualCollectionOrderingProvider,
  ManualCollectionOrderingRow
} from '../rendering/ManualCollectionOrdering'
import { RequiredNote } from '../rendering/RequiredNote'
import type { AuthoringCanvasNodeData } from './authoringCanvasNode.types'
import { AuthoringCanvasRow } from './AuthoringCanvasRow'
import * as styles from './AuthoringCanvas.css'

/**
 * What a box holds under its title: its fields, then its rows. Drawn on the canvas with the
 * connectors its lines start at, and on a phone sheet without them, where every part is listed and
 * a row has no boxes to show or hide.
 */
export function AuthoringCanvasBoxBody({
  data,
  inFlow
}: {
  data: AuthoringCanvasNodeData
  inFlow: boolean
}) {
  return (
    <>
      {data.problem ? <p className={styles.nodeProblem}>{data.problem}</p> : null}
      <div className={`${styles.nodeBody} nopan`}>{data.fields}</div>
      {segmentRows(data.rows).map((segment, segmentIndex, segments) => {
        const list = (
          <ul className={`${styles.ports} nopan`} data-missing={data.missingResult}>
            {segment.rows.map((row) => {
              const line = row.plain ? (
                row.control
              ) : (
                <AuthoringCanvasRow
                  label={row.label}
                  help={row.description}
                  summary={row.value}
                  missing={row.missing}
                  removeLabel={[row.label, row.value].filter(Boolean).join(', ')}
                  onRemove={row.onRemove}
                  jump={inFlow ? undefined : row.onJump}
                  branch={
                    inFlow && row.onToggle
                      ? { open: Boolean(row.open), onToggle: row.onToggle }
                      : undefined
                  }
                  add={row.control}
                >
                  {row.unlisted ? (
                    <span className={styles.warningBadge}>Not offered here</span>
                  ) : null}
                </AuthoringCanvasRow>
              )
              return (
                <li
                  key={row.place?.itemId ?? row.id}
                  className={styles.port}
                  data-row-fields={row.fieldNames.join(' ')}
                >
                  {row.join ? <p className={styles.joinRule}>{row.join}</p> : null}
                  {segment.arranged && row.place ? (
                    <ManualCollectionOrderingRow
                      disabled={!data.onMoveRow}
                      id={row.place.itemId}
                      index={row.place.index}
                      inListItem
                      label={row.label}
                    >
                      {line}
                    </ManualCollectionOrderingRow>
                  ) : (
                    line
                  )}
                  {inFlow && !row.plain ? (
                    <Handle
                      className={styles.handle}
                      type='source'
                      id={row.id}
                      position={Position.Right}
                      isConnectable={false}
                    />
                  ) : null}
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
    </>
  )
}

type Row = AuthoringCanvasNodeData['rows'][number]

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

import type { ReactNode } from 'react'
import { ActionIcon } from '@mantine/core'
import { Trash2 } from 'lucide-react'
import type { NodeRuntimeArrayGroupNodeDto } from '@artificer-toolkit/schema/api/nodeRuntime'
import { useNodeRuntimeResolve } from '#app/data/nodeRuntime/queries'
import { HelpIcon } from '#app/ui/primitives/HelpIcon'
import { withForm } from '../app-form/AppForm'
import {
  getAuthoringFieldValue,
  toAuthoringFieldName,
  toTypedAuthoringFieldName
} from '../utils/pathUtils'
import { isRecord } from '../utils/valueGuards'
import { createDefaultAuthoringArrayItem } from './authoringNodeDefaults'
import * as styles from './CollectionField.css'
import { useAuthoringRendererScope } from './FormRenderer.context'
import { createResolvedInputField } from './ResolvedInputField.factory'
import { AddRowButton } from './AddRowButton'
import { AuthoringResolutionAlert } from './AuthoringResolutionAlert'
import { listNodes, shortRowColumns } from './shortRows'

type ResolvedShortRowsProps = {
  /** Drawn instead when the items hold more than a line can. */
  fallback: ReactNode
  fieldPrefix: string
  itemLabel: string
  node: NodeRuntimeArrayGroupNodeDto
  onAdd?: () => void
  onRemove?: (index: number, label: string) => void
  rows: readonly unknown[]
  systemId: string
}

export function createResolvedShortRows<TValues extends object>(defaultValues: TValues) {
  const ResolvedInputField = createResolvedInputField(defaultValues)

  return withForm({
    defaultValues,
    props: {} as ResolvedShortRowsProps,
    render: function ResolvedShortRows({
      fallback,
      fieldPrefix,
      form,
      itemLabel,
      node,
      onAdd,
      onRemove,
      rows,
      systemId
    }) {
      const { childAncestors, model, readOnly, values } = useAuthoringRendererScope()
      // A blank item says which columns there are, so the header stands before the first row.
      const blank = useNodeRuntimeResolve({
        mapId: node.childMapId,
        systemId,
        values: { ...createDefaultAuthoringArrayItem(node, 0), id: undefined },
        parentValues: values,
        ancestors: [values, ...(childAncestors ?? [])]
      })
      // Until the columns are known the items keep their own layout: what is stored is never hidden.
      if (!blank.data) {
        if (!blank.isError) return rows.length ? fallback : null
        return (
          <>
            <AuthoringResolutionAlert
              isRetrying={blank.isFetching}
              onRetry={() => void blank.refetch()}
            />
            {fallback}
          </>
        )
      }
      const columns = shortRowColumns(blank.data)
      if (!columns) return fallback

      const keyColumn = columns.find((column) => column.node.type === 'NUMBER')
      const { keyLabelFrom } = node.authoring.collection
      const naming = model
        ? listNodes(model).find((sibling) => sibling.path.join('.') === keyLabelFrom)
        : undefined
      const keyHeader =
        naming && 'options' in naming
          ? naming.options.find(
              (option) => option.value === getAuthoringFieldValue(values, keyLabelFrom ?? '')
            )?.label
          : undefined
      const template = { gridTemplateColumns: `repeat(${columns.length}, minmax(0, 1fr)) 1.75rem` }
      const item = itemLabel.toLocaleLowerCase()

      return (
        <div className={styles.shortRows}>
          <div className={styles.shortRowHeader} style={template}>
            {columns.map((column) => (
              <span key={column.path.join('.')} className={styles.shortRowTitle}>
                {/* Each control is named for its column; only the help is read here. */}
                <span aria-hidden='true'>
                  {(column === keyColumn && keyHeader) || column.node.label}
                  {column.node.required ? ' *' : null}
                </span>
                {column.node.description ? (
                  <HelpIcon label={column.node.label}>{column.node.description}</HelpIcon>
                ) : null}
              </span>
            ))}
          </div>
          {rows.map((row, index) => {
            const rowPrefix = `${fieldPrefix}[${index}]`
            const key = keyColumn
              ? getAuthoringFieldValue({ row }, toAuthoringFieldName('row', keyColumn.path))
              : undefined
            // Named by what the row itself says, never by where it happens to sit.
            const rowName =
              keyColumn && typeof key === 'number'
                ? `${keyColumn.node.label.toLocaleLowerCase()} ${key}`
                : ''

            return (
              <div
                key={isRecord(row) && typeof row.id === 'string' ? row.id : index}
                className={styles.shortRow}
                style={template}
              >
                {columns.map((column) => (
                  <ResolvedInputField
                    key={column.path.join('.')}
                    columnName={
                      column === keyColumn || !rowName
                        ? column.node.label
                        : `${column.node.label}, ${rowName}`
                    }
                    fieldName={toTypedAuthoringFieldName<TValues>(rowPrefix, column.path)}
                    form={form}
                    node={column.node}
                    readOnly={Boolean(readOnly)}
                  />
                ))}
                {onRemove ? (
                  <ActionIcon
                    type='button'
                    variant='subtle'
                    color='gray'
                    className={styles.shortRowRemove}
                    aria-label={`Remove ${rowName || item}`}
                    onClick={() =>
                      onRemove(
                        index,
                        rowName.replace(/^./, (first) => first.toLocaleUpperCase())
                      )
                    }
                  >
                    <Trash2 size={15} aria-hidden='true' />
                  </ActionIcon>
                ) : null}
              </div>
            )
          })}
          {onAdd ? (
            <AddRowButton
              item={item}
              onClick={(event) => {
                const table = event.currentTarget.parentElement
                const first = columns[0]
                const name =
                  first && toAuthoringFieldName(`${fieldPrefix}[${rows.length}]`, first.path)
                onAdd()
                window.setTimeout(
                  () => table?.querySelector<HTMLElement>(`[name="${name}"]`)?.focus(),
                  0
                )
              }}
            />
          ) : null}
        </div>
      )
    }
  })
}

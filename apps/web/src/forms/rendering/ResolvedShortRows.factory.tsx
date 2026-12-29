import type { ReactNode } from 'react'
import { ActionIcon, Button } from '@mantine/core'
import { Plus, Trash2 } from 'lucide-react'
import type { DeepKeys } from '@tanstack/react-form'
import type { NodeRuntimeArrayGroupNodeDto } from '@artificer-toolkit/schema/api/nodeRuntime'
import { useNodeRuntimeResolve } from '#app/data/nodeRuntime/queries'
import { withForm } from '../app-form/AppForm'
import { getAuthoringFieldValue, toAuthoringFieldName } from '../utils/pathUtils'
import { createDefaultAuthoringArrayItem } from './authoringNodeDefaults'
import * as styles from './CollectionField.css'
import { useAuthoringRendererScope } from './FormRenderer.context'
import { createResolvedInputField } from './ResolvedInputField.factory'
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
      if (!blank.data) return null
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
          <div className={styles.shortRowHeader} style={template} aria-hidden='true'>
            {columns.map((column) => (
              <span key={column.path.join('.')}>
                {(column === keyColumn && keyHeader) || column.node.label}
                {column.node.required ? ' *' : null}
              </span>
            ))}
          </div>
          {rows.map((row, index) => {
            const rowPrefix = `${fieldPrefix}[${index}]`
            const key = keyColumn
              ? getAuthoringFieldValue(
                  { row },
                  toAuthoringFieldName('row', keyColumn.path as (string | number)[])
                )
              : undefined
            // Named by what the row itself says, never by where it happens to sit.
            const rowName =
              keyColumn && typeof key === 'number'
                ? `${keyColumn.node.label.toLocaleLowerCase()} ${key}`
                : ''

            return (
              <div
                key={(row as { id?: string } | undefined)?.id ?? index}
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
                    fieldName={toAuthoringFieldName(rowPrefix, column.path) as DeepKeys<TValues>}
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
            <Button
              type='button'
              variant='default'
              fullWidth
              aria-label={`Add ${item}`}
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
            >
              <Plus size={16} aria-hidden='true' />
            </Button>
          ) : null}
        </div>
      )
    }
  })
}

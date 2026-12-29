import { useContext } from 'react'
import { Button } from '@mantine/core'
import { ChevronDown, Plus, Trash2 } from 'lucide-react'
import type { NodeRuntimeNodeDto } from '@artificer-toolkit/schema/api/nodeRuntime'
import { withForm } from '../app-form/AppForm'
import { createDefaultAuthoringObjectItem } from '../rendering/authoringNodeDefaults'
import { canRemoveObjectGroup } from '../rendering/collectionPresentation'
import { FormRenderer } from '../rendering/FormRenderer'
import { MissingFieldMarking } from '../rendering/missingFieldMarking'
import type { StructuralChangeGuard } from '../rendering/useStructuralChangeGuard'
import type { MissingRequiredField } from '../validation/authoringProgress'
import { AuthoringCanvasChoiceRow } from './AuthoringCanvasChoiceRow'
import {
  isMergedPart,
  isSameOrInside,
  type CanvasBlock,
  type CanvasField,
  type CanvasForm,
  type CanvasNode
} from './authoringCanvasGraph'
import { summarizeAuthoringValue } from './summarizeAuthoringValue'
import * as styles from './AuthoringCanvas.css'

type FormValues = Record<string, unknown>

type AuthoringCanvasFieldsProps = {
  /** Fields edited here stay on the node, so clearing a value does not take its control away. */
  editedFieldNames: ReadonlySet<string>
  /** Grouped fields open for editing, by form field name. */
  expanded: ReadonlySet<string>
  guard: StructuralChangeGuard
  missing: readonly MissingRequiredField[]
  node: CanvasNode
  onRemove: (removal: { fieldName: string; label: string }) => void
  onToggle: (key: string) => void
  showsAll: boolean
  onToggleAll: () => void
  systemId: string
}

const Fields = FormRenderer<FormValues>({ defaultValues: {} })

/** A node's own fields, using the Advanced form's controls: values first, the rest on demand. */
export const AuthoringCanvasFields = withForm({
  defaultValues: {} as FormValues,
  props: {} as AuthoringCanvasFieldsProps,
  render: function AuthoringCanvasFields({
    editedFieldNames,
    expanded,
    form,
    guard,
    missing,
    node,
    onRemove,
    onToggle,
    onToggleAll,
    showsAll,
    systemId
  }) {
    const canvasForm: CanvasForm = form
    const failedNames = useContext(MissingFieldMarking)

    if (node.blocks.length === 0) {
      return (
        <p className={styles.nodeStatus} role='status'>
          Loading fields…
        </p>
      )
    }

    const isOnNode = (field: CanvasField) =>
      node.isDetail ||
      expanded.has(field.fieldName) ||
      editedFieldNames.has(field.fieldName) ||
      (field.isQuiet
        ? field.node.required && !field.hasContent
        : field.node.required || field.hasContent || isMergedPart(field.node))
    const hiddenCount = node.blocks
      .flatMap((block) => block.fields)
      .filter((field) => !isOnNode(field)).length

    // Only these nodes, under one section of their own: the canvas draws the headings itself.
    const renderFields = (block: CanvasBlock, label: string, nodes: NodeRuntimeNodeDto[]) => {
      const id = `${block.fieldPathPrefix ?? 'root'}:${label}`
      return (
        <div className={styles.fields}>
          <Fields
            form={form}
            mapId={block.scope.mapId}
            model={{
              ...block.scope,
              steps: [{ id, label, order: 0, sections: [{ id, label, order: 0, nodes }] }]
            }}
            fieldPathPrefix={block.fieldPathPrefix}
            parentValues={block.context.parentValues}
            ancestors={block.context.ancestors}
            renderAllSteps
            resolveModel={false}
            systemId={systemId}
            structuralChangeGuard={guard}
            updateAuthoringState={false}
          />
        </div>
      )
    }

    return (
      <>
        {node.blocks.map((block) => {
          const fields = block.fields.filter((field) => showsAll || isOnNode(field))
          // A detail exists to edit its groups, so they are open on it rather than on demand.
          const onDemand = (field: CanvasField) => !node.isDetail && opensOnDemand(field.node)
          const inputs = fields.filter((field) => !field.opensDetail && !onDemand(field))
          const { removal } = block

          return (
            <div key={block.fieldPathPrefix ?? ''} className={styles.block}>
              {fields
                .filter((field) => field.opensDetail)
                .map((field) => (
                  <AuthoringCanvasChoiceRow
                    key={field.fieldName}
                    disabled={guard.blocked}
                    field={field}
                    onChoose={(nextValue) =>
                      guard.request({
                        commit: () => canvasForm.setFieldValue(field.fieldName, nextValue),
                        fieldName: field.fieldName,
                        label: field.node.label,
                        nextValue
                      })
                    }
                  />
                ))}
              {inputs.length
                ? renderFields(
                    block,
                    // Not the node's title, which changes, and would remount the field, as it is typed.
                    'Fields',
                    inputs.map((field) => field.node)
                  )
                : null}
              {fields.filter(onDemand).map((field) => {
                const { fieldName, node: fieldNode, value } = field
                const isOpen = expanded.has(fieldName)
                const hidden = missing.filter((entry) => isSameOrInside(entry.fieldName, fieldName))
                const isMissing = hidden.length > 0
                const isFailed = hidden.some((entry) => failedNames?.has(entry.fieldName))
                const isObject = fieldNode.kind === 'GROUP' && fieldNode.groupKind === 'OBJECT'
                const isAbsentObject = isObject && (value === undefined || value === null)

                return (
                  <div key={fieldName} data-field-name={fieldName}>
                    <button
                      type='button'
                      className={styles.fieldRow}
                      aria-expanded={isAbsentObject ? undefined : isOpen}
                      data-missing={isMissing ? (isFailed ? 'failed' : 'to-fill') : undefined}
                      disabled={isAbsentObject && guard.blocked}
                      onClick={() => {
                        if (isAbsentObject) {
                          canvasForm.setFieldValue(
                            fieldName,
                            createDefaultAuthoringObjectItem(fieldNode)
                          )
                        }
                        // A merged map's fields join the node, so there is nothing to open.
                        if (!isMergedPart(fieldNode)) onToggle(fieldName)
                      }}
                    >
                      <span className={styles.fieldRowLabel}>
                        {fieldNode.label}
                        {fieldNode.required ? <span aria-hidden='true'> *</span> : null}
                      </span>
                      <span className={styles.fieldRowValue}>
                        {isMissing
                          ? isFailed
                            ? 'Required'
                            : 'To fill in'
                          : summarizeAuthoringValue(fieldNode, value, fieldName, block.scope) ||
                            (isAbsentObject ? 'Add' : 'Not set')}
                      </span>
                      {isAbsentObject ? (
                        <Plus size={16} aria-hidden='true' />
                      ) : (
                        <ChevronDown
                          size={16}
                          className={styles.chevron}
                          data-open={isOpen || undefined}
                          aria-hidden='true'
                        />
                      )}
                    </button>
                    {isOpen && !isAbsentObject ? (
                      <div className={styles.openField}>
                        {renderFields(block, fieldNode.label, [fieldNode])}
                        {isObject && canRemoveObjectGroup(fieldNode, block.fieldPathPrefix) ? (
                          <Button
                            type='button'
                            size='compact-sm'
                            variant='subtle'
                            color='red'
                            leftSection={<Trash2 size={14} aria-hidden='true' />}
                            onClick={() => onRemove({ fieldName, label: fieldNode.label })}
                          >
                            {`Remove ${fieldNode.label}`}
                          </Button>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                )
              })}
              {removal && showsAll ? (
                <Button
                  type='button'
                  size='compact-sm'
                  variant='subtle'
                  color='red'
                  leftSection={<Trash2 size={14} aria-hidden='true' />}
                  onClick={() => onRemove(removal)}
                >
                  {`Remove ${removal.label}`}
                </Button>
              ) : null}
            </div>
          )
        })}
        {hiddenCount || showsAll ? (
          <button
            type='button'
            className={styles.moreFields}
            aria-expanded={showsAll}
            onClick={onToggleAll}
          >
            {showsAll ? 'Fewer fields' : `More fields (${hiddenCount})`}
          </button>
        ) : null}
      </>
    )
  }
})

/** Fields too large to sit on the node as one control. */
function opensOnDemand(node: NodeRuntimeNodeDto) {
  return node.kind === 'GROUP' || node.type === 'RICH_TEXT'
}

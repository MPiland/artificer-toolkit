import { Fragment, useContext } from 'react'
import { Button } from '@mantine/core'
import { ChevronDown, Plus, Trash2 } from 'lucide-react'
import type { NodeRuntimeNodeDto } from '@artificer-toolkit/schema/api/nodeRuntime'
import { withForm } from '../app-form/AppForm'
import { createDefaultAuthoringObjectItem } from '../rendering/authoringNodeDefaults'
import { canRemoveObjectGroup } from '../rendering/collectionPresentation'
import { FormRenderer } from '../rendering/FormRenderer'
import { LabelHelp } from '../rendering/LabelHelp'
import { MissingFieldMarking } from '../rendering/missingFieldMarking'
import { RequiredNote } from '../rendering/RequiredNote'
import type { StructuralChangeGuard } from '../rendering/useStructuralChangeGuard'
import type { MissingRequiredField } from '../validation/authoringProgress'
import {
  isMergedPart,
  isSameOrInside,
  type CanvasBlock,
  type CanvasField,
  type CanvasForm,
  type CanvasNode
} from './authoringCanvasModel'
import {
  getFieldGroupKey,
  getFieldGroups,
  getRevealKey,
  isOwnList,
  isSectionedOptional,
  type CanvasFieldGroup
} from './canvasFieldGroups'
import { nameLoneValue, summarizeAuthoringValue } from './summarizeAuthoringValue'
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
  /** Shows the settings this effect shares with others of its result. */
  onOpenShared: (recordId: string) => void
  /** Gives a new effect a setting of its own, which the others do not get. */
  onSplit: (field: CanvasField) => void
  onRemove: (removal: { fieldName: string; label: string }) => void
  onToggle: (key: string) => void
  showsAll: boolean
  onToggleAll: () => void
  systemId: string
}

const Fields = FormRenderer<FormValues>({ defaultValues: {} })

/** A node's own fields, using the Advanced form's controls, with optional ones in named groups. */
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
    onOpenShared,
    onRemove,
    onSplit,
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

    const isOnNode = (block: CanvasBlock, field: CanvasField) =>
      node.isDetail ||
      isSectionedOptional(node, block, field) ||
      isOwnList(field.node) ||
      expanded.has(field.fieldName) ||
      editedFieldNames.has(field.fieldName) ||
      (field.isQuiet
        ? field.node.required && !field.hasContent
        : field.node.required || field.hasContent || isMergedPart(field.node))
    const { sharedRecord } = node
    const hiddenCount =
      node.blocks.flatMap((block) =>
        block.fields.filter((field) => !field.opensDetail && !isOnNode(block, field))
      ).length + (sharedRecord ? sharedRecord.fields.length + 1 : 0)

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

    const drawFields = (block: CanvasBlock, label: string, fields: readonly CanvasField[]) => {
      // A detail exists to edit its groups, so they are open on it rather than on demand.
      const onDemand = (field: CanvasField) => !node.isDetail && opensOnDemand(field.node)
      const inputs = fields.filter((field) => !onDemand(field))

      return (
        <>
          {inputs.length
            ? renderFields(
                block,
                label,
                inputs.map((field) => field.node)
              )
            : null}
          {fields.filter(onDemand).map((field) => {
            const { fieldName, node: fieldNode, value } = field
            const isOpen = expanded.has(fieldName)
            const hidden = missing.filter((entry) => isSameOrInside(entry.fieldName, fieldName))
            const isMissing = hidden.length > 0
            const isInvalid = hidden.some((entry) => entry.invalid)
            const isFailed = hidden.some((entry) => failedNames?.has(entry.fieldName))
            const isObject = fieldNode.kind === 'GROUP' && fieldNode.groupKind === 'OBJECT'
            const isAbsentObject = isObject && (value === undefined || value === null)

            return (
              <div key={fieldName} data-field-name={fieldName}>
                <LabelHelp
                  at='row'
                  help={fieldNode.description}
                  label={fieldNode.label}
                  required={fieldNode.required}
                >
                  <button
                    type='button'
                    className={styles.fieldRow}
                    aria-expanded={isAbsentObject ? undefined : isOpen}
                    data-missing={isMissing ? (isFailed ? 'failed' : 'to-fill') : undefined}
                    aria-invalid={isFailed || undefined}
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
                        ? isInvalid
                          ? 'Check value'
                          : null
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
                    {isMissing && !isInvalid ? (
                      <RequiredNote failed={isFailed} label={fieldNode.label} />
                    ) : null}
                  </button>
                </LabelHelp>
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
        </>
      )
    }

    const groups = getFieldGroups(node)
    const grouped = new Set(groups.flatMap((group) => group.members.map(({ field }) => field)))
    const blocks = node.blocks.map((block) => {
      const fields = block.fields.filter(
        (field) => !field.opensDetail && !grouped.has(field) && (showsAll || isOnNode(block, field))
      )
      return {
        block,
        singles: fields.filter((field) => !isOwnList(field.node)),
        lists: fields.filter((field) => isOwnList(field.node))
      }
    })

    const drawGroup = (group: CanvasFieldGroup) => {
      const key = getFieldGroupKey(node, group.id)
      const reveal = group.members
        .map(({ field }) => getRevealKey(field.fieldName))
        .find((candidate) => expanded.has(candidate))
      const isOpen = expanded.has(key) || reveal !== undefined
      const toggle = () => {
        if (reveal !== undefined) onToggle(reveal)
        if (reveal === undefined || expanded.has(key)) onToggle(key)
      }
      const hidden = missing.filter((entry) =>
        group.members.some(({ field }) => isSameOrInside(entry.fieldName, field.fieldName))
      )
      const isFailed = hidden.some((entry) => failedNames?.has(entry.fieldName))
      const set = group.members.filter(({ field }) => field.hasContent)
      const [first] = set
      const summary =
        first && set.length === 1
          ? nameLoneValue(
              group.label,
              first.field.node.label,
              summarizeAuthoringValue(
                first.field.node,
                first.field.value,
                first.field.fieldName,
                first.block.scope
              )
            )
          : set.map(({ field }) => field.node.label).join(', ')

      return (
        <div key={key}>
          <button
            type='button'
            className={styles.fieldRow}
            aria-expanded={isOpen}
            data-missing={hidden.length ? (isFailed ? 'failed' : 'to-fill') : undefined}
            aria-invalid={isFailed || undefined}
            onClick={toggle}
          >
            <span className={styles.fieldRowLabel}>{group.label}</span>
            <span className={styles.fieldRowValue}>{summary || 'Nothing set'}</span>
            <ChevronDown
              size={16}
              className={styles.chevron}
              data-open={isOpen || undefined}
              aria-hidden='true'
            />
            {hidden.length ? <RequiredNote failed={isFailed} label={group.label} /> : null}
          </button>
          {isOpen ? (
            <div className={styles.openGroup}>
              {node.blocks.map((block) => {
                const fields = group.members
                  .filter((member) => member.block === block)
                  .map(({ field }) => field)
                return fields.length ? (
                  <Fragment key={block.fieldPathPrefix ?? ''}>
                    {drawFields(block, group.label, fields)}
                  </Fragment>
                ) : null
              })}
            </div>
          ) : null}
        </div>
      )
    }

    return (
      <>
        {blocks.map(({ block, singles }) => (
          <div key={block.fieldPathPrefix ?? ''} className={styles.block}>
            {/* Not the node's title, which changes, and would remount the field, as it is typed. */}
            {drawFields(block, 'Fields', singles)}
          </div>
        ))}
        {groups.map(drawGroup)}
        {/* Last, so a long list does not push the box's single fields out of sight. */}
        {blocks.map(({ block, lists }) => {
          const { removal } = block
          return (
            <div key={`lists:${block.fieldPathPrefix ?? ''}`} className={styles.block}>
              {drawFields(block, 'Lists', lists)}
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
        {sharedRecord && showsAll ? (
          <>
            {sharedRecord.fields.length ? (
              <div role='group' aria-label='Result settings' className={styles.settingsGroup}>
                <span className={styles.settingsCaption} aria-hidden='true'>
                  Result settings
                </span>
                {sharedRecord.fields.map((field) => (
                  <button
                    key={field.fieldName}
                    type='button'
                    className={styles.fieldRow}
                    disabled={guard.blocked}
                    onClick={() => onSplit(field)}
                  >
                    <span className={styles.fieldRowLabel}>{field.node.label}</span>
                    <span className={styles.fieldRowValue}>Add</span>
                    <Plus size={16} aria-hidden='true' />
                  </button>
                ))}
              </div>
            ) : null}
            <button
              type='button'
              className={styles.moreFields}
              onClick={() => onOpenShared(sharedRecord.recordId)}
            >
              Shared settings
            </button>
          </>
        ) : null}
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
  return node.kind === 'GROUP' ? !isOwnList(node) : node.type === 'RICH_TEXT'
}

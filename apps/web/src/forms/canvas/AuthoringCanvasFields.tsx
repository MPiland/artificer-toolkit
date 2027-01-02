import { Fragment, useContext, type ComponentProps, type ReactNode } from 'react'
import { Button } from '@mantine/core'
import { Plus, Trash2 } from 'lucide-react'
import type { NodeRuntimeNodeDto } from '@artificer-toolkit/schema/api/nodeRuntime'
import { withForm } from '../app-form/AppForm'
import { AuthoringArtworkControl } from '../AuthoringArtworkControl'
import { BASICS_SECTION_ID } from '../node-map/nodeFormUtils'
import { canRemoveObjectGroup } from '../rendering/collectionPresentation'
import { FormRenderer } from '../rendering/FormRenderer'
import { MissingFieldMarking } from '../rendering/missingFieldMarking'
import type { StructuralChangeGuard } from '../rendering/useStructuralChangeGuard'
import type { MissingRequiredField } from '../validation/authoringProgress'
import { isLeafAuthoringFieldGroup } from '../authoring-schema/resolvedAuthoringScope'
import { readHeldGroup } from './authoringCanvasGraph'
import {
  isSameOrInside,
  type CanvasBlock,
  type CanvasField,
  type CanvasNode
} from './authoringCanvasModel'
import {
  getFieldGroupKey,
  getFieldGroups,
  getRevealKey,
  isOwnList,
  type CanvasFieldGroup
} from './canvasFieldGroups'
import { AuthoringCanvasRow } from './AuthoringCanvasRow'
import { nameValue, summarizeAuthoringValue } from './summarizeAuthoringValue'
import * as styles from './AuthoringCanvas.css'

type FormValues = Record<string, unknown>

type AuthoringCanvasFieldsProps = {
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
  /** Opens or closes a field too large to sit on the box as one control. */
  onToggleField: (field: CanvasField) => void
  /** The record is locked: its fields are read, and nothing is added to it or taken from it. */
  readOnly: boolean
  systemId: string
}

const Fields = FormRenderer<FormValues>({ defaultValues: {} })

/** A node's own fields, using the Advanced form's controls, with optional ones in named groups. */
export const AuthoringCanvasFields = withForm({
  defaultValues: {} as FormValues,
  props: {} as AuthoringCanvasFieldsProps,
  render: function AuthoringCanvasFields({
    expanded,
    form,
    guard,
    missing,
    node,
    onOpenShared,
    onRemove,
    onSplit,
    onToggle,
    onToggleField,
    readOnly,
    systemId
  }) {
    const failedNames = useContext(MissingFieldMarking)

    if (node.blocks.length === 0) {
      return (
        <p className={styles.nodeStatus} role='status'>
          Loading fields…
        </p>
      )
    }

    const { sharedRecord } = node

    // Only these nodes, under one section of their own: the canvas draws the headings itself.
    // A locked record is read, so a setting nobody set is left out of it.
    const isLeftOut = (field: CanvasField) => readOnly && (!field.hasContent || field.isQuiet)
    /** What a closed row says of the values under these names that are still empty or refused. */
    const hiddenUnder = (fieldNames: readonly string[]) => {
      const hidden = missing.filter((entry) =>
        fieldNames.some((fieldName) => isSameOrInside(entry.fieldName, fieldName))
      )
      const isFailed = hidden.some((entry) => failedNames?.has(entry.fieldName))
      return {
        missing: hidden.length
          ? isFailed
            ? ('failed' as const)
            : ('to-fill' as const)
          : undefined,
        problem: hidden.some((entry) => entry.invalid) ? 'Check value' : undefined
      }
    }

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
            removesGroups={false}
            resolveModel={false}
            systemId={systemId}
            structuralChangeGuard={guard}
            updateAuthoringState={false}
          />
        </div>
      )
    }

    const drawFields = (
      block: CanvasBlock,
      label: string,
      fields: readonly CanvasField[],
      removal?: CanvasBlock['removal'],
      /** These are the fields of a group that is open on the box. */
      nested = false
    ): ReactNode => {
      // A detail exists to edit its lists, so they are open on it rather than on demand.
      const onDemand = (field: CanvasField) =>
        opensOnDemand(field.node) &&
        (!node.isDetail || (field.node.kind === 'GROUP' && field.node.groupKind === 'OBJECT'))
      const inputs = fields.filter((field) => !onDemand(field))

      return (
        <>
          {inputs.length || (removal && !readOnly) ? (
            <div className={styles.block}>
              {inputs.length
                ? renderFields(
                    block,
                    label,
                    inputs.map((field) => field.node)
                  )
                : null}
              {removal && !readOnly ? (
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
          ) : null}
          {fields.filter(onDemand).map((field) => {
            const { fieldName, node: fieldNode, value } = field
            if (isLeftOut(field)) return null
            const isObject = fieldNode.kind === 'GROUP' && fieldNode.groupKind === 'OBJECT'
            const isAbsent = isObject && (value === undefined || value === null)
            const held = readHeldGroup(block, field)
            // A few plain values, such as an amount and its unit, read as one thing under its name.
            const isPair =
              nested &&
              held !== undefined &&
              fieldNode.kind === 'GROUP' &&
              fieldNode.presentation === 'inline' &&
              isLeafAuthoringFieldGroup(held.scope)
            const row = {
              label: fieldNode.label,
              help: fieldNode.description,
              required: fieldNode.required,
              onRemove:
                !readOnly && !isAbsent && isObject && canRemoveObjectGroup(fieldNode)
                  ? () => onRemove({ fieldName, label: fieldNode.label })
                  : undefined
            }

            return (
              <div key={fieldName} data-field-name={fieldName}>
                {isPair ? (
                  <>
                    <AuthoringCanvasRow {...row} />
                    <div className={styles.openGroup}>
                      {drawFields(held, fieldNode.label, held.fields, undefined, true)}
                    </div>
                  </>
                ) : (
                  <FoldedRow
                    {...row}
                    summary={
                      summarizeAuthoringValue(fieldNode, value, fieldName, block.scope) ||
                      'Nothing set'
                    }
                    {...hiddenUnder([fieldName])}
                    open={expanded.has(fieldName) && !isAbsent}
                    onToggle={readOnly && isAbsent ? undefined : () => onToggleField(field)}
                  >
                    {held
                      ? drawFields(held, fieldNode.label, held.fields, undefined, true)
                      : renderFields(block, fieldNode.label, [fieldNode])}
                  </FoldedRow>
                )}
              </div>
            )
          })}
        </>
      )
    }

    const groups = getFieldGroups(node)
    const grouped = new Set(groups.flatMap((group) => group.members.map(({ field }) => field)))
    const folds = new Map<string, CanvasBlock[]>()
    for (const block of node.blocks) {
      if (!block.fold) continue
      folds.set(block.fold.field.fieldName, [
        ...(folds.get(block.fold.field.fieldName) ?? []),
        block
      ])
    }
    const blocks = node.blocks
      .filter((block) => !block.fold)
      .map((block) => {
        // The choice a detail opens for is a row on the box before it, and a field on the detail.
        const fields = block.fields.filter(
          (field) => (node.isDetail || !field.opensDetail) && !grouped.has(field)
        )
        return {
          block,
          singles: fields.filter((field) => !isOwnList(field.node)),
          lists: fields.filter((field) => isOwnList(field.node))
        }
      })

    // A group kept on this box: one row, its fields under it, its lists as rows of the box.
    const drawFold = (held: CanvasBlock[]) => {
      const { field, removable } = held[0]!.fold!
      const { fieldName, node: fieldNode, value } = field
      if (isLeftOut(field)) return null

      return (
        <div key={fieldName} data-field-name={fieldName}>
          <FoldedRow
            label={fieldNode.label}
            help={fieldNode.description}
            required={fieldNode.required}
            summary={
              summarizeAuthoringValue(fieldNode, value, fieldName, held[0]!.scope) || 'Nothing set'
            }
            {...hiddenUnder([fieldName])}
            onRemove={
              removable && !readOnly
                ? () => onRemove({ fieldName, label: fieldNode.label })
                : undefined
            }
            open={expanded.has(fieldName)}
            onToggle={() => onToggleField(field)}
          >
            {held.map((block) => (
              <Fragment key={block.fieldPathPrefix ?? ''}>
                {drawFields(block, fieldNode.label, block.fields, undefined, true)}
              </Fragment>
            ))}
          </FoldedRow>
        </div>
      )
    }

    const drawGroup = (group: CanvasFieldGroup) => {
      if (group.members.every(({ field }) => isLeftOut(field))) return null
      const key = getFieldGroupKey(node, group.id)
      const reveal = group.members
        .map(({ field }) => getRevealKey(field.fieldName))
        .find((candidate) => expanded.has(candidate))
      const isOpen = expanded.has(key) || reveal !== undefined
      const toggle = () => {
        if (reveal !== undefined) onToggle(reveal)
        if (reveal === undefined || expanded.has(key)) onToggle(key)
      }
      // What the node map fills in by itself is not something the author set.
      const summary = group.members
        .filter(({ field }) => field.hasContent && !field.isQuiet)
        .flatMap(({ block, field }) => {
          const text = summarizeAuthoringValue(
            field.node,
            field.value,
            field.fieldName,
            block.scope
          )
          // The box is already called by its name.
          return text && text !== node.title ? [nameValue(group.label, field.node, text)] : []
        })
        .join(', ')

      return (
        <div key={key}>
          <FoldedRow
            label={group.label}
            help={group.description}
            summary={summary || 'Nothing set'}
            missing={hiddenUnder(group.members.map(({ field }) => field.fieldName)).missing}
            open={isOpen}
            onToggle={toggle}
          >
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
            {group.id === BASICS_SECTION_ID ? artwork : null}
          </FoldedRow>
        </div>
      )
    }

    // The record's picture sits with its basics, as on the form; without that group, on the box.
    const artwork =
      node.parentId === undefined ? (
        <div className={styles.block}>
          <AuthoringArtworkControl />
        </div>
      ) : null

    const sharedSettingsLink = sharedRecord ? (
      <button
        type='button'
        className={styles.linkAction}
        onClick={() => onOpenShared(sharedRecord.recordId)}
      >
        Shared settings
      </button>
    ) : null

    // What this effect could have to itself, closed like any other group.
    const drawResultSettings = (fields: readonly CanvasField[]) => {
      const key = getFieldGroupKey(node, 'result-settings')
      return (
        <div>
          <FoldedRow
            label='Result settings'
            summary='Nothing set'
            named
            open={expanded.has(key)}
            onToggle={() => onToggle(key)}
          >
            {fields.map((field) => (
              <AuthoringCanvasRow
                key={field.fieldName}
                label={field.node.label}
                help={field.node.description}
                add={
                  <button
                    type='button'
                    className={`${styles.addButton} nopan`}
                    aria-label={`Add ${field.node.label}`}
                    disabled={guard.blocked}
                    onClick={() => onSplit(field)}
                  >
                    <Plus size={16} aria-hidden='true' />
                  </button>
                }
              />
            ))}
            {sharedSettingsLink}
          </FoldedRow>
        </div>
      )
    }

    return (
      <>
        {blocks.map(({ block, singles }) => (
          <Fragment key={block.fieldPathPrefix ?? ''}>
            {/* Not the node's title, which changes, and would remount the field, as it is typed. */}
            {drawFields(block, 'Fields', singles)}
          </Fragment>
        ))}
        {groups.some((group) => group.id === BASICS_SECTION_ID) ? null : artwork}
        {[...folds.values()].map(drawFold)}
        {groups.map(drawGroup)}
        {/* Last, so a long list does not push the box's single fields out of sight. */}
        {blocks.map(({ block, lists }) => (
          <Fragment key={`lists:${block.fieldPathPrefix ?? ''}`}>
            {drawFields(block, 'Lists', lists, block.removal)}
          </Fragment>
        ))}
        {sharedRecord?.fields.length && !readOnly ? drawResultSettings(sharedRecord.fields) : null}
        {sharedRecord && (readOnly || !sharedRecord.fields.length) ? sharedSettingsLink : null}
      </>
    )
  }
})

/** A row that opens what it stands for under itself. Without `onToggle` it only reads. */
function FoldedRow({
  children,
  named,
  onToggle,
  open,
  ...row
}: Omit<ComponentProps<typeof AuthoringCanvasRow>, 'fold'> & {
  children: ReactNode
  /** What opens is a group called by the row's label. */
  named?: boolean
  onToggle?: () => void
  open: boolean
}) {
  return (
    <>
      <AuthoringCanvasRow {...row} fold={onToggle && { open, onToggle }} />
      {open ? (
        <div
          role={named ? 'group' : undefined}
          aria-label={named ? row.label : undefined}
          className={styles.openGroup}
        >
          {children}
        </div>
      ) : null}
    </>
  )
}

/** Fields too large to sit on the node as one control. */
function opensOnDemand(node: NodeRuntimeNodeDto) {
  return node.kind === 'GROUP' ? !isOwnList(node) : node.type === 'RICH_TEXT'
}

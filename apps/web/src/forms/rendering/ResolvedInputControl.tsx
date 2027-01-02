import { useContext } from 'react'
import type { NodeRuntimeInputNodeDto } from '@artificer-toolkit/schema/api/nodeRuntime'
import { useFieldContext } from '../app-form/AppForm'
import {
  MultiSelectField,
  NumberField,
  NumberSelectField,
  OverridableNumberField,
  RichTextField,
  SelectField,
  TextField,
  ToggleField
} from '../fields/AppFormFields'
import { useAuthoringSession } from '../layout/AuthoringFormContext'
import { LabelHelp } from './LabelHelp'
import { toAuthoringFieldName } from '../utils/pathUtils'
import { isMissingRequiredValue } from '../validation/authoringProgress'
import { getFormatError } from '../validation/formValidation'
import { useAuthoringRendererScope } from './FormRenderer.context'
import * as styles from './FormRenderer.css'
import { MissingFieldMarking } from './missingFieldMarking'
import { RequiredNote } from './RequiredNote'

export function ResolvedInputControl({
  columnName,
  node,
  readOnly
}: {
  /** Names a control that sits under a column header, which stands in for its label. */
  columnName?: string
  node: NodeRuntimeInputNodeDto
  readOnly: boolean
}) {
  const field = useFieldContext<unknown>()
  const { validationIssues } = useAuthoringSession()
  const { structuralChangeGuard } = useAuthoringRendererScope()
  const fieldName = field.name
  const validationError = validationIssues
    .filter((issue) => toAuthoringFieldName(undefined, issue.path) === fieldName)
    .map((issue) => issue.message)
    .join(' ')
  const failedNames = useContext(MissingFieldMarking)
  // The surface says this itself, so the field validator does not turn it red early.
  const isUnfilled =
    failedNames !== undefined && node.required && isMissingRequiredValue(field.state.value)
  const isMarked = isUnfilled && failedNames !== null
  const failedError = !failedNames?.has(field.name) ? undefined : isMarked ? (
    <RequiredNote failed label={node.label} />
  ) : (
    getFormatError(node, field.state.value)
  )
  // A save that was refused for this field says so, also where the surface marks its empty fields.
  const submitError = field.state.meta.errorMap.onSubmit
  const commonProps = {
    error:
      validationError ||
      failedError ||
      (typeof submitError === 'string' && submitError) ||
      (isUnfilled ? false : undefined),
    description:
      isMarked && !validationError && !failedError ? (
        <RequiredNote label={node.label} />
      ) : undefined,
    label: columnName ? undefined : node.label,
    'aria-label': columnName,
    maximum: node.constraints?.maximum,
    maximumLength: node.constraints?.maximumLength,
    minimum: node.constraints?.minimum,
    required: node.required,
    readOnly
  }

  const renderControl = () => {
    switch (node.type) {
      case 'TEXT':
        return <TextField {...commonProps} />
      case 'NUMBER':
        return <NumberField {...commonProps} />
      case 'TOGGLE':
        return (
          <ToggleField
            {...commonProps}
            changePending={structuralChangeGuard.blocked}
            onChangeRequest={(nextValue, commit) =>
              structuralChangeGuard.request({
                commit,
                fieldName,
                label: node.label,
                nextValue
              })
            }
          />
        )
      case 'RICH_TEXT':
        return <RichTextField {...commonProps} />
      case 'SELECT_SINGLE':
        return (
          <SelectField
            {...commonProps}
            changePending={structuralChangeGuard.blocked}
            data={node.options}
            blankMeans={node.blankMeans}
            onChangeRequest={(nextValue, commit) =>
              structuralChangeGuard.request({
                commit,
                fieldName,
                label: node.label,
                nextValue
              })
            }
          />
        )
      case 'SELECT_NUMBER':
        if (node.overridableDefault)
          return <OverridableNumberField {...commonProps} data={node.options} />
        return (
          <NumberSelectField
            {...commonProps}
            changePending={structuralChangeGuard.blocked}
            data={node.options}
            onChangeRequest={(nextValue, commit) =>
              structuralChangeGuard.request({
                commit,
                fieldName,
                label: node.label,
                nextValue
              })
            }
          />
        )
      case 'SELECT_MULTI':
        return (
          <MultiSelectField
            {...commonProps}
            changePending={structuralChangeGuard.blocked}
            data={node.options}
            onChangeRequest={(nextValue, commit) =>
              structuralChangeGuard.request({
                commit,
                fieldName,
                label: node.label,
                nextValue
              })
            }
          />
        )
    }
  }
  if (columnName) return renderControl()
  const control = (
    <LabelHelp
      at={node.type === 'TOGGLE' ? 'toggle' : 'field'}
      help={node.description}
      label={node.label}
      required={node.required}
    >
      {renderControl()}
    </LabelHelp>
  )
  return node.type === 'RICH_TEXT' ? <div className={styles.wideField}>{control}</div> : control
}

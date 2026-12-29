import type { DeepKeys } from '@tanstack/react-form'
import type { NodeRuntimeInputNodeDto } from '@artificer-toolkit/schema/api/nodeRuntime'
import { withForm } from '../app-form/AppForm'
import { getNodeValidators } from './FormRenderer.utils'
import { ResolvedInputControl } from './ResolvedInputControl'

type ResolvedInputFieldProps<TValues extends object> = {
  columnName?: string
  fieldName: DeepKeys<TValues>
  node: NodeRuntimeInputNodeDto
  readOnly: boolean
}

export function createResolvedInputField<TValues extends object>(defaultValues: TValues) {
  return withForm({
    defaultValues,
    props: {} as ResolvedInputFieldProps<TValues>,
    render: function ResolvedInputField({ columnName, fieldName, form, node, readOnly }) {
      return (
        <form.AppField name={fieldName} validators={getNodeValidators(node)}>
          {() => <ResolvedInputControl columnName={columnName} node={node} readOnly={readOnly} />}
        </form.AppField>
      )
    }
  })
}

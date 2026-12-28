import { useEffect, useState } from 'react'
import { useStore } from '@tanstack/react-form'
import { getFunctionName } from 'convex/server'
import { api } from '@artificer-toolkit/apis/convex/api'
import {
  nodeRuntimeNormalizeValuesRequestDtoSchema,
  type NodeRuntimeResolveResponseDto
} from '@artificer-toolkit/schema/api/nodeRuntime'
import { srdSystemRecord } from '@artificer-toolkit/source-data/srd/vocabulary.js'
import { useAppForm } from '#forms/app-form/AppForm'
import { AuthoringCanvas } from '#forms/canvas/AuthoringCanvas'
import { AuthoringFormProvider } from '#forms/layout/AuthoringFormProvider'
import { normalizeFixtureNodeRuntimeValues, resolveFixtureNodeRuntime } from './nodeRuntimeResolver'

type FormValues = Record<string, unknown>

/** Stands in for the Convex client the structural-change guard queries, running the real normalizer. */
export const fixtureNodeRuntimeClient = {
  query: async (reference: Parameters<typeof getFunctionName>[0], input: unknown) => {
    if (getFunctionName(reference) !== getFunctionName(api.authoring.nodeRuntime.normalizeValues))
      throw new Error('Expected native node-runtime normalization.')
    return normalizeFixtureNodeRuntimeValues(
      nodeRuntimeNormalizeValuesRequestDtoSchema.parse(input)
    )
  }
}

/** The Spell canvas over a real form, with its node map resolved by the real resolver. */
export function AuthoringCanvasHarness({
  initialValues,
  onSave
}: {
  initialValues: FormValues
  onSave?: (values: FormValues) => void
}) {
  const form = useAppForm({
    defaultValues: initialValues,
    onSubmit: ({ value }) => onSave?.(value)
  })
  const values = useStore(form.store, (state) => state.values)
  const [model, setModel] = useState<NodeRuntimeResolveResponseDto>()
  useEffect(() => {
    let isCurrent = true
    void resolveFixtureNodeRuntime({ mapId: 'spell', values }).then((resolved) => {
      if (isCurrent) setModel(resolved)
    })
    return () => {
      isCurrent = false
    }
  }, [values])

  if (!model) return <p role='status'>Loading the node map…</p>

  return (
    <AuthoringFormProvider>
      <form.AppForm>
        <AuthoringCanvas
          form={form}
          model={model}
          rootKindLabel='Spell'
          systemId={srdSystemRecord.id}
        />
        {onSave ? (
          <button type='button' onClick={() => void form.handleSubmit()}>
            Save spell
          </button>
        ) : null}
      </form.AppForm>
    </AuthoringFormProvider>
  )
}

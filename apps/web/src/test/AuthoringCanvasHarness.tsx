import { useEffect, useState } from 'react'
import { useStore } from '@tanstack/react-form'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { getFunctionName } from 'convex/server'
import { api } from '@artificer-toolkit/apis/convex/api'
import {
  nodeRuntimeNormalizeValuesRequestDtoSchema,
  nodeRuntimeResolveRequestDtoSchema,
  type NodeRuntimeResolveResponseDto
} from '@artificer-toolkit/schema/api/nodeRuntime'
import { compactNodeRuntimeResponse } from '@artificer-toolkit/schema/api/nodeRuntimeTransport'
import { srdSystemRecord } from '@artificer-toolkit/source-data/srd/vocabulary.js'
import { useAppForm } from '#forms/app-form/AppForm'
import { AuthoringCanvas } from '#forms/canvas/AuthoringCanvas'
import { AuthoringFormProvider } from '#forms/layout/AuthoringFormProvider'
import { normalizeFixtureNodeRuntimeValues, resolveFixtureNodeRuntime } from './nodeRuntimeResolver'

type FormValues = Record<string, unknown>

/** Stands in for the Convex client, answering with the real resolver and normalizer. */
export const fixtureNodeRuntimeClient = {
  query: async (reference: Parameters<typeof getFunctionName>[0], input: unknown) => {
    if (getFunctionName(reference) !== getFunctionName(api.authoring.nodeRuntime.normalizeValues))
      throw new Error('Expected native node-runtime normalization.')
    return normalizeFixtureNodeRuntimeValues(
      nodeRuntimeNormalizeValuesRequestDtoSchema.parse(input)
    )
  }
}

export function createFixtureQueryClient() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  queryClient.setQueryDefaults(['convexQuery'], {
    queryFn: async ({ queryKey }) =>
      compactNodeRuntimeResponse(
        await resolveFixtureNodeRuntime(nodeRuntimeResolveRequestDtoSchema.parse(queryKey[2]))
      )
  })
  return queryClient
}

/** The canvas over a real form, with its node map resolved by the real resolver. */
export function AuthoringCanvasHarness({
  initialValues,
  mapId = 'spell',
  onSave,
  rootKindLabel = 'Spell'
}: {
  initialValues: FormValues
  mapId?: string
  onSave?: (values: FormValues) => void
  rootKindLabel?: string
}) {
  const [queryClient] = useState(createFixtureQueryClient)
  const form = useAppForm({
    defaultValues: initialValues,
    onSubmit: ({ value }) => onSave?.(value)
  })
  const values = useStore(form.store, (state) => state.values)
  const [model, setModel] = useState<NodeRuntimeResolveResponseDto>()
  useEffect(() => {
    let isCurrent = true
    void resolveFixtureNodeRuntime({ mapId, values }).then((resolved) => {
      if (isCurrent) setModel(resolved)
    })
    return () => {
      isCurrent = false
    }
  }, [mapId, values])

  if (!model) return <p role='status'>Loading the node map…</p>

  return (
    <QueryClientProvider client={queryClient}>
      <AuthoringFormProvider>
        <form.AppForm>
          <AuthoringCanvas
            form={form}
            model={model}
            rootKindLabel={rootKindLabel}
            systemId={srdSystemRecord.id}
          />
        </form.AppForm>
      </AuthoringFormProvider>
    </QueryClientProvider>
  )
}

import { useMemo, useState, type ComponentProps, type ReactNode } from 'react'
import { useStore } from '@tanstack/react-form'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { getFunctionName } from 'convex/server'
import { api } from '@artificer-toolkit/apis/convex/api'
import type { AuthoredValidationIssueDto } from '@artificer-toolkit/schema/api/content'
import {
  nodeRuntimeNormalizeValuesRequestDtoSchema,
  nodeRuntimeResolveRequestDtoSchema
} from '@artificer-toolkit/schema/api/nodeRuntime'
import { compactNodeRuntimeResponse } from '@artificer-toolkit/schema/api/nodeRuntimeTransport'
import { srdSystemRecord } from '@artificer-toolkit/source-data/srd/vocabulary.js'
import { useAppForm } from '#forms/app-form/AppForm'
import { AuthoringCanvas } from '#forms/canvas/AuthoringCanvas'
import { useResolvedNodeModel } from '#forms/hooks/useResolvedNodeModel'
import {
  AuthoringSessionContext,
  useAuthoringActions,
  useAuthoringSession
} from '#forms/layout/AuthoringFormContext'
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

/** Stands in for publication's refusal, which reaches the canvas through the session. */
function RefusedSession({
  children,
  issues
}: {
  children: ReactNode
  issues: readonly AuthoredValidationIssueDto[]
}) {
  const session = useAuthoringSession()
  // As steady as the session it stands in for, so that its readers are not drawn with every keystroke.
  const refused = useMemo(() => ({ ...session, validationIssues: issues }), [session, issues])
  return <AuthoringSessionContext value={refused}>{children}</AuthoringSessionContext>
}

type AuthoringCanvasHarnessProps = {
  initialValues: FormValues
  mapId?: string
  /** Takes the values in place of the session's own activate. */
  onSave?: (values: FormValues) => void
  /** What publication refused, as the server would name it, in place of the session's own issues. */
  refusedWith?: readonly AuthoredValidationIssueDto[]
  rootKindLabel?: string
}

function HarnessCanvas({
  initialValues,
  mapId = 'spell',
  onSave,
  refusedWith,
  rootKindLabel = 'Spell'
}: AuthoringCanvasHarnessProps) {
  const { activateValues } = useAuthoringActions()
  const form = useAppForm({
    defaultValues: initialValues,
    onSubmit: ({ value }) => (onSave ?? activateValues)(value)
  })
  const values = useStore(form.store, (state) => state.values)
  // Resolved as the authoring layout resolves it: a change of copy alone asks for nothing, and an
  // unchanged resolution keeps the model it was, so the tree is not drawn twice for one keystroke.
  const { model } = useResolvedNodeModel({ mapId, values, systemId: srdSystemRecord.id })

  if (!model) return <p role='status'>Loading the node map…</p>

  const canvas = (
    <form.AppForm>
      <AuthoringCanvas
        form={form}
        model={model}
        rootKindLabel={rootKindLabel}
        standalone
        systemId={srdSystemRecord.id}
      />
    </form.AppForm>
  )
  return refusedWith ? <RefusedSession issues={refusedWith}>{canvas}</RefusedSession> : canvas
}

/**
 * The canvas over a real form, with its node map resolved by the real resolver. Given a `session`,
 * the provider registers that domain and Activate runs the session's own activate action.
 */
export function AuthoringCanvasHarness({
  session,
  ...canvas
}: AuthoringCanvasHarnessProps & {
  session?: Pick<ComponentProps<typeof AuthoringFormProvider>, 'data' | 'domain' | 'mode'>
}) {
  const [queryClient] = useState(createFixtureQueryClient)

  return (
    <QueryClientProvider client={queryClient}>
      <AuthoringFormProvider {...session}>
        <HarnessCanvas {...canvas} />
      </AuthoringFormProvider>
    </QueryClientProvider>
  )
}

import { createFileRoute } from '@tanstack/react-router'
import { loadAuthoredCreateRouteData } from '#app/routes/-authoredCreateRouteLoader'
import { AuthoringLayout } from '#forms'
import { createAuthoredFormRouteContext } from '#forms/layout/authoredFormRouteContext'

export const Route = createFileRoute('/_authed/spells/new')({
  staticData: { fullBleed: true },
  context: () => createAuthoredFormRouteContext('spell', 'create'),
  loaderDeps: ({ search }) => ({ systemId: search.system }),
  loader: ({ context, deps }) => loadAuthoredCreateRouteData(context.queryClient, deps.systemId),
  component: AuthoringLayout
})

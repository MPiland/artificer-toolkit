import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { getRuntimeNodeMap, listRuntimeNodeMapIds } from '@artificer-toolkit/authoring/nodeRuntime'
import type {
  NodeRuntimeArrayGroupNodeDto,
  NodeRuntimeResolveResponseDto
} from '@artificer-toolkit/schema/api/nodeRuntime'
import { resolveFixtureNodeRuntime } from '#test/nodeRuntimeResolver'
import { TestRouterProvider } from '#test/TestRouterProvider'
import { useAppForm } from '../app-form/AppForm'
import { AuthoringLayout } from '../layout/AuthoringLayout'
import { createDefaultAuthoringArrayItem } from '../rendering/authoringNodeDefaults'
import { FormRenderer } from '../rendering/FormRenderer'

type FormValues = Record<string, unknown>

const ListRenderer = FormRenderer<FormValues>({ defaultValues: {} })

afterEach(cleanup)

/**
 * A list whose map leaves out an action is a dead end: the author sees rows they cannot add to or
 * take away. Lists that are drawn alike are drawn once, alone and with one row.
 */
describe('lists of the authoring form', () => {
  it('let the author add, remove and, where arranged by hand, move their rows', async () => {
    const alike = new Map<string, { lists: string[]; drawn: ReturnType<typeof listsOf>[number] }>()
    for (const mapId of listRuntimeNodeMapIds()) {
      const nodes = Object.values(getRuntimeNodeMap(mapId).nodes)
      if (!nodes.some((node) => node.kind === 'GROUP' && node.groupKind === 'ARRAY')) continue
      for (const drawn of listsOf(await resolveFixtureNodeRuntime({ mapId, values: {} }))) {
        const { path, presentation, authoring } = drawn.list
        const { actions, ordering, rowLayout } = authoring.collection
        const key = JSON.stringify([
          presentation,
          actions.map(({ type }) => type),
          ordering,
          rowLayout
        ])
        const entry = alike.get(key) ?? { lists: [], drawn }
        entry.lists.push(`${mapId}.${path.join('.')}`)
        alike.set(key, entry)
      }
    }

    const missing: string[] = []
    for (const { lists, drawn } of alike.values()) {
      const { list, model } = drawn
      render(
        <TestRouterProvider>
          <ListHarness
            initialValues={{ [String(list.path[0])]: [createDefaultAuthoringArrayItem(list, 0)] }}
            model={model}
          />
        </TestRouterProvider>
      )
      await screen.findByTestId('ready')
      const wanted = [/^Add /, /^Remove /]
      if (list.authoring.collection.ordering.mode === 'manual') wanted.push(/^Reorder /)
      for (const name of wanted)
        if (!screen.queryAllByRole('button', { name }).length)
          missing.push(`${name.source}: ${lists.join(', ')}`)
      cleanup()
    }
    expect(missing).toEqual([])
  }, 60_000)
})

/** Each list of a map, shown alone. */
function listsOf(model: NodeRuntimeResolveResponseDto) {
  return model.steps.flatMap((step) =>
    step.sections.flatMap((section) =>
      section.nodes
        .filter(
          (node): node is NodeRuntimeArrayGroupNodeDto =>
            node.kind === 'GROUP' && node.groupKind === 'ARRAY'
        )
        .map((node) => {
          const list = { ...node, visible: true }
          return {
            list,
            model: { ...model, steps: [{ ...step, sections: [{ ...section, nodes: [list] }] }] }
          }
        })
    )
  )
}

function ListHarness({
  initialValues,
  model
}: {
  initialValues: FormValues
  model: NodeRuntimeResolveResponseDto
}) {
  const form = useAppForm({ defaultValues: initialValues, onSubmit: async () => undefined })

  return (
    <AuthoringLayout>
      <form.AppForm>
        <ListRenderer
          form={form}
          mapId={model.mapId}
          model={model}
          renderAllSteps
          resolveModel={false}
          updateAuthoringState={false}
        />
        <span data-testid='ready' />
      </form.AppForm>
    </AuthoringLayout>
  )
}

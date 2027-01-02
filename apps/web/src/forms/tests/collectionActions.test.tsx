import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it } from 'vitest'

import { getRuntimeNodeMap, listRuntimeNodeMapIds } from '@artificer-toolkit/authoring/nodeRuntime'
import type {
  NodeRuntimeArrayGroupNodeDto,
  NodeRuntimeNodeDto,
  NodeRuntimeObjectGroupNodeDto,
  NodeRuntimeResolveResponseDto
} from '@artificer-toolkit/schema/api/nodeRuntime'
import { resolveFixtureNodeRuntime } from '#test/nodeRuntimeResolver'
import { TestRouterProvider } from '#test/TestRouterProvider'
import { useAppForm } from '../app-form/AppForm'
import { AuthoringLayout } from '../layout/AuthoringLayout'
import {
  createDefaultAuthoringArrayItem,
  createDefaultAuthoringObjectItem
} from '../rendering/authoringNodeDefaults'
import { FormRenderer } from '../rendering/FormRenderer'

type FormValues = Record<string, unknown>

const GroupRenderer = FormRenderer<FormValues>({ defaultValues: {} })

afterEach(cleanup)

/**
 * A list whose map leaves out an action is a dead end: the author sees rows they cannot add to or
 * take away. Lists that are drawn alike are drawn once, alone and with one row.
 */
describe('lists of the authoring form', () => {
  it('let the author add, remove and, where arranged by hand, move their rows', async () => {
    const alike = new Map<string, { lists: string[]; drawn: Drawn<NodeRuntimeArrayGroupNodeDto> }>()
    for (const mapId of mapIdsWith('ARRAY')) {
      for (const drawn of groupsOf(
        await resolveFixtureNodeRuntime({ mapId, values: {} }),
        isArrayGroup
      )) {
        const { path, presentation, authoring } = drawn.group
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
      const { group: list, model } = drawn
      render(
        <TestRouterProvider>
          <GroupHarness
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

/** An optional group that can be added can be removed, wherever its map or its heading puts it. */
describe('single groups of the authoring form', () => {
  it('let the author add and remove each optional group', async () => {
    const user = userEvent.setup()
    const alike = new Map<
      string,
      { groups: string[]; drawn: Drawn<NodeRuntimeObjectGroupNodeDto> }
    >()
    for (const mapId of mapIdsWith('OBJECT')) {
      for (const drawn of groupsOf(
        await resolveFixtureNodeRuntime({ mapId, values: {} }),
        isObjectGroup
      )) {
        const { authoring, label, path, presentation, required } = drawn.group
        if (required || authoring.exposure !== 'author') continue
        const key = JSON.stringify([
          presentation,
          authoring.actions.map(({ type }) => type),
          drawn.sectionLabel === label
        ])
        const entry = alike.get(key) ?? { groups: [], drawn }
        entry.groups.push(`${mapId}.${path.join('.')}`)
        alike.set(key, entry)
      }
    }

    const stuck: string[] = []
    for (const { groups, drawn } of alike.values()) {
      const { group, model } = drawn
      render(
        <TestRouterProvider>
          <GroupHarness
            initialValues={{ [String(group.path[0])]: createDefaultAuthoringObjectItem(group) }}
            model={model}
          />
        </TestRouterProvider>
      )
      await screen.findByTestId('ready')
      const remove = screen.queryByRole('button', { name: `Remove ${group.label}` })
      if (remove) {
        await user.click(remove)
        const dialog = within(await screen.findByRole('dialog', { name: /^Remove / }))
        await user.click(dialog.getByRole('button', { name: 'Remove' }))
        expect(await screen.findByRole('button', { name: /^Add/ })).toBeInTheDocument()
      } else stuck.push(groups.join(', '))
      cleanup()
    }
    expect(stuck).toEqual([])
  }, 60_000)
})

type GroupNode = NodeRuntimeArrayGroupNodeDto | NodeRuntimeObjectGroupNodeDto
type Drawn<Group extends GroupNode> = {
  group: Group
  sectionLabel: string
  model: NodeRuntimeResolveResponseDto
}

const isArrayGroup = (node: NodeRuntimeNodeDto): node is NodeRuntimeArrayGroupNodeDto =>
  node.kind === 'GROUP' && node.groupKind === 'ARRAY'
const isObjectGroup = (node: NodeRuntimeNodeDto): node is NodeRuntimeObjectGroupNodeDto =>
  node.kind === 'GROUP' && node.groupKind === 'OBJECT'

function mapIdsWith(groupKind: GroupNode['groupKind']) {
  return listRuntimeNodeMapIds().filter((mapId) =>
    Object.values(getRuntimeNodeMap(mapId).nodes).some(
      (node) => node.kind === 'GROUP' && node.groupKind === groupKind
    )
  )
}

/** Each group of one kind in a map, shown alone. */
function groupsOf<Group extends GroupNode>(
  model: NodeRuntimeResolveResponseDto,
  isGroup: (node: NodeRuntimeNodeDto) => node is Group
): Drawn<Group>[] {
  return model.steps.flatMap((step) =>
    step.sections.flatMap((section) =>
      section.nodes.filter(isGroup).map((node) => {
        const group = { ...node, visible: true }
        return {
          group,
          sectionLabel: section.label,
          model: { ...model, steps: [{ ...step, sections: [{ ...section, nodes: [group] }] }] }
        }
      })
    )
  )
}

function GroupHarness({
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
        <GroupRenderer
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

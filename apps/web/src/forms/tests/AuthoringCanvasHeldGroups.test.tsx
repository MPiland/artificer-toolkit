import { QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { NodeRuntimeResolveResponseDto } from '@artificer-toolkit/schema/api/nodeRuntime'
import { srdBaselineContent } from '@artificer-toolkit/source-data/srd/index.js'
import { srdSystemRecord } from '@artificer-toolkit/source-data/srd/vocabulary.js'
import { createFixtureQueryClient, fixtureNodeRuntimeClient } from '#test/AuthoringCanvasHarness'
import { resolveFixtureNodeRuntime } from '#test/nodeRuntimeResolver'
import { SRD_MAP_IDS } from '#test/srdMapIds'
import { TestRouterProvider } from '#test/TestRouterProvider'
import { useAppForm } from '../app-form/AppForm'
import { AuthoringFormProvider } from '../layout/AuthoringFormProvider'
import { AuthoringCanvasFields } from '../canvas/AuthoringCanvasFields'
import { buildAuthoringCanvasGraph, readHeldGroup } from '../canvas/authoringCanvasGraph'
import type { CanvasBlock, CanvasField, CanvasNode } from '../canvas/authoringCanvasModel'
import { getFieldGroupKey, getFieldGroups, isOwnList } from '../canvas/canvasFieldGroups'
import { createDefaultAuthoringObjectItem } from '../rendering/authoringNodeDefaults'
import { nestedShell, wideField } from '../rendering/FormRenderer.css'
import { ShortRows } from '../rendering/shortRows'
import { useStructuralChangeGuard } from '../rendering/useStructuralChangeGuard'
import { setAuthoringFieldValue } from '../utils/pathUtils'

vi.mock('convex/react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('convex/react')>()),
  useConvex: () => fixtureNodeRuntimeClient
}))

afterEach(cleanup)

type Values = Record<string, unknown>

/** Every group a box keeps behind a row of its own, and every group inside one of those. */
function* heldGroups(
  block: CanvasBlock,
  fields: readonly CanvasField[]
): Generator<{ block: CanvasBlock; field: CanvasField }> {
  for (const field of fields) {
    if (field.node.kind !== 'GROUP' || isOwnList(field.node)) continue
    yield { block, field }
    const held = readHeldGroup(block, field)
    if (held) yield* heldGroups(held, held.fields)
  }
}

const isAbsent = ({ value }: CanvasField) => value === undefined || value === null

/** One box with every row on it open, as the canvas draws it. */
function OpenBox({ model, node, values }: { model: string; node: CanvasNode; values: Values }) {
  const form = useAppForm({ defaultValues: values })
  const guard = useStructuralChangeGuard({
    form,
    rootMapId: model,
    rootSystemId: srdSystemRecord.id
  })
  const expanded = new Set([
    ...node.blocks.flatMap((block) => [
      ...(block.fold ? [block.fold.field.fieldName] : []),
      ...[...heldGroups(block, block.fields)].map(({ field }) => field.fieldName)
    ]),
    ...getFieldGroups(node).map((group) => getFieldGroupKey(node, group.id))
  ])

  return (
    <AuthoringFormProvider>
      <ShortRows value={{ systemId: srdSystemRecord.id }}>
        <form.AppForm>
          <AuthoringCanvasFields
            form={form}
            expanded={expanded}
            guard={guard}
            missing={[]}
            node={node}
            onOpenShared={() => undefined}
            onRemove={() => undefined}
            onSplit={() => undefined}
            onToggle={() => undefined}
            onToggleField={() => undefined}
            readOnly={false}
            systemId={srdSystemRecord.id}
          />
        </form.AppForm>
      </ShortRows>
    </AuthoringFormProvider>
  )
}

describe('a group opened in place on a box', () => {
  it('draws as rows and fields wherever a subject map keeps one: no frame, no Add button, no empty note', async () => {
    /** Each place a group is kept on a box, with the first box found holding it. */
    const places = new Map<
      string,
      { label: string; mapId: string; node: CanvasNode; values: Values }
    >()
    const unread: string[] = []

    for (const [collection, mapId] of Object.entries(SRD_MAP_IDS)) {
      for (const record of srdBaselineContent.subjects[collection as keyof typeof SRD_MAP_IDS]) {
        let values = structuredClone(record) as unknown as Values
        // A group no record holds is opened as the author opens it, and whatever it holds in turn.
        for (let round = 0; round < 4; round += 1) {
          const model: NodeRuntimeResolveResponseDto = await resolveFixtureNodeRuntime({
            mapId,
            values
          })
          const graph = buildAuthoringCanvasGraph({
            model,
            values,
            rootKindLabel: mapId,
            openAll: true
          })
          let opened = values
          for (const node of graph) {
            for (const block of node.blocks) {
              for (const found of heldGroups(block, block.fields)) {
                const { field } = found
                const place = `${found.block.scope.mapId} ${field.node.path.join('.')}`
                const isObject = field.node.kind === 'GROUP' && field.node.groupKind === 'OBJECT'
                if (isAbsent(field)) {
                  if (isObject && !places.has(place) && field.node.kind === 'GROUP')
                    opened = setAuthoringFieldValue(
                      opened,
                      field.fieldName,
                      createDefaultAuthoringObjectItem(field.node)
                    )
                  continue
                }
                if (isObject && !readHeldGroup(found.block, field))
                  unread.push(`${record.label}: ${field.fieldName}`)
                if (!places.has(place))
                  places.set(place, { label: record.label, mapId, node, values })
              }
            }
          }
          if (opened === values) break
          values = opened
        }
      }
    }

    // A group that is held always reads as fields of the box, never as the form inside it.
    expect(unread).toEqual([])
    expect(places.size).toBeGreaterThan(100)

    const drawn = new Map<CanvasNode, string[]>()
    for (const [place, { node }] of places) drawn.set(node, [...(drawn.get(node) ?? []), place])
    const offending: string[] = []
    let opened = 0
    for (const [node, held] of drawn) {
      const { label, mapId, values } = places.get(held[0]!)!
      const queryClient = createFixtureQueryClient()
      const { container } = render(
        <TestRouterProvider>
          <QueryClientProvider client={queryClient}>
            <OpenBox model={mapId} node={node} values={values} />
          </QueryClientProvider>
        </TestRouterProvider>
      )
      await waitFor(() =>
        expect(container.querySelector('[data-canvas-row], input')).not.toBeNull()
      )
      // A list draws as a table once its columns are known.
      await waitFor(() => expect(queryClient.isFetching()).toBe(0), { timeout: 20_000 })
      const found = [
        // Only a list's item keeps the form's markup for a group inside it, under the list's own
        // wrapper; the box's styles take the frame off that one.
        ...[...container.querySelectorAll(`.${nestedShell}`)]
          .filter((frame) => !frame.parentElement?.parentElement?.closest(`.${wideField}`))
          .map(() => 'a frame'),
        ...[...container.querySelectorAll('button')]
          .map((button) => button.textContent?.trim() ?? '')
          .filter((text) => /^Add\b/.test(text)),
        ...(/has not been configured yet\./.test(container.textContent ?? '')
          ? ['an empty note']
          : [])
      ]
      if (found.length) offending.push(`${label} (${held.join(', ')}): ${found.join('; ')}`)
      opened += container.querySelectorAll('[data-canvas-row] [aria-expanded="true"]').length
      cleanup()
    }
    // The rows were open when they were looked at.
    expect(opened).toBeGreaterThan(places.size)
    expect(offending).toEqual([])
  }, 900_000)
})

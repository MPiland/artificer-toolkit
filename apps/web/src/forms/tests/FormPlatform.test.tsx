import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState, type ReactElement } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  nodeRuntimeResolveRequestDtoSchema,
  type NodeRuntimeArrayGroupNodeDto,
  type NodeRuntimeInputNodeDto,
  type NodeRuntimeObjectGroupNodeDto,
  type NodeRuntimeResolveResponseDto
} from '@artificer-toolkit/schema/api/nodeRuntime'
import { compactNodeRuntimeResponse } from '@artificer-toolkit/schema/api/nodeRuntimeTransport'
import { getFunctionName } from 'convex/server'
import { api } from '@artificer-toolkit/apis/convex/api'
import {
  resolveArrayAuthoringMeta,
  resolveInputAuthoringMeta,
  resolveObjectAuthoringMeta
} from '@artificer-toolkit/shared/maps'
import {
  authoredCreateRouteLoaderData,
  authoredRouteStoryRecords,
  createEditLoaderData,
  seedStorySystemId,
  seedStoryUserId
} from '#domains/authoredRouteStory.fixtures'
import type { CreatureAuthoredDto } from '@artificer-toolkit/schema/subjects/creature'
import { AuthoringFormProvider } from '#forms/layout/AuthoringFormProvider'
import { AuthoringLayoutContent } from '#forms/layout/AuthoringLayout'
import { useAuthoringFormStore, useAuthoringResolution } from '#forms/layout/AuthoringFormContext'
import {
  createDefaultAuthoringArrayItem,
  createDefaultAuthoringObjectItem
} from '#forms/rendering/authoringNodeDefaults'
import '#test/phoneWidth'
import { TestRouterProvider } from '#test/TestRouterProvider'
import { getRequiredValidators } from '../rendering/FormRenderer.utils'
import { Item as AuthoringRailItem } from '../layout/Steps/Item/Item'
import { withResolvedScopes } from './withResolvedScopes'

// Opening nested effect editors renders the full effect model under jsdom (about 4s alone for the
// deepest journey), so these journeys need more than the default budget when workers share a core.

const convexMocks = vi.hoisted(() => ({
  mutation: vi.fn(),
  nodeRuntimeResolve: vi.fn(),
  query: vi.fn()
}))

vi.mock('convex/react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('convex/react')>()),
  useAction: () => vi.fn(),
  useConvex: () => convexMocks,
  useConvexAuth: () => ({ isAuthenticated: true, isLoading: false }),
  useMutation: () => vi.fn(),
  useQuery: () => ({ assetId: null, revision: 0 })
}))

vi.mock('#app/query/createAppQueryClient', async (importOriginal) => {
  const actual = await importOriginal<typeof import('#app/query/createAppQueryClient')>()
  return {
    ...actual,
    createAppQueryClient: () => {
      const client = actual.createAppQueryClient()
      client.setQueryDefaults(['convexQuery'], {
        queryFn: () => {
          throw new Error('Unexpected native query in the form platform harness.')
        }
      })
      client.setQueryDefaults(['convexQuery', getFunctionName(api.authoring.nodeRuntime.resolve)], {
        queryFn: ({ queryKey }) => convexMocks.nodeRuntimeResolve(queryKey)
      })
      return client
    }
  }
})

beforeEach(() => {
  convexMocks.mutation
    .mockReset()
    .mockResolvedValue({ subjectId: authoredRouteStoryRecords.creature.id, label: 'Fire Lace' })
  convexMocks.nodeRuntimeResolve.mockReset()
  convexMocks.query
    .mockReset()
    .mockResolvedValue({ values: {}, clearedPaths: [], refusedPaths: [] })
})

type TestFormValues = {
  id: string
  label: string
  order: number
  quote: string
  description: string
  effects: Record<string, unknown>[]
  grants?: Record<string, unknown>
  charges?: Record<string, unknown>
  restrictions?: Record<string, unknown>
  notes: string
  category: string | undefined
  requiresAttunement?: boolean
  features: Record<string, unknown>[]
  options: Record<string, unknown>[]
  proficiencies: Record<string, unknown>[]
  startingEquipment?: Record<string, unknown>
  paths: Record<string, unknown>[]
  systemId: string
  userId?: string
}

const testFormDefaults: TestFormValues = {
  id: authoredRouteStoryRecords.creature.id,
  label: '',
  order: 1,
  quote: '',
  description: '',
  effects: [
    {
      id: 'effect-1',
      order: 1,
      invocation: {
        kind: 'ACTION',
        triggerCode: 'ACTIVATED',
        activation: { code: 'ACTION', amount: 1 },
        range: { rangeKind: 'SELF' }
      },
      paths: [
        {
          id: 'path-1',
          order: 1,
          pathCode: 'ON_SAVE_FAIL',
          selectionKind: 'FIXED',
          rangeOverride: { rangeKind: 'SELF' },
          results: [
            {
              id: 'result-1',
              order: 1,
              resultKind: 'SINGLE',
              outcomes: [
                {
                  id: 'outcome-1',
                  effectKind: 'DAMAGE',
                  valueKind: 'DICE',
                  scalingKind: 'NONE',
                  diceConfig: '2d6',
                  damageTypeId: 'acid'
                }
              ]
            }
          ]
        }
      ]
    }
  ],
  notes: '',
  category: undefined,
  requiresAttunement: false,
  features: [],
  options: [
    {
      id: 'option-1',
      label: 'Battle Trance',
      description: 'Choose the battle trance benefit.',
      order: 1,
      effects: []
    }
  ],
  proficiencies: [
    {
      id: 'proficiency-1',
      order: 1,
      grantKind: 'PROFICIENCY_GRANT'
    }
  ],
  startingEquipment: {
    id: 'starting-equipment-1',
    sets: [
      {
        id: 'set-1',
        order: 1,
        groups: [
          {
            id: 'group-1',
            order: 1,
            options: [
              {
                id: 'option-1',
                order: 1,
                items: [
                  {
                    id: 'item-1',
                    order: 1,
                    startingEquipmentKind: 'EQUIPMENT',
                    selectionKind: 'GRANTED',
                    quantity: 1,
                    authoringModeKind: 'ALL'
                  }
                ]
              }
            ]
          }
        ]
      }
    ]
  },
  grants: undefined,
  charges: undefined,
  restrictions: {
    id: 'restrictions-1',
    groups: []
  },
  paths: [
    {
      id: 'path-1',
      order: 1,
      pathCode: 'ON_SAVE_FAIL',
      selectionKind: 'FIXED'
    }
  ],
  systemId: seedStorySystemId,
  userId: seedStoryUserId
}

type InputNodeFixture = NodeRuntimeInputNodeDto extends infer TNode
  ? TNode extends NodeRuntimeInputNodeDto
    ? Omit<TNode, 'authoring' | 'hiddenBehavior'> & {
        authoringMeta?: Parameters<typeof resolveInputAuthoringMeta>[0]
      }
    : never
  : never

function inputNode(node: InputNodeFixture): NodeRuntimeInputNodeDto {
  const { authoringMeta, ...rest } = node

  return {
    ...rest,
    hiddenBehavior: 'KEEP',
    authoring: resolveInputAuthoringMeta(authoringMeta)
  }
}

function objectGroupNode(
  node: Omit<NodeRuntimeObjectGroupNodeDto, 'authoring' | 'hiddenBehavior'> & {
    authoringMeta?: Parameters<typeof resolveObjectAuthoringMeta>[1]
  }
): NodeRuntimeObjectGroupNodeDto {
  const { authoringMeta, ...rest } = node

  return {
    ...rest,
    hiddenBehavior: 'KEEP',
    authoring: resolveObjectAuthoringMeta(rest.label, authoringMeta)
  }
}

function arrayGroupNode(
  node: Omit<NodeRuntimeArrayGroupNodeDto, 'authoring' | 'hiddenBehavior'> & {
    authoringMeta?: Parameters<typeof resolveArrayAuthoringMeta>[2]
    mapAuthoring?: Parameters<typeof resolveArrayAuthoringMeta>[3]
  }
): NodeRuntimeArrayGroupNodeDto {
  const { authoringMeta, mapAuthoring, ...rest } = node

  return {
    ...rest,
    hiddenBehavior: 'KEEP',
    authoring: resolveArrayAuthoringMeta(rest.label, rest.presentation, authoringMeta, mapAuthoring)
  }
}

const resolvedModel = {
  mapId: 'test-form',
  clearPaths: [],
  scopes: [],
  steps: [
    {
      id: 'basics',
      label: 'Basics',
      order: 10,
      sections: [
        {
          id: 'identity',
          label: 'Identity',
          order: 10,
          nodes: [
            inputNode({
              id: 'id',
              path: ['id'],
              label: 'ID',
              kind: 'INPUT',
              type: 'TEXT',
              visible: true,
              required: true,
              clearPaths: [],
              authoringMeta: { exposure: 'system' }
            }),
            inputNode({
              id: 'userId',
              path: ['userId'],
              label: 'User ID',
              kind: 'INPUT',
              type: 'TEXT',
              visible: true,
              required: false,
              clearPaths: [],
              authoringMeta: { exposure: 'system' }
            }),
            inputNode({
              id: 'systemId',
              path: ['systemId'],
              label: 'System ID',
              kind: 'INPUT',
              type: 'TEXT',
              visible: true,
              required: true,
              clearPaths: [],
              authoringMeta: { exposure: 'system' }
            }),
            inputNode({
              id: 'label',
              path: ['label'],
              label: 'Name',
              kind: 'INPUT',
              type: 'TEXT',
              visible: true,
              required: true,
              clearPaths: []
            }),
            inputNode({
              id: 'order',
              path: ['order'],
              label: 'Order',
              kind: 'INPUT',
              type: 'NUMBER',
              visible: true,
              required: true,
              clearPaths: [],
              authoringMeta: { exposure: 'system' }
            }),
            inputNode({
              id: 'quote',
              path: ['quote'],
              label: 'Quote',
              kind: 'INPUT',
              type: 'RICH_TEXT',
              visible: true,
              required: false,
              clearPaths: []
            }),
            inputNode({
              id: 'description',
              path: ['description'],
              label: 'Description',
              kind: 'INPUT',
              type: 'RICH_TEXT',
              visible: true,
              required: false,
              clearPaths: []
            }),
            inputNode({
              id: 'category',
              path: ['category'],
              label: 'Category',
              kind: 'INPUT',
              type: 'SELECT_SINGLE',
              visible: true,
              required: false,
              clearPaths: [],
              options: [{ value: 'spell', label: 'Spell' }]
            }),
            inputNode({
              id: 'notes',
              path: ['notes'],
              label: 'Notes',
              kind: 'INPUT',
              type: 'RICH_TEXT',
              visible: true,
              required: false,
              clearPaths: []
            }),
            inputNode({
              id: 'requiresAttunement',
              path: ['requiresAttunement'],
              label: 'Requires Attunement',
              kind: 'INPUT',
              type: 'TOGGLE',
              visible: true,
              required: false,
              clearPaths: []
            }),
            inputNode({
              id: 'hiddenText',
              path: ['hiddenText'],
              label: 'Hidden Text',
              kind: 'INPUT',
              type: 'TEXT',
              visible: false,
              required: false,
              clearPaths: []
            }),
            arrayGroupNode({
              id: 'features',
              path: ['features'],
              label: 'Features',
              kind: 'GROUP',
              groupKind: 'ARRAY',
              childMapId: 'feature',
              presentation: 'inline',
              visible: true,
              required: false,
              clearPaths: []
            })
          ]
        }
      ]
    }
  ]
} satisfies NodeRuntimeResolveResponseDto

const outcomePathResolvedModel = {
  ...resolvedModel,
  steps: [
    {
      ...resolvedModel.steps[0],
      sections: [
        {
          ...resolvedModel.steps[0].sections[0],
          nodes: [
            arrayGroupNode({
              id: 'paths',
              path: ['paths'],
              label: 'Outcome Paths',
              kind: 'GROUP',
              groupKind: 'ARRAY',
              childMapId: 'effectPath',
              presentation: 'focused',
              visible: true,
              required: false,
              clearPaths: [],
              mapAuthoring: { collection: { rowSummary: 'effect-path' } }
            })
          ]
        }
      ]
    }
  ]
} satisfies NodeRuntimeResolveResponseDto

const directGrantRowsResolvedModel = {
  ...resolvedModel,
  steps: [
    {
      ...resolvedModel.steps[0],
      sections: [
        {
          ...resolvedModel.steps[0].sections[0],
          nodes: [
            arrayGroupNode({
              id: 'proficiencies',
              path: ['proficiencies'],
              label: 'Proficiencies',
              kind: 'GROUP',
              groupKind: 'ARRAY',
              childMapId: 'proficiencyGrant',
              presentation: 'inline',
              visible: true,
              required: false,
              clearPaths: []
            })
          ]
        }
      ]
    }
  ]
} satisfies NodeRuntimeResolveResponseDto

/**
 * Renders the creature authoring session (real provider, layout and renderer). The synthetic
 * `defaultValues` become the loaded creature record, so they reach the form through the session's
 * own initial values. The fake node-runtime resolve answers with the synthetic `model` resolved
 * against the form's own values.
 */
function TestForm({
  defaultValues = testFormDefaults,
  isDraft = false,
  mode = 'edit',
  model = resolvedModel
}: {
  defaultValues?: TestFormValues
  isDraft?: boolean
  mode?: 'create' | 'view' | 'edit'
  model?: NodeRuntimeResolveResponseDto
}) {
  useState(() => {
    convexMocks.nodeRuntimeResolve.mockImplementation(async (queryKey: readonly unknown[]) => {
      const { values } = nodeRuntimeResolveRequestDtoSchema.parse(queryKey[2])
      return compactNodeRuntimeResponse(
        await withResolvedScopes({ ...structuredClone(model), mapId: 'creature' }, values)
      )
    })
  })

  if (mode === 'create') {
    return (
      <AuthoringFormProvider
        data={authoredCreateRouteLoaderData.authoringData}
        domain='creature'
        mode='create'
      >
        <ResolvedFormContent />
      </AuthoringFormProvider>
    )
  }

  // The synthetic values are not a full creature; the session only reads them back as form values.
  const record = {
    ...authoredRouteStoryRecords.creature,
    ...structuredClone(defaultValues)
  } as unknown as CreatureAuthoredDto
  const { authoringData } = createEditLoaderData(
    'creature',
    mode === 'view' ? 'masterLocked' : isDraft ? 'ownedDraft' : 'ownedActive',
    record
  )

  return (
    <AuthoringFormProvider data={authoringData} domain='creature' mode='edit'>
      <ResolvedFormContent />
    </AuthoringFormProvider>
  )
}

function ResolvedFormContent() {
  const { form } = useAuthoringFormStore()
  const { model } = useAuthoringResolution()

  if (!model) return null

  return (
    <>
      <button type='button' onClick={() => void form.handleSubmit()}>
        Submit
      </button>
      <AuthoringLayoutContent />
    </>
  )
}

async function renderForm(ui: ReactElement) {
  const result = render(ui)
  await screen.findByRole('button', { name: 'Submit' }, { timeout: 10_000 })
  return result
}

/** Waits for the builder's own bar, which a phone draws once the record's boxes are there. */
async function renderBuilder(ui: ReactElement) {
  const result = render(ui)
  await screen.findByRole('button', { name: 'More actions' }, { timeout: 10_000 })
  return result
}

describe('authoring form platform', () => {
  it('accepts cantrip zero in required numeric selects', () => {
    expect(getRequiredValidators('SELECT_NUMBER', 'Level').onSubmit({ value: 0 })).toBeUndefined()
  })

  it('shows the canonical fallback title and save status in the compact header', async () => {
    const { rerender } = await renderBuilder(
      <TestRouterProvider>
        <TestForm />
      </TestRouterProvider>
    )

    expect(screen.queryByLabelText(/current status:/i)).not.toBeInTheDocument()
    // The builder titles a record that has no name yet by its kind.
    expect(screen.getByRole('heading', { level: 1, name: 'Creature' })).toBeInTheDocument()
    expect(screen.getByText('All changes saved')).toBeInTheDocument()

    rerender(
      <TestRouterProvider>
        <TestForm isDraft />
      </TestRouterProvider>
    )

    expect(screen.queryByLabelText(/current status:/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/the active test form stays unchanged/i)).not.toBeInTheDocument()

    rerender(
      <TestRouterProvider>
        <TestForm mode='create' />
      </TestRouterProvider>
    )

    expect(screen.queryByLabelText(/current status:/i)).not.toBeInTheDocument()
  })

  it('does not clear hidden branch values after an unrelated text edit', async () => {
    const user = userEvent.setup()
    const model: NodeRuntimeResolveResponseDto = structuredClone(resolvedModel)
    model.clearPaths = [['notes']]
    const notesNode = model.steps[0]?.sections[0]?.nodes.find((node) => node.id === 'notes')
    if (!notesNode) throw new Error('Expected the Notes node in the test model.')
    notesNode.visible = false

    await renderForm(
      <TestRouterProvider>
        <TestForm defaultValues={{ ...testFormDefaults, notes: 'Keep this note.' }} model={model} />
      </TestRouterProvider>
    )

    await user.type(screen.getByRole('textbox', { name: /name/i }), 'Fire Lace')
    await user.click(screen.getByRole('button', { name: /submit/i }))

    await waitFor(() => expect(convexMocks.mutation).toHaveBeenCalled())
    expect(convexMocks.mutation.mock.calls[0]?.[1]).toMatchObject({
      payload: expect.objectContaining({ notes: 'Keep this note.' })
    })
  })

  it('shows registered delete actions in the header', async () => {
    const user = userEvent.setup()

    await renderBuilder(
      <TestRouterProvider>
        <TestForm />
      </TestRouterProvider>
    )

    fireEvent.click(screen.getByRole('button', { name: 'More actions' }))
    await user.click(await screen.findByRole('menuitem', { name: /^delete$/i }, { timeout: 2_500 }))

    await user.click(await screen.findByRole('button', { name: /^delete$/i }))

    await waitFor(() => expect(convexMocks.mutation).toHaveBeenCalledTimes(1))
  })

  it('enables save draft only after form changes', async () => {
    const user = userEvent.setup()

    await renderBuilder(
      <TestRouterProvider>
        <TestForm />
      </TestRouterProvider>
    )

    // On a phone the draft is saved from the bar's list of more actions.
    const moreActions = screen.getByRole('button', { name: 'More actions' })
    await user.click(moreActions)
    expect(await screen.findByRole('menuitem', { name: /save draft/i })).toBeDisabled()
    await user.keyboard('{Escape}')

    await user.type(screen.getByRole('textbox', { name: /name/i }), 'Fire Lace')

    expect(screen.getByText('Unsaved changes')).toBeInTheDocument()
    await user.click(moreActions)
    const saveDraft = await screen.findByRole('menuitem', { name: /save draft/i })
    expect(saveDraft).toBeEnabled()
    await user.click(saveDraft)
    await waitFor(() => expect(convexMocks.mutation).toHaveBeenCalledTimes(1))
  })

  it('uses selected outcome path labels for path rows', async () => {
    await renderForm(
      <TestRouterProvider>
        <TestForm model={outcomePathResolvedModel} />
      </TestRouterProvider>
    )

    expect(screen.getAllByText('On Save Failure').length).toBeGreaterThan(0)
    expect(screen.queryByText('Outcome Path 1')).not.toBeInTheDocument()
  })

  it('shows a list’s help beside its heading', async () => {
    const user = userEvent.setup()
    const model = {
      ...directGrantRowsResolvedModel,
      steps: directGrantRowsResolvedModel.steps.map((step) => ({
        ...step,
        sections: step.sections.map((section) => ({
          ...section,
          nodes: section.nodes.map((node) => ({ ...node, description: 'What it teaches.' }))
        }))
      }))
    }

    await renderForm(
      <TestRouterProvider>
        <TestForm model={model} />
      </TestRouterProvider>
    )

    await user.click(getFormContent().getByRole('button', { name: /^about proficienc/i }))
    expect(await screen.findByText('What it teaches.')).toBeInTheDocument()
  })

  it('exposes expandable rail relationships to assistive technology', async () => {
    const user = userEvent.setup()

    render(
      <TestRouterProvider>
        <AuthoringRailItem
          item={{
            id: 'mechanics',
            label: 'Mechanics',
            children: [{ id: 'effects', label: 'Effects' }]
          }}
        />
      </TestRouterProvider>
    )

    const trigger = screen.getByRole('button', { name: /^collapse mechanics$/i })
    const controlledId = trigger.getAttribute('aria-controls')
    expect(trigger).toHaveAttribute('aria-expanded', 'true')
    expect(controlledId).toBeTruthy()
    expect(document.getElementById(controlledId!)).toBeInTheDocument()

    await user.click(trigger)
    expect(trigger).toHaveAttribute('aria-expanded', 'false')
  })

  it('creates nested defaults from child map ids', () => {
    const featureNode = resolvedModel.steps[0].sections[0].nodes.find(
      (node) => node.id === 'features'
    )

    if (!featureNode || featureNode.kind !== 'GROUP' || featureNode.groupKind !== 'ARRAY') {
      throw new Error('Expected the features node to be an array group.')
    }
    expect(createDefaultAuthoringArrayItem(featureNode, 0)).toEqual(
      expect.objectContaining({
        label: '',
        order: 1
      })
    )
    expect(
      createDefaultAuthoringArrayItem(
        arrayGroupNode({
          id: 'senses',
          path: ['senses'],
          label: 'Senses',
          kind: 'GROUP',
          groupKind: 'ARRAY',
          childMapId: 'creatureSense',
          presentation: 'inline',
          visible: true,
          required: false,
          clearPaths: []
        }),
        0
      )
    ).toEqual({
      senseDefinitionId: ''
    })
    expect(
      createDefaultAuthoringObjectItem(
        objectGroupNode({
          id: 'cost',
          path: ['cost'],
          label: 'Cost',
          kind: 'GROUP',
          groupKind: 'OBJECT',
          childMapId: 'cost',
          presentation: 'inline',
          visible: true,
          required: false,
          clearPaths: []
        })
      )
    ).toEqual({
      currencyId: ''
    })
    expect(
      createDefaultAuthoringObjectItem(
        objectGroupNode({
          id: 'context',
          path: ['context'],
          label: 'Character Requirement',
          kind: 'GROUP',
          groupKind: 'OBJECT',
          childMapId: 'facetContext.FEAT_PREREQUISITE',
          presentation: 'inline',
          visible: true,
          required: false,
          clearPaths: []
        })
      )
    ).toEqual({
      id: expect.any(String),
      order: 1,
      subject: 'CHARACTER',
      conditions: [
        {
          id: expect.any(String),
          order: 1,
          kind: 'PREDICATE'
        }
      ]
    })
    expect(
      createDefaultAuthoringArrayItem(
        arrayGroupNode({
          id: 'conditions',
          path: ['conditions'],
          label: 'Conditions',
          kind: 'GROUP',
          groupKind: 'ARRAY',
          childMapId: 'facetCondition.FEAT_PREREQUISITE',
          presentation: 'inline',
          visible: true,
          required: false,
          clearPaths: []
        }),
        0
      )
    ).toEqual({
      id: expect.any(String),
      order: 1,
      kind: 'PREDICATE'
    })
  })
})

function getFormContent() {
  return within(screen.getByTestId('authoring-form-content'))
}

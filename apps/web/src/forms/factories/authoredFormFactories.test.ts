import { describe, expect, it } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { DND5E_SYSTEM_ID } from '@artificer-toolkit/rules-runtime/systems/dnd5e/identity'
import {
  authoredDraftDtoSchema,
  type AuthoredDraftDto
} from '@artificer-toolkit/schema/api/content'
import {
  authoredRouteStoryEquipmentParentResponse,
  authoredRouteStoryResponses,
  authoredRouteStorySystem,
  createEditLoaderData
} from '#domains/authoredRouteStory.fixtures'
import { ownedBackgroundFixture } from '../../domains/backgrounds/background.fixtures'
import { ownedClassResponseFixture } from '../../domains/classes/class.fixtures'
import { ownedMonsterFixture } from '../../domains/creatures/creature.fixtures'
import { ownedEquipmentFixture } from '../../domains/equipment/equipment.fixtures'
import { ownedFeatFixture } from '../../domains/feats/feat.fixtures'
import { ownedBaseRaceFixture } from '../../domains/races/race.fixtures'
import { spellFixture } from '../../domains/spells/spellAuthoring.fixtures'
import { ownedVehicleResponseFixture } from '../../domains/vehicles/vehicle.fixtures'
import { getEquipment } from '#app/data/equipment/queries'
import { queryKeys } from '#app/lib/queryKeys'
import { createDefaultEffect } from '../rendering/authoringNodeDefaults'
import { authoredFormFactories } from './authoredFormFactories'

const {
  background: backgroundFormFactory,
  class: classFormFactory,
  creature: creatureFormFactory,
  equipment: equipmentFormFactory,
  feat: featFormFactory,
  race: raceFormFactory,
  spell: spellFormFactory,
  vehicle: vehicleFormFactory
} = authoredFormFactories

const systemListItem = {
  id: authoredRouteStorySystem.id,
  label: authoredRouteStorySystem.label,
  rulesetCode: authoredRouteStorySystem.rulesetCode,
  rulesetVersion: authoredRouteStorySystem.rulesetVersion,
  userId: 'user-1',
  rulesCatalogues: []
}
const createData = { system: authoredRouteStorySystem, systems: [systemListItem] }

describe('authoredFormFactories', () => {
  it('registers every authored form domain factory', () => {
    expect(Object.keys(authoredFormFactories).sort()).toEqual([
      'background',
      'class',
      'creature',
      'equipment',
      'feat',
      'race',
      'spell',
      'vehicle'
    ])
  })

  it('uses the node-map id as each form map id', () => {
    for (const [domain, factory] of Object.entries(authoredFormFactories)) {
      expect(factory.mapId).toBe(domain)
    }
  })

  it('creates empty values with the selected system id', () => {
    const emptyValues = [
      backgroundFormFactory.createEmptyValues({ systemId: DND5E_SYSTEM_ID }),
      classFormFactory.createEmptyValues({ systemId: DND5E_SYSTEM_ID }),
      creatureFormFactory.createEmptyValues({ systemId: DND5E_SYSTEM_ID }),
      equipmentFormFactory.createEmptyValues({ systemId: DND5E_SYSTEM_ID }),
      featFormFactory.createEmptyValues({ systemId: DND5E_SYSTEM_ID }),
      raceFormFactory.createEmptyValues({ systemId: DND5E_SYSTEM_ID }),
      spellFormFactory.createEmptyValues({ systemId: DND5E_SYSTEM_ID }),
      vehicleFormFactory.createEmptyValues({ systemId: DND5E_SYSTEM_ID })
    ]

    expect(emptyValues.every(hasSystemId)).toBe(true)
    for (const values of emptyValues) {
      if (hasSystemId(values)) {
        expect(values.systemId).toBe(DND5E_SYSTEM_ID)
      }
    }
  })

  it('normalizes fixture-backed form values into submit payloads', () => {
    const payloads = [
      backgroundFormFactory.normalizeForSubmit(
        backgroundFormFactory.toFormValues(ownedBackgroundFixture)
      ),
      classFormFactory.normalizeForSubmit(
        classFormFactory.toFormValues(ownedClassResponseFixture.item)
      ),
      creatureFormFactory.normalizeForSubmit(creatureFormFactory.toFormValues(ownedMonsterFixture)),
      equipmentFormFactory.normalizeForSubmit(
        equipmentFormFactory.toFormValues(ownedEquipmentFixture)
      ),
      featFormFactory.normalizeForSubmit(featFormFactory.toFormValues(ownedFeatFixture)),
      raceFormFactory.normalizeForSubmit(raceFormFactory.toFormValues(ownedBaseRaceFixture)),
      spellFormFactory.normalizeForSubmit(spellFormFactory.toFormValues(spellFixture)),
      vehicleFormFactory.normalizeForSubmit(
        vehicleFormFactory.toFormValues(ownedVehicleResponseFixture.item)
      )
    ]

    expect(payloads.every(hasSystemId)).toBe(true)
    expect(payloads.map((payload) => payload.label)).toEqual([
      'Urban Investigator',
      'Fighter',
      'Moonlit Owlbear',
      'Explorer Pack',
      'Battlefield Reader',
      'Dragonborn',
      'Fire Lace',
      'Sky Skiff'
    ])
  })

  it('takes the create session system from the route-resolved system', () => {
    for (const factory of Object.values(authoredFormFactories)) {
      const session = factory.createSession({ data: createData, mode: 'create' })

      expect(session.systemId).toBe(authoredRouteStorySystem.id)
      expect(session.systemRequired).toBe(false)
    }
  })

  it('requires an explicit system choice when several systems exist and none is resolved', () => {
    const data = { systems: [systemListItem, { ...systemListItem, id: 'system-2' }] }

    for (const factory of Object.values(authoredFormFactories)) {
      const session = factory.createSession({ data, mode: 'create' })

      expect(session.systemId).toBe('')
      expect(session.systemRequired).toBe(true)
      expect(session.canSaveDraft).toBe(false)
      expect(session.systems).toEqual(data.systems)
    }
  })

  it('reports a missing system when the create route has no systems', () => {
    for (const factory of Object.values(authoredFormFactories)) {
      const session = factory.createSession({ data: { systems: [] }, mode: 'create' })

      expect(session.systemRequired).toBe(true)
      expect(session.canSaveDraft).toBe(false)
    }
  })

  it('caches saved draft JSON for the first navigation to its edit route', async () => {
    const session = spellFormFactory.createSession?.({ data: createData, mode: 'create' })
    if (!session) throw new Error('Expected a spell create session.')

    const queryClient = new QueryClient()
    const draft: AuthoredDraftDto = {
      baseActiveUpdatedAt: null,
      draftState: 'DRAFT_ONLY',
      label: 'Cached Spell',
      payload: { label: 'Cached Spell' },
      publicId: 'cached-spell',
      status: 'DRAFT',
      subjectId: 'spell-1',
      subjectKind: 'SPELL',
      systemId: DND5E_SYSTEM_ID,
      userId: 'user-1'
    }

    await session.operations.onSaveDraftSuccess?.(queryClient, draft)

    expect(queryClient.getQueryData(queryKeys.content.spells.draft('spell-1'))).toBe(draft)
    expect(queryClient.getQueryData(queryKeys.routeIds.resolve('SPELL', 'cached-spell'))).toBe(
      'spell-1'
    )
    expect(queryClient.getQueryData(queryKeys.content.spells.detail('spell-1'))).toBeNull()
  })

  it.each(Object.values(authoredFormFactories))(
    'reopens an unfinished $domain draft with what was entered',
    (factory) => {
      const entered = { label: 'Unfinished Record', description: 'Half written.' }
      const { session, submitted } = reopenSavedDraft(factory, entered)

      expect(session).toMatchObject({
        hasInvalidDraft: false,
        invalidDraftOnly: false,
        isDraft: true,
        notFound: false
      })
      expect(session.initialValues).toMatchObject(entered)
      expect(session.normalizeForSubmit(session.initialValues)).toMatchObject(submitted)
      const preview = session.renderPreview?.({
        domain: factory.domain,
        label: entered.label,
        statusLabel: 'Draft',
        system: authoredRouteStorySystem,
        values: session.initialValues
      })
      expect(() =>
        renderToStaticMarkup(
          createElement(QueryClientProvider, { client: new QueryClient() }, preview)
        )
      ).not.toThrow()
    }
  )

  it.each([
    { factory: spellFormFactory, entered: {}, blank: ['level', 'castingTime'] },
    {
      factory: creatureFormFactory,
      entered: {},
      blank: ['category', 'size', 'naturalArmorBonus', 'hitPoints']
    },
    { factory: equipmentFormFactory, entered: {}, blank: ['category', 'weight'] },
    { factory: raceFormFactory, entered: {}, blank: ['category', 'selectionMode', 'size'] },
    { factory: vehicleFormFactory, entered: {}, blank: ['category'] },
    {
      factory: classFormFactory,
      entered: { category: 'BASE' },
      blank: ['startingGold', 'hitpoint']
    }
  ])(
    'saves a new $factory.domain without choosing values for the author',
    ({ factory, entered, blank }) => {
      const { submitted } = reopenSavedDraft(factory, entered)

      for (const key of blank) expect(submitted).not.toHaveProperty(key)
    }
  )

  it('reopens a spell draft saved with a saving throw that has no save ability yet', () => {
    const effect = createDefaultEffect(1)
    const { session, submitted } = reopenSavedDraft(spellFormFactory, {
      label: 'Unfinished Spell',
      effects: [
        {
          ...effect,
          invocation: {
            ...effect.invocation,
            triggerCode: 'SAVING_THROW',
            savingThrow: {
              id: 'saving-throw-1',
              abilityDefinitionId: '',
              dcMethod: 'SOURCE_SAVE_DC'
            }
          }
        }
      ]
    })

    expect(session.hasInvalidDraft).toBe(false)
    expect(session.initialValues).toMatchObject(submitted)
  })

  it('reports a draft stored for another subject as invalid', () => {
    const session = spellFormFactory.createSession({
      data: {
        draft: authoredDraftDtoSchema.parse({
          baseActiveUpdatedAt: null,
          draftState: 'DRAFT_ONLY',
          label: 'Broken',
          payload: { id: 'another-subject' },
          publicId: 'broken',
          status: 'DRAFT',
          subjectId: 'spell-1',
          subjectKind: 'SPELL',
          systemId: DND5E_SYSTEM_ID,
          userId: 'user-1'
        }),
        response: null,
        subjectId: 'spell-1'
      },
      mode: 'edit'
    })

    expect(session).toMatchObject({ hasInvalidDraft: true, invalidDraftOnly: true })
  })

  it('creates authoring sessions for every authored form domain', () => {
    const systemData = createData
    const sessions = [
      ['background', backgroundFormFactory.createSession?.({ data: systemData, mode: 'create' })],
      ['class', classFormFactory.createSession?.({ data: systemData, mode: 'create' })],
      ['creature', creatureFormFactory.createSession?.({ data: systemData, mode: 'create' })],
      ['equipment', equipmentFormFactory.createSession?.({ data: systemData, mode: 'create' })],
      ['feat', featFormFactory.createSession?.({ data: systemData, mode: 'create' })],
      ['race', raceFormFactory.createSession?.({ data: systemData, mode: 'create' })],
      ['spell', spellFormFactory.createSession?.({ data: systemData, mode: 'create' })],
      ['vehicle', vehicleFormFactory.createSession?.({ data: systemData, mode: 'create' })]
    ] as const

    for (const [domain, session] of sessions) {
      expect(session).toEqual(
        expect.objectContaining({
          domain,
          mapId: domain,
          mode: 'create',
          systemRequired: false
        })
      )
      expect(session?.initialValues).toEqual(
        expect.objectContaining({
          label: '',
          systemId: authoredRouteStorySystem.id
        })
      )
    }
  })

  it('keeps an edit session identity stable when only the saved draft timestamp changes', () => {
    const firstData = createEditLoaderData('equipment', 'ownedDraft').authoringData
    if (!firstData.draft) throw new Error('Expected an equipment draft fixture.')
    const secondData = {
      ...firstData,
      draft: { ...firstData.draft, updatedAt: '2026-02-02T00:00:00.000Z' }
    }

    const firstSession = equipmentFormFactory.createSession?.({ data: firstData, mode: 'edit' })
    const secondSession = equipmentFormFactory.createSession?.({ data: secondData, mode: 'edit' })

    expect(secondSession?.key).toBe(firstSession?.key)
  })

  it('inherits weight and value from the selected equipment parent in the live preview', () => {
    const response = authoredRouteStoryResponses.equipment
    const session = equipmentFormFactory.createSession?.({
      data: {
        draft: null,
        parentResponse: authoredRouteStoryEquipmentParentResponse,
        response,
        subjectId: response.item.id,
        system: authoredRouteStorySystem
      },
      mode: 'edit'
    })
    const preview = session?.renderPreview?.({
      domain: 'equipment',
      label: response.item.label,
      statusLabel: 'Draft',
      system: authoredRouteStorySystem,
      values: session.initialValues
    })
    const markup = renderToStaticMarkup(preview)

    expect(markup).toContain('Weight')
    expect(markup).toContain('2 lb.')
    expect(markup).toContain('Value')
    expect(markup).toContain('10 gp')
  })

  it('resolves a selected equipment parent in create previews', () => {
    const parentResponse = authoredRouteStoryEquipmentParentResponse
    if (!parentResponse.item) throw new Error('Expected the equipment parent fixture.')

    const session = equipmentFormFactory.createSession?.({
      data: {
        system: authoredRouteStorySystem,
        systems: [systemListItem]
      },
      mode: 'create'
    })
    if (!session) throw new Error('Expected an equipment create session.')

    const queryClient = new QueryClient()
    queryClient.setQueryData(getEquipment(parentResponse.item.id).queryKey, parentResponse)
    const preview = session.renderPreview?.({
      domain: 'equipment',
      label: 'New Variant',
      statusLabel: 'Draft',
      system: authoredRouteStorySystem,
      values: {
        ...session.initialValues,
        category: 'VARIANT',
        parentEquipmentId: parentResponse.item.id
      }
    })
    const markup = renderToStaticMarkup(
      createElement(QueryClientProvider, { client: queryClient }, preview)
    )

    expect(markup).toContain('Weight')
    expect(markup).toContain('2 lb.')
    expect(markup).toContain('Value')
    expect(markup).toContain('10 gp')
  })
})

/** What the server hands back for a saved draft: the submitted JSON plus the draft's identity. */
function reopenSavedDraft(
  factory: (typeof authoredFormFactories)[keyof typeof authoredFormFactories],
  entered: object
) {
  const created = factory.createSession({ data: createData, mode: 'create' })
  const submitted: { id: string; label: string; systemId: string } = JSON.parse(
    JSON.stringify(created.normalizeForSubmit({ ...created.initialValues, ...entered }))
  )
  const subjectKind = factory.domain.toUpperCase()
  const session = factory.createSession({
    data: {
      draft: authoredDraftDtoSchema.parse({
        baseActiveUpdatedAt: null,
        draftState: 'DRAFT_ONLY',
        label: submitted.label,
        payload: { ...submitted, kind: subjectKind, status: 'DRAFT', userId: 'user-1' },
        publicId: 'unfinished',
        status: 'DRAFT',
        subjectId: submitted.id,
        subjectKind,
        systemId: submitted.systemId,
        userId: 'user-1'
      }),
      response: null,
      subjectId: submitted.id,
      system: authoredRouteStorySystem
    },
    mode: 'edit'
  })

  return { session, submitted }
}

function hasSystemId(value: unknown): value is { systemId: string } {
  return Boolean(
    value && typeof value === 'object' && 'systemId' in value && typeof value.systemId === 'string'
  )
}

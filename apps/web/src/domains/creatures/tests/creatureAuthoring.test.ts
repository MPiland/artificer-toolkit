import { afterEach, describe, expect, it, vi } from 'vitest'
import { DND5E_SYSTEM_ID } from '@artificer-toolkit/rules-runtime/systems/dnd5e/identity'
import { creatureAuthoredDtoSchema } from '@artificer-toolkit/schema/subjects/creature'
import {
  createEmptyCreature,
  normalizeCreatureForSubmit,
  toCreatureFormValues
} from '../creatureAuthoring.utils'

const generatedId = '00000000-0000-4000-8000-000000000001'
const darkvision60 = {
  senseDefinitionId: 'darkvision',
  range: { id: 'darkvision-range', rangeKind: 'DISTANCE', amount: 60, unit: 'FEET' }
} as const

describe('creature authoring helpers', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('creates creature drafts with no rules value chosen for the author', () => {
    vi.spyOn(crypto, 'randomUUID').mockReturnValue(generatedId)

    const draft = createEmptyCreature({ systemId: DND5E_SYSTEM_ID })
    for (const key of ['category', 'size', 'naturalArmorBonus', 'hitPoints'])
      expect(draft).not.toHaveProperty(key)
    expect(draft).toMatchObject({
      id: generatedId,
      label: '',
      status: 'DRAFT',
      systemId: DND5E_SYSTEM_ID,
      equipmentLoadout: [],
      abilityScores: {}
    })
  })

  it('normalizes creature payloads before submit', () => {
    const creature = createEmptyCreature({ systemId: DND5E_SYSTEM_ID })
    const normalized = normalizeCreatureForSubmit({
      ...creature,
      label: '  ',
      description: undefined
    })

    expect(normalized).toMatchObject({
      label: '',
      description: '',
      speeds: []
    })
  })

  it('adapts primitive authored arrays to editable rows and back', () => {
    const authored = normalizeCreatureForSubmit(createEmptyCreature({ systemId: DND5E_SYSTEM_ID }))
    const formValues = toCreatureFormValues({
      ...authored,
      tags: ['forest', 'ambush'],
      senses: [darkvision60],
      logisticsNotes: ['Requires a saddle.'],
      npcProfile: {
        bonds: ['Protects the village.'],
        flaws: ['Trusts too easily.'],
        ideals: ['Community.'],
        personalityTraits: ['Never names a source.']
      }
    })

    expect(formValues).toMatchObject({
      tags: [{ value: 'forest' }, { value: 'ambush' }],
      senses: [darkvision60],
      logisticsNotes: [{ value: 'Requires a saddle.' }],
      npcProfile: {
        bonds: [{ value: 'Protects the village.' }],
        flaws: [{ value: 'Trusts too easily.' }],
        ideals: [{ value: 'Community.' }],
        personalityTraits: [{ value: 'Never names a source.' }]
      }
    })

    const normalized = normalizeCreatureForSubmit({
      ...formValues,
      tags: [...(formValues.tags ?? []), { value: '  ' }]
    })

    expect(normalized).toMatchObject({
      tags: ['forest', 'ambush'],
      senses: [darkvision60],
      logisticsNotes: ['Requires a saddle.'],
      npcProfile: {
        bonds: ['Protects the village.'],
        flaws: ['Trusts too easily.'],
        ideals: ['Community.'],
        personalityTraits: ['Never names a source.']
      }
    })
  })

  it('preserves advanced equipment loadouts through guided-compatible normalization', () => {
    const formValues = toCreatureFormValues({
      ...normalizeCreatureForSubmit(createEmptyCreature({ systemId: DND5E_SYSTEM_ID })),
      features: [
        {
          id: '00000000-0000-4000-8000-000000000002',
          label: 'Sword',
          description: 'Makes a weapon attack.',
          section: 'ACTION',
          order: 1
        }
      ],
      equipmentLoadout: [
        {
          id: '00000000-0000-4000-8000-000000000003',
          equipmentId: '00000000-0000-4000-8000-000000000004',
          quantity: 1,
          useState: 'MAIN_HAND',
          attuned: false,
          actionFeatureIds: ['00000000-0000-4000-8000-000000000002']
        }
      ]
    })

    expect(normalizeCreatureForSubmit(formValues).equipmentLoadout).toEqual(
      formValues.equipmentLoadout
    )
  })

  it('creates schema-valid active creature defaults when required fields are selected', () => {
    vi.spyOn(crypto, 'randomUUID').mockReturnValue(generatedId)

    const creature = normalizeCreatureForSubmit({
      ...createEmptyCreature({ systemId: DND5E_SYSTEM_ID }),
      userId: 'user-1',
      label: 'River Hart',
      description: 'A sturdy beast.',
      creatureTypeId: 'beast',
      challengeRatingId: 'cr-1-4',
      category: 'BEAST',
      size: 'MEDIUM',
      naturalArmorBonus: 0,
      hitPoints: 11,
      abilityScores: {
        STRENGTH: 12,
        DEXTERITY: 14,
        CONSTITUTION: 12,
        INTELLIGENCE: 2,
        WISDOM: 12,
        CHARISMA: 6
      },
      cost: {
        amount: 75,
        currencyId: 'gold'
      },
      mountProfile: { mountType: 'CONTROLLED', riderCount: 1, notes: '' },
      features: [
        {
          id: 'trampling-charge',
          label: 'Trampling Charge',
          description: 'The hart charges a nearby target.',
          section: 'ACTION',
          order: 1
        }
      ]
    })

    expect(creatureAuthoredDtoSchema.parse(creature)).toMatchObject({
      id: generatedId,
      category: 'BEAST',
      cost: {
        amount: 75,
        currencyId: 'gold'
      },
      mountProfile: {
        mountType: 'CONTROLLED'
      },
      features: [{ section: 'ACTION' }]
    })
  })
})

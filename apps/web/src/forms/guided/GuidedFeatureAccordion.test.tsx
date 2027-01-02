import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { queryOptions } from '@tanstack/react-query'
import { useState } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { compactNodeRuntimeResponse } from '@artificer-toolkit/schema/api/nodeRuntimeTransport'
import { featureDtoSchema, type FeatureDto } from '@artificer-toolkit/schema/features/feature'
import { renderWithAppProviders } from '#test/renderWithAppProviders'
import { authoredRouteStorySystem } from '#domains/authoredRouteStory.fixtures'
import { playedVehicleFeature } from '#test/playedVehicleFeature'
import { createCharge } from './guidedCharge'
import { GuidedFeatureAccordion } from './GuidedFeatureAccordion'
import type { GuidedFeatureHolder } from './guidedFeature'

const mocks = vi.hoisted(() => ({ nodeRuntimeResolve: vi.fn() }))

vi.mock('#app/data/nodeRuntime/queries', () => ({
  getNodeRuntimeResolve: mocks.nodeRuntimeResolve
}))

const system = {
  ...authoredRouteStorySystem,
  skills: [
    { id: 'stealth-id', code: 'STEALTH', label: 'Stealth', governingAbilityDefinitionId: null }
  ],
  languages: [{ id: 'elvish-id', code: 'ELVISH', label: 'Elvish' }]
}

const darkvisionId = '00000000-0000-0000-000a-000100000000'

function optionsResponse(path: string, label: string, value: string) {
  return compactNodeRuntimeResponse({
    mapId: 'spellGrant',
    steps: [
      {
        id: 'step',
        label: 'Step',
        order: 0,
        sections: [
          {
            id: 'section',
            label: 'Section',
            order: 0,
            nodes: [
              {
                id: path,
                path: [path],
                label,
                visible: true,
                required: true,
                hiddenBehavior: 'KEEP',
                clearPaths: [],
                kind: 'INPUT',
                type: 'SELECT_MULTI',
                options: [{ label, value }],
                authoring: { exposure: 'author' }
              }
            ]
          }
        ]
      }
    ],
    clearPaths: [],
    scopes: []
  })
}

const description: FeatureDto = {
  id: 'feature-1',
  label: 'Night Hunter',
  description: 'You see and move like one of them.',
  section: 'TRAIT',
  order: 1
}

let saved: FeatureDto[] = []

function Harness({
  initial,
  holder,
  onAdvanced
}: {
  initial: FeatureDto[]
  holder?: GuidedFeatureHolder
  onAdvanced?: () => void
}) {
  const [features, setFeatures] = useState(initial)
  saved = features
  return (
    <GuidedFeatureAccordion
      features={features}
      holder={holder}
      system={system}
      onAdvanced={onAdvanced}
      onChange={setFeatures}
    />
  )
}

function renderStep(
  feature: Partial<FeatureDto> = {},
  props: { holder?: GuidedFeatureHolder; onAdvanced?: () => void } = {}
) {
  const user = userEvent.setup()
  renderWithAppProviders(<Harness initial={[{ ...description, ...feature }]} {...props} />)
  return user
}

type User = ReturnType<typeof userEvent.setup>

const givesCard = () => screen.getByRole('button', { name: /It gives them something/ })
const playCard = () => screen.getByRole('button', { name: /They use it in play/ })

async function pick(
  user: User,
  label: string,
  option: string | RegExp,
  scope: Pick<typeof screen, 'getByRole'> = screen
) {
  await user.click(scope.getByRole('combobox', { name: label }))
  await user.click(await screen.findByRole('option', { name: option }))
}

/** What would be saved, checked against the real contract. */
function savedFeature() {
  return featureDtoSchema.parse(saved[0])
}

type Grants = NonNullable<FeatureDto['grants']>

const senseGrant: NonNullable<Grants['senses']>[number] = {
  grantKind: 'SENSE_GRANT',
  id: 'sense-1',
  order: 1,
  selectionKind: 'GRANTED',
  scalingKind: 'NONE',
  authoringModeKind: 'SELECTED',
  senseIds: [darkvisionId],
  range: { id: 'sense-1-range', rangeKind: 'DISTANCE', amount: 60, unit: 'FEET' }
}

const anySkillGrant: NonNullable<Grants['proficiencies']>[number] = {
  grantKind: 'PROFICIENCY_GRANT',
  id: 'any-skill',
  order: 1,
  selectionKind: 'CHOSEN',
  count: 1,
  selectionDuplicatePolicy: 'UNIQUE',
  scalingKind: 'NONE',
  level: 'FULL',
  authoringModeKind: 'ALL',
  proficiencyKind: 'SKILL'
}

describe('GuidedFeatureAccordion', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.nodeRuntimeResolve.mockImplementation((input, enabled) =>
      queryOptions({
        queryKey: ['options', input],
        enabled,
        queryFn: async () =>
          input.mapId === 'spellGrant'
            ? optionsResponse('spellIds', 'Mage Hand', 'mage-hand-id')
            : optionsResponse('equipmentIds', "Thieves' Tools", 'thieves-tools-id')
      })
    )
  })

  it('is complete with only a name and a description', () => {
    renderStep()

    expect(givesCard()).toHaveAttribute('aria-pressed', 'false')
    expect(playCard()).toHaveAttribute('aria-pressed', 'false')
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument()
    expect(savedFeature()).toEqual(description)
  })

  it('writes a sense grant once the sense is chosen', async () => {
    const user = renderStep()

    await user.click(givesCard())
    await pick(user, 'What do they get?', /^Special sense/)
    expect(savedFeature().grants).toBeUndefined()

    await pick(user, 'Which sense?', 'Darkvision')

    expect(savedFeature().grants?.senses).toEqual([
      expect.objectContaining({
        grantKind: 'SENSE_GRANT',
        senseIds: [darkvisionId],
        range: expect.objectContaining({ amount: 60, unit: 'FEET' })
      })
    ])
  })

  it.each([
    ['Skill', 'Stealth', { proficiencyKind: 'SKILL', skillIds: ['stealth-id'] }],
    ['Language', 'Elvish', { proficiencyKind: 'LANGUAGE', languageIds: ['elvish-id'] }],
    [
      'Tool',
      "Thieves' Tools",
      { proficiencyKind: 'EQUIPMENT', category: 'TOOL', equipmentIds: ['thieves-tools-id'] }
    ]
  ])('writes a %s proficiency grant', async (kind, option, expected) => {
    const user = renderStep()

    await user.click(givesCard())
    await pick(user, 'What do they get?', /^Proficiency/)
    await pick(user, 'What kind?', kind)
    await pick(user, 'Which one?', option)

    expect(savedFeature().grants?.proficiencies).toEqual([
      expect.objectContaining({ selectionKind: 'GRANTED', level: 'FULL', ...expected })
    ])
  })

  it('writes a spell grant', async () => {
    const user = renderStep()

    await user.click(givesCard())
    await pick(user, 'What do they get?', /^Spell/)
    await pick(user, 'Which spell?', 'Mage Hand')

    expect(savedFeature().grants?.spells).toEqual([
      expect.objectContaining({ grantKind: 'SPELL_GRANT', spellIds: ['mage-hand-id'] })
    ])
  })

  it.each([
    ['Armor Class', { valueDomainCode: 'ARMOR_CLASS', domain: {} }],
    [
      'Wisdom saving throws',
      { valueDomainCode: 'SAVING_THROW_MODIFIER', domain: { ability: 'WISDOM' } }
    ]
  ])('writes a bonus to %s', async (target, expected) => {
    const user = renderStep()

    await user.click(givesCard())
    await pick(user, 'What do they get?', /^Bonus/)
    await pick(user, 'Bonus to', target)

    expect(savedFeature().grants?.modifiers).toEqual([
      expect.objectContaining({
        modifierKind: 'BONUS',
        payload: { valueKind: 'FIXED', amount: 1 },
        ...expected
      })
    ])
  })

  it('adds a second benefit and removes one without touching the other', async () => {
    const user = renderStep({ grants: { senses: [senseGrant] } })

    await user.click(screen.getByRole('button', { name: 'Add another benefit' }))
    const second = within(screen.getByRole('group', { name: 'Benefit 2' }))
    await pick(user, 'What do they get?', /^Bonus/, second)
    await pick(user, 'Bonus to', 'Hit Points', second)
    expect(savedFeature().grants?.senses).toEqual([senseGrant])
    expect(savedFeature().grants?.modifiers).toHaveLength(1)

    await user.click(screen.getByRole('button', { name: 'Remove benefit 1' }))

    expect(savedFeature().grants?.senses).toBeUndefined()
    expect(savedFeature().grants?.modifiers).toHaveLength(1)
  })

  it('keeps both cards on at once', async () => {
    const user = renderStep()

    await user.click(givesCard())
    await pick(user, 'What do they get?', /^Special sense/)
    await pick(user, 'Which sense?', 'Darkvision')
    await user.click(playCard())
    await pick(user, 'What happens?', 'Healing')
    await pick(user, 'What does it take to use?', 'Bonus action')
    await pick(user, 'How often?', 'Limited uses')

    expect(givesCard()).toHaveAttribute('aria-pressed', 'true')
    expect(playCard()).toHaveAttribute('aria-pressed', 'true')
    const feature = savedFeature()
    expect(feature.grants?.senses).toHaveLength(1)
    expect(feature.effects).toHaveLength(1)
    expect(feature.section).toBe('BONUS_ACTION')
    expect(feature.charges).toEqual(expect.objectContaining({ amount: 1 }))
  })

  it('turns the cards on from what was saved', () => {
    renderStep({ section: 'BONUS_ACTION', grants: { senses: [senseGrant] } })

    expect(givesCard()).toHaveAttribute('aria-pressed', 'true')
    expect(playCard()).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('combobox', { name: 'Which sense?' })).toHaveValue('Darkvision')
  })

  it('keeps grants it cannot show while editing others', async () => {
    const user = renderStep({ grants: { proficiencies: [anySkillGrant] } })

    expect(givesCard()).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByText('Some of this feature is edited in Advanced')).toBeInTheDocument()

    await user.click(givesCard())
    await pick(user, 'What do they get?', /^Proficiency/)
    await pick(user, 'What kind?', 'Skill')
    await pick(user, 'Which one?', 'Stealth')
    expect(savedFeature().grants?.proficiencies?.[0]).toEqual(anySkillGrant)
    expect(savedFeature().grants?.proficiencies).toHaveLength(2)

    await user.click(givesCard())
    await user.click(screen.getByRole('button', { name: 'Remove' }))

    expect(savedFeature().grants?.proficiencies).toEqual([anySkillGrant])
  })

  it('keeps a spell slot table while editing benefits', async () => {
    const spellSlots: Grants['spellSlots'] = { id: 'slots', resetKind: 'LONG_REST', levels: [] }
    const user = renderStep({ grants: { spellSlots } })

    expect(screen.getByText('Some of this feature is edited in Advanced')).toBeInTheDocument()
    await user.click(givesCard())
    await pick(user, 'What do they get?', /^Special sense/)
    await pick(user, 'Which sense?', 'Darkvision')
    expect(saved[0].grants?.spellSlots).toEqual(spellSlots)

    await user.click(screen.getByRole('button', { name: 'Remove benefit 1' }))

    expect(saved[0].grants).toEqual({ spellSlots })
  })

  it('keeps an action type and charge it does not edit', async () => {
    const charges = {
      ...createCharge(),
      scalingKind: 'PER_LEVEL' as const,
      levels: []
    }
    const user = renderStep({ section: 'LEGENDARY_ACTION', charges })

    await user.click(playCard())

    expect(screen.getByRole('combobox', { name: 'What does it take to use?' })).toBeDisabled()
    expect(saved[0]).toEqual({ ...description, section: 'LEGENDARY_ACTION', charges })
  })

  it('asks before turning off a card that holds entries', async () => {
    const user = renderStep({ grants: { senses: [senseGrant] } })

    await user.click(givesCard())
    expect(screen.getByRole('button', { name: 'Keep' })).toHaveFocus()
    await user.click(screen.getByRole('button', { name: 'Keep' }))
    expect(savedFeature().grants?.senses).toEqual([senseGrant])
    expect(givesCard()).toHaveFocus()

    await user.click(givesCard())
    await user.click(screen.getByRole('button', { name: 'Remove' }))

    expect(savedFeature().grants).toBeUndefined()
    expect(givesCard()).toHaveAttribute('aria-pressed', 'false')
  })

  it('turns an untouched card off without asking', async () => {
    const user = renderStep()

    await user.click(playCard())
    await user.click(playCard())

    expect(screen.queryByRole('button', { name: 'Keep' })).not.toBeInTheDocument()
    expect(playCard()).toHaveAttribute('aria-pressed', 'false')
  })

  it('offers Advanced for anything it does not cover', async () => {
    const onAdvanced = vi.fn()
    const user = renderStep({}, { onAdvanced })

    await user.click(screen.getByRole('button', { name: 'Open in Advanced' }))

    expect(onAdvanced).toHaveBeenCalledOnce()
  })

  it('offers a creature only the benefit its stat block applies', async () => {
    const user = renderStep({}, { holder: 'creature' })

    expect(screen.getByText('Should the stat block handle any of it?')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /It gives the creature a spell/ }))
    await pick(user, 'Which spell?', 'Mage Hand')

    expect(savedFeature().grants?.spells).toHaveLength(1)
  })

  it('asks nothing of a vehicle feature, and keeps what one already does in play (D250)', async () => {
    const { id, order, ...played } = playedVehicleFeature
    const user = renderStep(played, { holder: 'vehicle' })

    expect(screen.getByDisplayValue(playedVehicleFeature.label)).toBeInTheDocument()
    expect(screen.queryByText('Should the stat block handle any of it?')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /It is used in play/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /It gives/ })).not.toBeInTheDocument()
    expect(screen.queryByText(/Used in play|Advanced/)).not.toBeInTheDocument()

    await user.type(screen.getByDisplayValue(playedVehicleFeature.label), ' of Oak')
    expect(savedFeature()).toEqual({
      ...playedVehicleFeature,
      id: description.id,
      order: description.order,
      section: description.section,
      label: 'Healing Prow of Oak'
    })
  })
})

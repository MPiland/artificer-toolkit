import { cleanup, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import {
  projectGm,
  projectPlayerEncounterProjection
} from '@artificer-toolkit/rules-runtime/encounterProjection'
import {
  characterActor,
  installedSrdCreature,
  srdActorRules,
  srdCondition,
  srdCreatureActor,
  srdEncounterState,
  testUuid
} from '@artificer-toolkit/rules-runtime/testing/dnd5eSrdEncounter'
import type { EncounterGmActorDto } from '@artificer-toolkit/schema/api/encounterData'
import type { HealthDisplayLevelDto } from '@artificer-toolkit/schema/api/healthDisplay'
import type { CampaignSceneStateDto } from '@artificer-toolkit/schema/api/vttScenes'
import { goblin } from '@artificer-toolkit/source-data/srd/creatures/goblin.js'
import { srdSystemRecord } from '@artificer-toolkit/source-data/srd/vocabulary.js'
import { renderWithAppProviders } from '../../../test/renderWithAppProviders'
import { tabletopLiveScene } from './CampaignTabletop.stories.fixtures'
import { CampaignVttTokenCard } from './CampaignVttTokenCard'
import { buildVttTokenCard } from './vttTokenCard.model'
import { buildVttTokenPresentations } from './vttTokenPresentation.model'

const GOBLIN = testUuid(0xc1)
const ARIA = testUuid(0xc2)
const ARIA_CHARACTER = testUuid(0xc3)
const PLAYER = testUuid(0xc4)
const OTHER_PLAYER = testUuid(0xc5)

/** A real GM projection of a hurt, Prone goblin and a hurt Character. */
function gmProjection({
  encounterDefault = 'HIDDEN',
  override = null,
  goblinHitPoints = 3
}: {
  encounterDefault?: HealthDisplayLevelDto
  override?: HealthDisplayLevelDto | null
  goblinHitPoints?: number
} = {}) {
  const actors = [
    {
      ...srdCreatureActor({
        id: GOBLIN,
        creature: installedSrdCreature(goblin),
        currentHitPoints: goblinHitPoints,
        conditionIds: [srdCondition('Prone')]
      }),
      gmNotes: 'Carries the vault key',
      healthDisplay: override
    },
    characterActor({ id: ARIA, characterId: ARIA_CHARACTER })
  ]
  return projectGm(
    {
      ...srdEncounterState({ actors, currentActorId: null }),
      actors,
      initiativeRoundState: null,
      healthDisplayDefault: encounterDefault
    },
    srdActorRules(actors),
    new Map([
      [
        ARIA_CHARACTER,
        {
          current: 9,
          temporary: 0,
          maximum: 24,
          conditions: [],
          consequences: [],
          deathSaves: { successes: 0, failures: 0, stable: false },
          dead: false
        }
      ]
    ])
  )
}

type Gm = ReturnType<typeof gmProjection>

function playerProjection(
  gm: Gm,
  { viewer = PLAYER, ariaHealth = 'HIDDEN' as HealthDisplayLevelDto } = {}
) {
  return projectPlayerEncounterProjection(gm, {
    userId: viewer,
    characters: new Map([[ARIA_CHARACTER, { ownerUserId: PLAYER, health: ariaHealth }]]),
    unseenActorIds: new Set(),
    unseenConditionTypeIds: new Set()
  })
}

function cardFor(
  encounter: Gm | ReturnType<typeof playerProjection>,
  actorId: string,
  gmPreview = false
) {
  const actor = encounter.actors.find(({ id }) => id === actorId)!
  const scene: CampaignSceneStateDto = {
    ...tabletopLiveScene,
    tokens: [
      {
        ...tabletopLiveScene.tokens[0]!,
        label: actor.label,
        controlledByUserIds: []
      }
    ]
  }
  const tokenId = scene.tokens[0]!.id
  const presentation = buildVttTokenPresentations({
    actorIdByTokenId: new Map([[tokenId, actorId]]),
    boundTokenControl: new Map(),
    conditionTypes: srdSystemRecord.conditionTypes,
    currentUserId: PLAYER,
    encounter,
    gmPreview,
    pending: null,
    scene
  })[tokenId]!
  const card = buildVttTokenCard({
    actor,
    damageTypes: srdSystemRecord.damageTypes,
    label: actor.label,
    presentation
  })
  return { card, presentation }
}

const renderCard = (card: ReturnType<typeof cardFor>['card'], targetText: string | null = null) => (
  <CampaignVttTokenCard card={card} targetText={targetText} tokenRect={() => undefined} />
)

function shown(encounter: Parameters<typeof cardFor>[0], actorId: string) {
  cleanup()
  const { card, presentation } = cardFor(encounter, actorId)
  renderWithAppProviders(renderCard(card))
  const region = screen.getByRole('region', { name: `${card.name} statuses` })
  return { region, presentation, text: region.textContent ?? '' }
}

/** Nothing a player is never sent, and no hint of it in what the token itself says or paints. */
function expectNoGmFacts({ region, presentation, text }: ReturnType<typeof shown>) {
  expect(text).not.toMatch(/Armor|Speed|to hit|1d6|Scimitar|vault key|temporary|Fled|Hidden/i)
  expect(within(region).queryByRole('list', { name: 'Attacks' })).toBeNull()
  expect(presentation.accessibleDescription).not.toMatch(/Wounded|Bloodied|Critical|\d/)
}

describe('CampaignVttTokenCard', () => {
  it('shows the GM hit points, armor, speed, each attack and the conditions', () => {
    const { region, text } = shown(gmProjection(), GOBLIN)

    expect(text).toContain('Hit points3 of 7')
    expect(text).toContain('Armor 15')
    expect(text).toContain('Speed 30 ft.')
    const attacks = within(region).getByRole('list', { name: 'Attacks' })
    expect(
      within(attacks)
        .getAllByRole('listitem')
        .map((item) => item.textContent)
    ).toEqual(['Scimitar+4 to hit, 1d6 + 2 slashing', 'Shortbow+4 to hit, 1d6 + 2 piercing'])
    expect(text).toContain('Prone')
    expect(
      within(region)
        .getByRole('progressbar', { name: 'Goblin health' })
        .getAttribute('aria-valuenow')
    ).toBe(String((3 / 7) * 100))
  })

  it('shows temporary hit points only above zero and omits damage the data lacks', () => {
    const gm = gmProjection()
    const actors = gm.actors.map((actor) =>
      actor.id === GOBLIN
        ? {
            ...actor,
            tempHitPoints: 5,
            features: actor.features.map(({ attacks: _attacks, ...feature }) => feature)
          }
        : actor
    )
    const { text } = shown({ ...gm, actors }, GOBLIN)

    expect(text).toContain('5 temporary hit points')
    expect(text).toContain('+4 to hit')
    expect(text).not.toContain('1d6')
  })

  it('gives a GM Character no armor, speed or attack rows', () => {
    const { region, text } = shown(gmProjection(), ARIA)

    expect(text).toContain('Hit points9 of 24')
    expect(text).not.toMatch(/Armor|Speed|to hit|—/)
    expect(within(region).queryByRole('list', { name: 'Attacks' })).toBeNull()
  })

  it('shows a player no health at all while it is hidden', () => {
    const view = shown(playerProjection(gmProjection()), GOBLIN)

    expect(view.text).toContain('Prone')
    expect(view.text).not.toMatch(/\d|Hurt|Bloodied|Near death|health|Hit points/i)
    expect(within(view.region).queryByRole('progressbar')).toBeNull()
    expectNoGmFacts(view)
  })

  it('shows a player only the words at the descriptive level', () => {
    const view = shown(playerProjection(gmProjection({ encounterDefault: 'DESCRIPTIVE' })), GOBLIN)

    expect(view.text).toContain('Bloodied')
    expect(view.text).not.toMatch(/\d|Hit points/)
    expect(within(view.region).queryByRole('progressbar')).toBeNull()
    expectNoGmFacts(view)
  })

  it('shows a player only a coarse bar at the bar level', () => {
    const view = shown(playerProjection(gmProjection({ encounterDefault: 'BAR' })), GOBLIN)

    const bar = within(view.region).getByRole('progressbar', { name: 'Goblin health' })
    // 3 of 7 is sent as the nearest twentieth.
    expect(Number(bar.getAttribute('aria-valuenow'))).toBeCloseTo(45)
    // A screen reader hears that same coarse ratio and nothing finer.
    expect(bar.getAttribute('aria-valuetext')).toBe('45%')
    expect(view.text).not.toMatch(/\d|Bloodied|Hurt|Hit points/)
    expectNoGmFacts(view)
  })

  it('shows a player only the numbers at the exact level', () => {
    const view = shown(playerProjection(gmProjection({ encounterDefault: 'EXACT' })), GOBLIN)

    expect(view.text).toContain('HP 3/7')
    expect(view.text).not.toMatch(/Bloodied|Hurt|Armor|Speed/)
    expect(within(view.region).queryByRole('progressbar')).toBeNull()
    expectNoGmFacts({ ...view, text: view.text.replace('HP 3/7', '') })
  })

  it("lets the GM's override for one creature beat the Encounter default either way", () => {
    const revealed = shown(playerProjection(gmProjection({ override: 'EXACT' })), GOBLIN)
    expect(revealed.text).toContain('HP 3/7')

    const hidden = shown(
      playerProjection(gmProjection({ encounterDefault: 'EXACT', override: 'HIDDEN' })),
      GOBLIN
    )
    expect(hidden.text).not.toMatch(/\d/)
    expectNoGmFacts(hidden)
  })

  it("follows another player's own health setting for their Character", () => {
    const gm = gmProjection({ encounterDefault: 'EXACT' })
    const hidden = shown(playerProjection(gm, { viewer: OTHER_PLAYER }), ARIA)
    expect(hidden.text).not.toMatch(/\d|Bloodied|Hurt/)
    expectNoGmFacts(hidden)

    const open = shown(
      playerProjection(gm, { viewer: OTHER_PLAYER, ariaHealth: 'DESCRIPTIVE' }),
      ARIA
    )
    expect(open.text).toContain('Bloodied')
    expect(open.text).not.toMatch(/\d/)
    expectNoGmFacts(open)
  })

  it("shows the viewer's own Character its exact health and no other statistics", () => {
    const view = shown(playerProjection(gmProjection()), ARIA)

    expect(view.text).toContain('HP 9/24')
    expect(view.text).not.toMatch(/Armor|Speed|to hit/)
  })

  it('follows the next projection when the GM changes what players see', () => {
    const view = (encounterDefault: HealthDisplayLevelDto) =>
      renderCard(cardFor(playerProjection(gmProjection({ encounterDefault })), GOBLIN).card)
    const { rerender } = renderWithAppProviders(view('DESCRIPTIVE'))
    const region = () => screen.getByRole('region', { name: 'Goblin statuses' })
    expect(region().textContent).toContain('Bloodied')

    rerender(view('EXACT'))
    expect(region().textContent).toContain('HP 3/7')
    expect(region().textContent).not.toContain('Bloodied')

    rerender(view('HIDDEN'))
    expect(region().textContent).not.toMatch(/\d|Bloodied/)
  })

  it('shows everyone a defeated creature', () => {
    const gm = gmProjection({ goblinHitPoints: 0 })
    const actors = gm.actors.map((actor) =>
      actor.id === GOBLIN ? { ...actor, defeated: true } : actor
    )

    expect(shown(playerProjection({ ...gm, actors }), GOBLIN).text).toContain('Defeated')
  })

  it('keeps the targeting readout announced inside the card', () => {
    renderWithAppProviders(renderCard(cardFor(gmProjection(), GOBLIN).card, 'Goblin: 5 ft'))

    const readout = screen.getByRole('status')
    expect(readout.textContent).toBe('Goblin: 5 ft')
    expect(readout.getAttribute('aria-live')).toBe('polite')
  })

  it('paints no GM-only health or morale for a GM previewing as a player', () => {
    const gm = gmProjection()
    const fled: EncounterGmActorDto['morale'] = {
      commandId: testUuid(0xc6),
      definitionId: testUuid(0xc7),
      triggerKind: 'INDIVIDUAL_REDUCED_TO_HALF',
      scope: 'SUBJECT',
      rollerActorId: GOBLIN,
      groupLeaderActorId: null,
      save: null,
      proposed: 'FLEE',
      disposition: 'FLEE',
      firedTriggerKinds: ['INDIVIDUAL_REDUCED_TO_HALF']
    }
    const actors = gm.actors.map((actor) =>
      actor.id === GOBLIN ? { ...actor, morale: fled } : actor
    )
    const player = cardFor(playerProjection(gm), GOBLIN).presentation
    const preview = cardFor({ ...gm, actors }, GOBLIN, true).presentation

    expect(preview.statuses).toEqual(player.statuses)
    expect(preview.fillColor).toBe(player.fillColor)
    expect(preview.accessibleDescription).toBe(player.accessibleDescription)
    // Outside the preview the same token is painted by its health and morale.
    expect(
      cardFor({ ...gm, actors }, GOBLIN).presentation.statuses.map(({ label }) => label)
    ).toContain('Fled')
    expect(cardFor(gm, GOBLIN).presentation.fillColor).not.toBe(player.fillColor)
  })

  it('names a token with no actor and nothing else', () => {
    const card = buildVttTokenCard({
      actor: undefined,
      damageTypes: undefined,
      label: 'Barrel',
      presentation: undefined
    })
    renderWithAppProviders(renderCard(card))

    expect(screen.getByRole('region', { name: 'Barrel statuses' }).textContent).toBe('Barrel')
  })
})

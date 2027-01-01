import type { FeatureAuthored } from '@artificer-toolkit/shared/authored'
import type {
  CharacterAuthored,
  EquipmentAuthored,
  FeatAuthored
} from '@artificer-toolkit/shared/subjects/authored'
import { acolyte } from '@artificer-toolkit/source-data/srd/backgrounds/acolyte.js'
import { signetRing } from '@artificer-toolkit/source-data/srd/equipment/signet-ring.js'
import { sourceTraitRestriction } from '@artificer-toolkit/source-data/srd/classes/mechanics.js'
import { human } from '@artificer-toolkit/source-data/srd/races/human.js'
import { adultBlackDragon } from '@artificer-toolkit/source-data/srd/creatures/adult-black-dragon.js'
import { describe, expect, it } from 'vitest'

import { resourceOwner } from '../character/characterNativeActionResources.js'
import { encounterFailedSaveChoicePin } from '../encounterFailedSaveChoice.js'
import { hasFailedSaveUseLeft } from '../encounterFailedSaveDiscovery.js'
import { buildMovementTarget } from '../encounterMovementTargets.js'
import {
  fixtureSheetPools,
  prepareFixtureBuilder,
  prepareFixtureSheet,
  readyFighterFixture,
  system
} from '../testing/characterContextFixtures.js'
import {
  CAMPAIGN_ID,
  SRD_SYSTEM_ID,
  characterActor,
  installedSrdCreature,
  srdCreatureActor,
  testUuid
} from '../testing/dnd5eSrdEncounter.js'
import {
  discoverCreatureFailedSave,
  discoverTargetFailedSave,
  failedSaveSuccessGrant
} from '../testing/failedSaveSuccess.js'

/**
 * RULES-9.T4: a failed save offers every source that turns it into a success, a Character's and a
 * Creature's alike, each with the uses of its own pool.
 */

const MAGICAL = { creatureTypeIds: [], traits: ['MAGICAL'] }
const ACTOR_ID = testUuid(0xfa01)

type Charges = NonNullable<FeatAuthored['charges']>
const uses = (part: number, amount: number): Charges => ({
  id: testUuid(part),
  limitKind: 'FIXED_AMOUNT',
  scalingKind: 'NONE',
  resetKind: 'LONG_REST',
  amount
})

/** Limits a grant to saves against magic, as an author restricts any other modifier. */
const againstMagic = (part: number) =>
  sourceTraitRestriction((entry) => testUuid(part + entry), 'INCLUDE', ['MAGICAL'])

function feature(
  part: number,
  label: string,
  charges: Charges | null = uses(part + 1, 1),
  restrictions?: ReturnType<typeof againstMagic>
): FeatureAuthored {
  return {
    id: testUuid(part),
    label,
    description: 'Homebrew: succeed on a failed save.',
    order: part,
    ...(charges ? { charges } : {}),
    grants: { modifiers: [failedSaveSuccessGrant(testUuid(part + 2), restrictions)] }
  }
}

const feat: FeatAuthored = {
  id: testUuid(0xfe00),
  label: 'Iron Will',
  description: 'Homebrew feat.',
  userId: testUuid(0xfe09),
  systemId: SRD_SYSTEM_ID,
  charges: uses(0xfe01, 1),
  grants: { modifiers: [failedSaveSuccessGrant(testUuid(0xfe02))] }
}

const OPTION_ID = testUuid(0xf020)
const chooser: FeatureAuthored = {
  id: testUuid(0xf010),
  label: 'Discipline',
  description: 'Pick one.',
  order: 1,
  optionChoices: [{ level: 1, count: 1 }],
  options: [
    { ...feature(0xf020, 'Discipline of Will'), order: 0 },
    { id: testUuid(0xf030), label: 'Another', description: 'Another option.', order: 1 }
  ]
}

const talisman: EquipmentAuthored = {
  ...signetRing,
  id: testUuid(0xf100),
  label: 'Talisman of Will',
  charges: uses(0xf101, 2),
  modifiers: [failedSaveSuccessGrant(testUuid(0xf102))]
}

type Setup = {
  classFeatures?: readonly FeatureAuthored[]
  raceFeatures?: readonly FeatureAuthored[]
  backgroundFeatures?: readonly FeatureAuthored[]
  feat?: boolean
  item?: EquipmentAuthored
}

/** The homebrew Fighter with what the test gives it, and what its failed save is offered. */
async function heldBy(setup: Setup) {
  const fixture = readyFighterFixture()
  const [fighter] = fixture.documents.CLASS
  const [background] = fixture.documents.BACKGROUND
  const documents = {
    ...fixture.documents,
    CLASS: [{ ...fighter!, features: [...(setup.classFeatures ?? [])] }],
    RACE: [{ ...human, features: [...(setup.raceFeatures ?? [])] }],
    BACKGROUND: [{ ...acolyte, ...background, features: [...(setup.backgroundFeatures ?? [])] }],
    FEAT: [feat],
    EQUIPMENT: [...fixture.documents.EQUIPMENT, ...(setup.item ? [setup.item] : [])]
  }
  const authored = setup.item
    ? {
        ...fixture.character,
        state: {
          ...fixture.character.state,
          equipment: {
            ...fixture.character.state.equipment,
            inventory: [
              { id: 'worn-item', equipmentId: setup.item.id, quantity: 1, equipped: true }
            ]
          }
        }
      }
    : fixture.character
  const classId = fighter!.id
  const acquisitions: CharacterAuthored['intent']['featureAcquisitions'] = [
    ...(setup.classFeatures?.includes(chooser)
      ? [
          {
            id: testUuid(0xf500),
            featureId: chooser.id,
            source: { kind: 'CLASS' as const, classId, classLevel: 1 },
            timing: { kind: 'CLASS_LEVEL' as const, classId, classLevel: 1 },
            selections: [
              { selectionKey: 'options', values: [{ kind: 'IDS' as const, ids: [OPTION_ID] }] }
            ]
          }
        ]
      : []),
    ...(setup.feat
      ? [
          {
            id: testUuid(0xf501),
            featureId: feat.id,
            source: { kind: 'FEAT' as const, featId: feat.id },
            timing: { kind: 'IMMEDIATE' as const }
          }
        ]
      : [])
  ]
  const { character } = await prepareFixtureBuilder({
    character: {
      ...authored,
      intent: { ...authored.intent, featureAcquisitions: acquisitions }
    },
    documents
  })
  const actor = characterActor({ id: ACTOR_ID, characterId: character.id })
  return async (
    input: {
      used?: Readonly<Record<string, number>>
      saveSource?: typeof MAGICAL
      answering?: boolean
    } = {}
  ) => {
    const fresh = await prepareFixtureSheet({ character, documents })
    const resourceUsage = fresh.ruleEvaluation.output.resources.flatMap((pool) => {
      const label = fixtureSheetPools(fresh).label(pool.poolId)
      const used = label === undefined ? undefined : input.used?.[label]
      return used === undefined ? [] : [{ owner: resourceOwner(pool), used }]
    })
    const sheet = await prepareFixtureSheet({ character, documents, resourceUsage })
    return discoverTargetFailedSave({
      target: buildMovementTarget({
        actor,
        activeEffects: [],
        characterFacts: {
          active: { id: character.id, checksum: 'a'.repeat(64), play: { streamVersion: 4 } },
          character: sheet.prepared.character,
          campaignContext: { conditions: [], adjustments: [], attunementSlotOverride: null },
          prepared: sheet.prepared,
          ruleEvaluation: sheet.ruleEvaluation
        },
        campaignId: CAMPAIGN_ID,
        gameSystemId: system.id
      }),
      actors: [],
      poolLabel: fixtureSheetPools(sheet).label,
      saveSource: input.saveSource,
      answering: input.answering
    })
  }
}

const offers = (candidate: Awaited<ReturnType<typeof discoverTargetFailedSave>>) =>
  candidate?.uses.map(({ label, source, cost, used, maximum }) => ({
    label,
    kind: source.kind,
    cost,
    used,
    maximum
  })) ?? null

describe('what a Character may turn a failed save into a success with', () => {
  it.each<{ from: string; label: string; maximum: number; setup: Setup }>([
    {
      from: 'a class feature',
      label: 'Indomitable Will',
      maximum: 1,
      setup: { classFeatures: [feature(0xf200, 'Indomitable Will')] }
    },
    {
      from: 'a chosen feature option',
      label: 'Discipline of Will',
      maximum: 1,
      setup: { classFeatures: [chooser] }
    },
    { from: 'a feat', label: 'Iron Will', maximum: 1, setup: { feat: true } },
    {
      from: 'a race',
      label: 'Stubborn Folk',
      maximum: 1,
      setup: { raceFeatures: [feature(0xf300, 'Stubborn Folk')] }
    },
    {
      from: 'a background',
      label: 'Hard Years',
      maximum: 1,
      setup: { backgroundFeatures: [feature(0xf400, 'Hard Years')] }
    },
    { from: 'an item', label: 'Talisman of Will charges', maximum: 2, setup: { item: talisman } }
  ])('offers $from its own pool', async ({ label, maximum, setup }) => {
    const discover = await heldBy(setup)
    expect(offers(await discover())).toEqual([
      { label, kind: 'CHARACTER_POOL', cost: 1, used: 0, maximum }
    ])
  })

  it('offers two sources together, each with its own uses, and leaves out one with none left', async () => {
    const discover = await heldBy({
      classFeatures: [feature(0xf200, 'Indomitable Will', uses(0xf201, 3))],
      feat: true
    })
    const both = (await discover({ used: { 'Indomitable Will': 1 } }))!
    const pin = encounterFailedSaveChoicePin(both)
    expect(pin.options.map(({ label, remaining }) => ({ label, remaining }))).toEqual(
      expect.arrayContaining([
        { label: 'Indomitable Will', remaining: 2 },
        { label: 'Iron Will', remaining: 1 }
      ])
    )
    expect(new Set(pin.options.map(({ useOptionId }) => useOptionId)).size).toBe(2)
    expect(pin.character).toMatchObject({ streamVersion: 4 })
    expect(pin.character?.pools.map(({ used }) => used)).toEqual(expect.arrayContaining([1, null]))

    const left = (await discover({ used: { 'Iron Will': 1 } }))!
    expect(encounterFailedSaveChoicePin(left).options.map(({ label }) => label)).toEqual([
      'Indomitable Will'
    ])
  })

  it('offers nothing when no source has a use left, and still reads them to answer an offer', async () => {
    const discover = await heldBy({ feat: true })
    expect(await discover({ used: { 'Iron Will': 1 } })).toBeNull()
    const answering = (await discover({ used: { 'Iron Will': 1 }, answering: true }))!
    expect(answering.uses.some(hasFailedSaveUseLeft)).toBe(false)
  })

  it('counts uses that grow with the Character', async () => {
    const discover = await heldBy({
      classFeatures: [
        feature(0xf200, 'Nimble Will', {
          id: testUuid(0xf201),
          limitKind: 'ABILITY_MODIFIER',
          scalingKind: 'NONE',
          resetKind: 'LONG_REST',
          ability: 'DEXTERITY',
          min: 1
        })
      ]
    })
    // Dexterity 14, and 1 more from the Human: a +2 modifier.
    expect(offers(await discover())).toMatchObject([{ label: 'Nimble Will', maximum: 2 }])
  })

  it('offers a source limited to magic only against magic', async () => {
    const discover = await heldBy({
      classFeatures: [feature(0xf200, 'Spell Breaker', uses(0xf201, 1), againstMagic(0xf210))]
    })
    expect(await discover()).toBeNull()
    expect(offers(await discover({ saveSource: MAGICAL }))).toMatchObject([
      { label: 'Spell Breaker' }
    ])
  })

  it('offers nothing for a modifier whose source has no uses', async () => {
    const discover = await heldBy({ classFeatures: [feature(0xf200, 'Endless Will', null)] })
    expect(await discover()).toBeNull()
  })
})

describe('what a Creature may turn a failed save into a success with', () => {
  const creature = (features: readonly FeatureAuthored[], featureCharges = {}) =>
    srdCreatureActor({
      id: ACTOR_ID,
      creature: { ...installedSrdCreature(adultBlackDragon), features: [...features] },
      featureCharges
    })

  it('offers two Features together instead of failing', async () => {
    const actor = creature([feature(0xf200, 'Stubborn Hide'), feature(0xf300, 'Old Soul')])
    expect(offers(await discoverCreatureFailedSave(actor))).toEqual([
      { label: 'Stubborn Hide', kind: 'CREATURE_FEATURE', cost: 1, used: 0, maximum: 1 },
      { label: 'Old Soul', kind: 'CREATURE_FEATURE', cost: 1, used: 0, maximum: 1 }
    ])
  })

  it('honours the same restriction a Character’s source does', async () => {
    const actor = creature([
      feature(0xf200, 'Spell Breaker', uses(0xf201, 1), againstMagic(0xf210))
    ])
    expect(await discoverCreatureFailedSave(actor)).toBeNull()
    expect(offers(await discoverCreatureFailedSave(actor, { saveSource: MAGICAL }))).toMatchObject([
      { label: 'Spell Breaker' }
    ])
  })
})

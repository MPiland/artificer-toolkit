import type { AuthoredPublicationDocument } from '@artificer-toolkit/schema/api/authoredPublication'
import { facetDtoSchema } from '@artificer-toolkit/schema/shared/facet'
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
import { failedSavePublicationCapabilityRegistry } from '../platformEncounterPolicy.js'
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
) {
  return {
    id: testUuid(part),
    label,
    description: 'Homebrew: succeed on a failed save.',
    order: part,
    ...(charges ? { charges } : {}),
    grants: { modifiers: [failedSaveSuccessGrant(testUuid(part + 2), restrictions)] }
  } satisfies FeatureAuthored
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

/** Gives its holder the feat. */
const featTraining: FeatureAuthored = {
  id: testUuid(0xf502),
  label: 'Feat Training',
  description: 'Homebrew: you gain a feat.',
  order: 0,
  grants: {
    feats: [
      {
        id: testUuid(0xf501),
        grantKind: 'FEAT_GRANT',
        selectionKind: 'GRANTED',
        scalingKind: 'NONE',
        authoringModeKind: 'SELECTED',
        featIds: [feat.id],
        order: 0
      }
    ]
  }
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
    BACKGROUND: [
      {
        ...acolyte,
        ...background,
        features: [...(setup.backgroundFeatures ?? []), ...(setup.feat ? [featTraining] : [])]
      }
    ],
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
    const pin = encounterFailedSaveChoicePin(both, null)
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
    expect(encounterFailedSaveChoicePin(left, null).options.map(({ label }) => label)).toEqual([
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

/** A restriction with one condition on a holder of `subject`'s kind; without a code, `payload` says its kind. */
const condition = (
  subject: 'CHARACTER' | 'CREATURE' | 'EQUIPMENT',
  predicateCode: string | null,
  payload: Record<string, unknown> = {}
) =>
  facetDtoSchema.parse({
    id: testUuid(0xf600),
    groups: [
      {
        id: testUuid(0xf601),
        order: 0,
        contexts: [
          {
            id: testUuid(0xf602),
            order: 0,
            subject,
            authoringModeKind: 'ALL',
            conditions: [
              {
                id: testUuid(0xf603),
                order: 0,
                constraint: 'INCLUDE',
                ...(predicateCode ? { kind: 'PREDICATE', predicateCode } : {}),
                ...payload
              }
            ]
          }
        ]
      }
    ]
  }) as ReturnType<typeof againstMagic>

const failedSaveSuccessRefusals =
  failedSavePublicationCapabilityRegistry.require(SRD_SYSTEM_ID).refusals

/** What publication reads of a document that grants the modifier. */
const publishing = (subjectKind: AuthoredPublicationDocument['subjectKind'], document: object) =>
  ({ subjectKind, document }) as AuthoredPublicationDocument

describe('publishing what turns a failed save into a success (RULES-9.T4a)', () => {
  it.each([
    { limit: 'being able to act', restriction: condition('CHARACTER', 'CAN_ACT'), offered: true },
    { limit: 'a free hand', restriction: condition('CHARACTER', 'FREE_HAND'), offered: true },
    { limit: 'magic', restriction: againstMagic(0xf610), offered: true },
    {
      limit: 'an enemy near the target, which only an attack reads',
      restriction: condition('EQUIPMENT', 'ENEMY_NEAR_TARGET', {
        distance: { amount: 5, unit: 'FEET' }
      }),
      offered: false
    },
    {
      limit: 'an item being worn, on a feature no item grants',
      restriction: condition('CHARACTER', 'WHILE_SOURCE_EQUIPPED'),
      offered: false
    },
    {
      limit: 'a Creature holder',
      restriction: condition('CREATURE', 'CAN_ACT'),
      offered: false
    }
  ])(
    'lets a Character source be limited to $limit only when play offers it',
    async ({ restriction, offered }) => {
      const held = feature(0xf200, 'Limited Will', uses(0xf201, 1), restriction)
      const discover = await heldBy({ classFeatures: [held] })
      expect((await discover({ saveSource: MAGICAL })) !== null).toBe(offered)
      expect(
        failedSaveSuccessRefusals(publishing('CLASS', { features: [held] })).map(({ path }) => path)
      ).toEqual(offered ? [] : [['features', 0, 'grants', 'modifiers', 0, 'restrictions']])
    }
  )

  it.each([
    {
      limit: 'having a Creature',
      restriction: condition('CHARACTER', null, {
        kind: 'EXISTS',
        relationCode: 'CREATURE',
        authoringModeKind: 'ALL'
      })
    },
    {
      limit: 'another weapon used this turn',
      restriction: condition('CHARACTER', 'ATTACK_ACTION_OTHER_WEAPON', {
        authoringModeKind: 'ALL'
      })
    }
  ])('cannot be limited to $limit, which no modifier reads', async ({ restriction }) => {
    const held = feature(0xf200, 'Limited Will', uses(0xf201, 1), restriction)
    await expect(heldBy({ classFeatures: [held] })).rejects.toThrow(
      "cannot be used in a modifier's Restrictions."
    )
  })

  it.each<{ from: string; held: FeatureAuthored; offered: boolean }>([
    { from: 'a fixed number of uses', held: feature(0xf200, 'Stubborn Hide'), offered: true },
    {
      from: 'uses from an ability modifier',
      held: feature(0xf200, 'Stubborn Hide', {
        id: testUuid(0xf201),
        limitKind: 'ABILITY_MODIFIER',
        scalingKind: 'NONE',
        resetKind: 'LONG_REST',
        ability: 'CONSTITUTION'
      }),
      offered: true
    },
    {
      from: 'uses from a character level, which a Creature does not have',
      held: feature(0xf200, 'Stubborn Hide', {
        id: testUuid(0xf201),
        limitKind: 'CHARACTER_LEVEL',
        scalingKind: 'NONE',
        resetKind: 'LONG_REST'
      }),
      offered: false
    },
    { from: 'no uses', held: feature(0xf200, 'Stubborn Hide', null), offered: false },
    {
      from: 'an option of a Feature',
      held: {
        ...feature(0xf200, 'Choices', null),
        grants: {},
        options: [feature(0xf300, 'Stubborn Hide')]
      },
      offered: false
    },
    {
      from: 'a Character-only restriction',
      held: feature(0xf200, 'Stubborn Hide', uses(0xf201, 1), condition('CHARACTER', 'CAN_ACT')),
      offered: false
    }
  ])('lets a Creature have it from $from only when play offers it', async ({ held, offered }) => {
    const creature = { ...installedSrdCreature(adultBlackDragon), features: [held] }
    const actor = srdCreatureActor({ id: ACTOR_ID, creature })
    expect((await discoverCreatureFailedSave(actor)) !== null).toBe(offered)
    expect(failedSaveSuccessRefusals(publishing('CREATURE', creature))).toHaveLength(
      offered ? 0 : 1
    )
  })

  it('needs uses on the option, feat or item itself', () => {
    const [grant] = feature(0xf200, 'Will').grants!.modifiers!
    const option = { ...feature(0xf300, 'Choice', null), grants: { modifiers: [grant] } }
    const reasons = (subject: AuthoredPublicationDocument, charges?: Charges) =>
      failedSaveSuccessRefusals(subject, charges).map(({ message }) => message)
    const needsUses = 'needs uses: turning a failed save into a success spends one.'

    expect(
      reasons(publishing('CLASS', { features: [{ charges: uses(0xf301, 1), options: [option] }] }))
    ).toEqual([`Option 1 ${needsUses}`])
    expect(reasons(publishing('FEAT', feat))).toEqual([])
    expect(reasons(publishing('FEAT', { ...feat, charges: undefined }))).toEqual([
      `This feat ${needsUses}`
    ])
    expect(reasons(publishing('EQUIPMENT', talisman), talisman.charges)).toEqual([])
    expect(reasons(publishing('EQUIPMENT', talisman))).toEqual([`This item ${needsUses}`])

    const drawing = {
      features: [
        {
          ...feature(0xf400, 'Ward', null),
          charges: {
            id: testUuid(0xf401),
            limitKind: 'SOURCE_CHARGES',
            scalingKind: 'NONE',
            cost: 1
          }
        }
      ]
    }
    expect(reasons(publishing('EQUIPMENT', drawing), uses(0xf402, 3))).toEqual([])
    expect(reasons(publishing('EQUIPMENT', drawing))).toEqual([
      "Feature 1 spends its item's charges, but there are none."
    ])
  })

  it('refuses it where an effect would apply it, and outside the Global scope', () => {
    const grant = failedSaveSuccessGrant(testUuid(0xf202))
    const applied = [{ paths: [{ outcomes: [{ grants: { modifiers: [grant] } }] }] }]
    for (const subject of [
      publishing('SPELL', { effects: applied }),
      publishing('CLASS', { features: [{ charges: uses(0xf201, 1), effects: applied }] })
    ])
      expect(failedSaveSuccessRefusals(subject)).toMatchObject([
        { message: expect.stringContaining('Only a feature, feat or item can') }
      ])
    expect(
      failedSaveSuccessRefusals(
        publishing('FEAT', { ...feat, grants: { modifiers: [{ ...grant, scope: 'SOURCE' }] } })
      )
    ).toMatchObject([{ path: ['grants', 'modifiers', 0, 'scope'] }])
  })
})

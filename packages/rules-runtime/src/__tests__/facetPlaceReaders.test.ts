import type { CharacterGrantFoldOutput } from '@artificer-toolkit/schema/api/characterGrantFoldRules'
import type {
  EffectAuthored,
  EquipmentAuthored,
  FacetAuthored,
  FeatureAuthored,
  ModifierGrantAuthored
} from '@artificer-toolkit/shared/authored'
import { compileEffect, compileFeature } from '@artificer-toolkit/shared/compilers'
import {
  facetPlaceEmptyContext,
  facetPlaceSubjects,
  FACET_PLACE_CODES,
  getPredicateOptionsForSubject,
  type FacetPlace,
  type NodeSubjectCode,
  type PredicateCode
} from '@artificer-toolkit/shared/core'
import { srdCreatures } from '@artificer-toolkit/source-data/srd/creatures/index.js'
import { signetRing } from '@artificer-toolkit/source-data/srd/equipment/signet-ring.js'
import { SRD_DARKVISION_SENSE_ID } from '@artificer-toolkit/source-data/srd/vocabulary.js'
import { describe, expect, it } from 'vitest'

import { compileStartingEquipmentEligibilityRuleFacts } from '../character/builderStartingEquipment.js'
import { compileCharacterEligibilityRuleFacts } from '../character/characterEligibilityRuleFacts.js'
import { normalizeCharacterGrantRestrictions } from '../character/characterGrantFoldRestrictionFacts.js'
import { buildCharacterSpellRuleFacts } from '../character/characterSpellRuleFacts.js'
import {
  matchesSpellFilter,
  type CharacterBuilderChosenGrantChoice
} from '../character/chosenGrantChoiceResolver.js'
import { compileFeatPrerequisiteRuleFacts } from '../character/featPrerequisites.js'
import { creatureFeatureAttackContributors } from '../encounterActiveGrants.js'
import { encounterActionRequirementsHold } from '../encounterActionRequirements.js'
import { encounterBasicActionAdmission } from '../encounterBasicActionRestrictions.js'
import {
  holderStateRestrictionsHold,
  holderStateSourceQualifier,
  sourceQualifierAdmits,
  type EncounterHolderState
} from '../grantRestrictions.js'
import {
  attackRestrictionsMet,
  reduceEffectRestrictions
} from '../systems/dnd5e/attackRestrictions.js'
import { evaluateDnd5e2014CharacterPolicy } from '../systems/dnd5e/characterPolicy.js'
import { evaluateDnd5eCharacterSpellAccess } from '../systems/dnd5e/characterSpellAccess.js'
import {
  foldDnd5eCreatureEquipment,
  foldDnd5eCreatureFeatureGrants
} from '../systems/dnd5e/creatureFeatureGrantFold.js'
import {
  dnd5eAcceptedModifierApplicability,
  dnd5eModifierApplies,
  type Dnd5eAttackingItem,
  type Dnd5eModifierTarget
} from '../systems/dnd5e/modifierApplicability.js'
import {
  evaluateSrdCharacter,
  SRD,
  srdByLabel,
  srdFeature,
  srdRegistry
} from '../testing/dnd5eSrdCharacter.js'
import { testUuid } from '../testing/dnd5eSrdEncounter.js'
import {
  FACET_CONDITION_SAMPLES,
  SAMPLE_CONDITION_ID,
  SAMPLE_CREATURE_TYPE_ID,
  SAMPLE_DAMAGE_TYPE_ID,
  SAMPLE_EFFECT_ID,
  SAMPLE_FEAT,
  SAMPLE_OPTION,
  SAMPLE_RESOURCE_ID,
  SAMPLE_SPELL,
  SAMPLE_SUBCLASS_ID,
  SAMPLE_WEAPON,
  sampleFacet,
  sampleSelection
} from '../testing/facetConditionSamples.js'

/**
 * Every condition a place offers is read there: in a world built to meet it, its Include holds and
 * its Exclude does not; in the opposite world, the reverse. A condition nothing reads, or one that
 * always or never holds, can be neither offered nor published (RULES-10).
 */

type Case = {
  place: FacetPlace
  subject: NodeSubjectCode
  /** None when the context is asked alone. */
  predicateCode: PredicateCode | undefined
}

/** A place's conditions, and its contexts that say something alone. */
function casesOf(place: FacetPlace): Case[] {
  const subjects: readonly NodeSubjectCode[] = facetPlaceSubjects(place)
  return subjects.flatMap((subject): Case[] => [
    ...(facetPlaceEmptyContext(place, subject) === 'NEEDS_CONDITION'
      ? []
      : [{ place, subject, predicateCode: undefined }]),
    ...getPredicateOptionsForSubject(subject, place).map(({ code }) => ({
      place,
      subject,
      predicateCode: code
    }))
  ])
}

const facetFor = (
  { place, subject, predicateCode }: Case,
  constraint: Constraint = 'INCLUDE'
): FacetAuthored =>
  predicateCode === undefined && facetPlaceEmptyContext(place, subject) === 'READ_WHEN_SELECTED'
    ? sampleSelection(subject)
    : sampleFacet(subject, predicateCode, constraint)

const CONSTRAINTS = ['INCLUDE', 'EXCLUDE'] as const
type Constraint = (typeof CONSTRAINTS)[number]
const keyOf = ({ subject, predicateCode }: Case, constraint: Constraint) =>
  `${subject} ${predicateCode ?? 'alone'} ${constraint}`

/** The world that meets every sample condition, and the one that meets none. */
const WORLDS = ['MEETS', 'LACKS'] as const
type World = (typeof WORLDS)[number]

const WEAPONS: Record<World, Dnd5eAttackingItem> = {
  MEETS: {
    equipmentIds: [SAMPLE_WEAPON.id],
    category: 'WEAPON',
    properties: ['FINESSE'],
    grip: 'ONE_HANDED',
    otherWeaponEquipped: false
  },
  LACKS: {
    equipmentIds: [testUuid(0xfa05)],
    category: 'GEAR',
    properties: [],
    grip: 'ONE_HANDED',
    otherWeaponEquipped: true
  }
}

const other = { CHARACTER: 'CREATURE', CREATURE: 'CHARACTER' } as const
/** The holder of a case's context; where the context is asked alone, one of the other kind lacks it. */
const holderKind = ({ subject, predicateCode }: Case, world: World): 'CHARACTER' | 'CREATURE' => {
  const kind = subject === 'CREATURE' ? 'CREATURE' : 'CHARACTER'
  return world === 'LACKS' && predicateCode === undefined ? other[kind] : kind
}
const state = (kind: 'CHARACTER' | 'CREATURE', world: World): EncounterHolderState =>
  world === 'MEETS'
    ? {
        kind,
        creatureTypeIds: kind === 'CREATURE' ? [SAMPLE_CREATURE_TYPE_ID] : [],
        canAct: true,
        speedAboveZero: true,
        freeHand: true,
        stowableHeldItemInstanceId: null,
        turnMovement: { usedFeet: 5, speedFeet: 30 },
        activeAuthoredEffectIds: [SAMPLE_EFFECT_ID],
        heldConcentrationCount: 2
      }
    : {
        kind,
        creatureTypeIds: kind === 'CREATURE' ? [testUuid(0xfa06)] : [],
        canAct: false,
        speedAboveZero: false,
        freeHand: false,
        stowableHeldItemInstanceId: null,
        turnMovement: { usedFeet: 30, speedFeet: 30 },
        activeAuthoredEffectIds: [],
        heldConcentrationCount: 0
      }

/* ── A Character of each world holding every item, feature and modifier case, folded once ── */

const advantage = (id: string, restrictions: FacetAuthored): ModifierGrantAuthored => ({
  id,
  grantKind: 'MODIFIER_GRANT',
  selectionKind: 'GRANTED',
  valueDomainCode: 'ATTACK_ROLL',
  domain: { attackDomain: 'MELEE' },
  modifierKind: 'ROLL_INFLUENCE',
  payload: { influence: 'ADVANTAGE' },
  scope: 'GLOBAL',
  order: 1,
  restrictions
})

const feature = (
  id: string,
  grants: FeatureAuthored['grants'],
  restrictions?: FacetAuthored
): FeatureAuthored => ({ id, label: id, description: id, order: 1, grants, restrictions })

const ring = (number: number, parts: Partial<EquipmentAuthored>): EquipmentAuthored =>
  ({
    ...signetRing,
    id: testUuid(0xfb00 + number),
    label: `Ring ${number}`,
    ...parts
  }) as EquipmentAuthored

const idsByKey = new Map<string, string>()
const idOf = (place: FacetPlace, key: string) => {
  const known = idsByKey.get(`${place} ${key}`)
  if (known) return known
  const id = testUuid(0xfc00 + idsByKey.size)
  idsByKey.set(`${place} ${key}`, id)
  return id
}
const facetsOf = (place: FacetPlace) =>
  casesOf(place).flatMap((each) =>
    CONSTRAINTS.map((constraint) => ({
      id: idOf(place, keyOf(each, constraint)),
      facet: facetFor(each, constraint)
    }))
  )
const unrestricted = (): FacetAuthored => ({ id: testUuid(0xfa20), groups: [] })
const every = {
  selectionKind: 'GRANTED',
  authoringModeKind: 'ALL',
  scalingKind: 'NONE',
  order: 1
} as const

/** What the Character knows before any case is read. */
const LEARNED = feature(testUuid(0xfa30), {
  proficiencies: (
    ['SKILL', 'SAVE_ABILITY', 'LANGUAGE', 'EQUIPMENT', 'EQUIPMENT_PROPERTY'] as const
  ).map((proficiencyKind, index) => ({
    ...every,
    id: testUuid(0xfa31 + index),
    grantKind: 'PROFICIENCY_GRANT' as const,
    proficiencyKind,
    level: 'FULL' as const
  }))
})
const sorcerer = srdByLabel(SRD.classes, 'Sorcerer')
const itemRings = facetsOf('ITEM').map(({ id, facet }, index) =>
  ring(index, {
    restrictions: facet as FacetAuthored<'CHARACTER'>,
    modifiers: [advantage(id, unrestricted())]
  })
)
const modifierCases = facetsOf('MODIFIER_GRANT').map(({ id, facet }) => advantage(id, facet))
const featureCases = facetsOf('FEATURE').map(({ id, facet }) =>
  feature(id, { modifiers: [advantage(id, unrestricted())] }, facet)
)
const caseRing = ring(itemRings.length, {
  modifiers: modifierCases,
  features: featureCases
} as Partial<EquipmentAuthored>)
const acquired = (classId: string, { id }: FeatureAuthored) => ({
  acquisitionId: `acquired:${id}`,
  featureId: id,
  source: { kind: 'CLASS' as const, classId, classLevel: 1 },
  timing: { kind: 'CLASS_LEVEL' as const, classId, classLevel: 1 }
})

const monk = srdByLabel(SRD.classes, 'Monk')
const modifierFeature = feature(testUuid(0xfa39), { modifiers: modifierCases })
const CHARACTERS: Record<World, ReturnType<typeof evaluateSrdCharacter>> = {
  MEETS: evaluateSrdCharacter({
    abilities: { STRENGTH: 15 },
    race: 'Dwarf',
    classes: [
      { label: 'Sorcerer', level: 3, subclass: 'Draconic Bloodline', specialization: 'Red Dragon' }
    ],
    extraFeatures: [LEARNED],
    features: [
      acquired(sorcerer.id, LEARNED),
      srdFeature({
        owner: 'CLASS',
        classLabel: 'Sorcerer',
        featureLabel: SAMPLE_OPTION.feature.label,
        level: 3,
        optionLabels: [SAMPLE_OPTION.option.label]
      })
    ],
    feats: [SAMPLE_FEAT],
    obtainedSpellIds: [SAMPLE_SPELL.id],
    extraEquipment: [caseRing, ...itemRings],
    items: [
      { label: SAMPLE_WEAPON.label, equipped: true },
      ...[caseRing, ...itemRings].map(({ label }) => ({ label, equipped: true, attuned: true }))
    ]
  }),
  // The cases sit on its own features, which are no item that is carried, equipped or attuned.
  LACKS: evaluateSrdCharacter({
    classes: [{ label: 'Monk', level: 1 }],
    extraFeatures: [modifierFeature, ...featureCases],
    features: [modifierFeature, ...featureCases].map((each) => acquired(monk.id, each)),
    extraEquipment: itemRings,
    items: itemRings.map(({ label }) => ({ label }))
  })
}
/** The same items carried by a Creature, which every context of a Character alone excludes. */
const creatureHolder = foldDnd5eCreatureEquipment({
  systemId: CHARACTERS.MEETS.snapshot.systemId,
  abilityScores: {},
  equipment: CHARACTERS.MEETS.snapshot.equipmentItems.map(({ instanceId, compiledItem }) => ({
    id: instanceId,
    compiled: compiledItem,
    useState: 'WORN'
  })) as unknown as Parameters<typeof foldDnd5eCreatureEquipment>[0]['equipment']
})
const folded = (place: FacetPlace, each: Case, constraint: Constraint, world: World) =>
  (world === 'LACKS' && each.predicateCode === undefined && each.subject === 'CHARACTER'
    ? creatureHolder
    : CHARACTERS[world].output.grantFold
  ).modifiers.find(({ grantId }) => grantId === idOf(place, keyOf(each, constraint)))

/* ── The readers ── */

const ATTACKS: Record<World, Dnd5eModifierTarget> = {
  MEETS: {
    sourceIds: [],
    item: WEAPONS.MEETS,
    attackAbility: 'STRENGTH',
    activation: 'BONUS_ACTION',
    spell: {
      id: SAMPLE_SPELL.id,
      level: SAMPLE_SPELL.level,
      magicSchoolId: SAMPLE_SPELL.magicSchoolId,
      damageTypeId: SAMPLE_DAMAGE_TYPE_ID
    },
    concentrationSave: { heldCount: 2, spellLevel: 1, damage: 20 }
  },
  LACKS: {
    sourceIds: [],
    item: WEAPONS.LACKS,
    attackAbility: 'DEXTERITY',
    activation: 'ACTION',
    spell: {
      id: testUuid(0xfa07),
      level: SAMPLE_SPELL.level - 1,
      magicSchoolId: testUuid(0xfa08),
      damageTypeId: testUuid(0xfa09)
    },
    concentrationSave: { heldCount: 1, spellLevel: 1, damage: 5 }
  }
}

/** The attack or save a modifier's conditions read, which has no spell or no save where that is asked. */
const attackFor = ({ subject, predicateCode }: Case, world: World): Dnd5eModifierTarget => ({
  ...ATTACKS[world],
  ...(world === 'LACKS' && subject === 'SPELL' && !predicateCode && { spell: null }),
  ...(world === 'LACKS' &&
    predicateCode === 'CONCENTRATION_SAVE' && { concentrationSave: undefined })
})

/** An attack roll in bright daylight at a target beside an enemy and yet to act, or at none of those. */
const attackGains = (modifiers: CharacterGrantFoldOutput['modifiers'], world: World) => {
  const meets = world === 'MEETS'
  return (
    creatureFeatureAttackContributors(
      testUuid(0xfa40),
      'MELEE',
      null,
      modifiers,
      meets ? 5 : null,
      meets,
      { brightLight: meets, daylight: meets }
    ).length > 0
  )
}

/**
 * Each reader of a modifier's conditions: the grant fold with the roll it modifies, the holder's
 * live state (a held effect's grants too) with the source, and a Creature's own attack roll.
 */
function modifierReadings(each: Case, constraint: Constraint, world: World): boolean[] {
  const facet = facetFor(each, constraint)
  const modifier = folded('MODIFIER_GRANT', each, constraint, world)
  const qualifier = holderStateSourceQualifier(
    normalizeCharacterGrantRestrictions(facet),
    state(holderKind(each, world), world)
  )
  return [
    modifier !== undefined &&
      (modifier.scopeResourceIds?.includes(
        world === 'MEETS' ? SAMPLE_RESOURCE_ID : testUuid(0xfa0a)
      ) ??
        dnd5eModifierApplies(dnd5eAcceptedModifierApplicability(modifier), attackFor(each, world))),
    qualifier !== null &&
      sourceQualifierAdmits(
        qualifier,
        world === 'MEETS'
          ? { creatureTypeIds: [SAMPLE_CREATURE_TYPE_ID], traits: ['MAGICAL'] }
          : { creatureTypeIds: [], traits: [] }
      ),
    attackGains(
      foldDnd5eCreatureFeatureGrants({
        ...srdCreatures[0]!,
        features: [feature(testUuid(0xfa41), { modifiers: [advantage(testUuid(0xfa42), facet)] })]
      }),
      world
    )
  ]
}

function builderOffers(facet: FacetAuthored, starting: boolean, world: World) {
  const eligibility = facet as FacetAuthored<'CHARACTER'>
  const eligibilityFacets = starting
    ? compileStartingEquipmentEligibilityRuleFacts({
        source: 'CLASS',
        startingEquipment: {
          sets: [{ id: 's', groups: [{ id: 'g', options: [{ id: 'o', eligibility }] }] }]
        } as unknown as Parameters<
          typeof compileStartingEquipmentEligibilityRuleFacts
        >[0]['startingEquipment']
      })
    : [compileCharacterEligibilityRuleFacts({ evaluationId: 'option', facet: eligibility })]
  return evaluateDnd5e2014CharacterPolicy({ ...CHARACTERS[world].facts, eligibilityFacets })
    .eligibilityFacets[0]!.passed
}

function featAllowed(facet: FacetAuthored, world: World) {
  const prerequisites = facet as FacetAuthored<'CHARACTER'>
  const eligibilityFacets = compileFeatPrerequisiteRuleFacts(
    [{ id: 'feat', label: 'Feat', prerequisites }],
    [
      { grantKind: 'FEAT_GRANT', options: [{ id: 'feat' }] }
    ] as unknown as CharacterBuilderChosenGrantChoice[]
  )
  return evaluateDnd5e2014CharacterPolicy({ ...CHARACTERS[world].facts, eligibilityFacets })
    .eligibilityFacets[0]!.passed
}

function pathApplies(
  pathCode: 'ON_HIT' | 'ON_SAVE_FAIL',
  restrictions: FacetAuthored,
  world: World
) {
  const damage = (id: string, gate?: FacetAuthored): EffectAuthored['paths'][number] => ({
    id,
    order: 1,
    pathCode: gate ? pathCode : 'ON_HIT',
    groupType: 'SINGLE',
    selectionKind: 'FIXED',
    ...(gate && { restrictions: gate }),
    results: [
      {
        id: `${id}-block`,
        order: 1,
        resultKind: 'SINGLE',
        outcomes: [
          {
            id: `${id}-damage`,
            effectKind: 'DAMAGE',
            damageTypeId: world === 'MEETS' ? SAMPLE_DAMAGE_TYPE_ID : testUuid(0xfa09),
            valueKind: 'FIXED',
            scalingKind: 'NONE',
            amount: 1
          }
        ]
      }
    ]
  })
  const effect = reduceEffectRestrictions(
    compileEffect({
      id: testUuid(0xfa50),
      order: 1,
      invocation: {
        kind: 'PASSIVE',
        triggerCode: 'MELEE_WEAPON_ATTACK',
        range: { id: testUuid(0xfa51), rangeKind: 'SPECIAL' }
      },
      paths: [damage('always'), damage('gated', restrictions)]
    }),
    WEAPONS[world]
  )
  return effect.entries.slice(1).some(
    (entry) =>
      !('restrictions' in entry) ||
      !entry.restrictions ||
      attackRestrictionsMet(
        entry.restrictions,
        world === 'MEETS'
          ? {
              rollMode: 'ADVANTAGE',
              enemyProximity: { nearestFeet: 5 },
              moveToward: { closedFeet: 20 },
              targetCreatureTypeId: SAMPLE_CREATURE_TYPE_ID,
              targetSize: 'LARGE',
              targetBelowMaximumHitPoints: true,
              targetConditionIds: [SAMPLE_CONDITION_ID],
              attackItemBindingEffectIds: [SAMPLE_EFFECT_ID]
            }
          : {
              rollMode: 'NORMAL',
              enemyProximity: { nearestFeet: null },
              moveToward: { closedFeet: 0 },
              targetCreatureTypeId: null,
              targetSize: 'MEDIUM',
              targetBelowMaximumHitPoints: false,
              targetConditionIds: [],
              attackItemBindingEffectIds: []
            }
      )
  )
}

/** Whether a Draconic Bloodline sorcerer of the sample ancestor, or another, is granted a spell. */
function spellGranted(restrictions: FacetAuthored, world: World) {
  const { snapshot, facts } = evaluateSrdCharacter({
    classes: [
      {
        label: 'Sorcerer',
        level: 3,
        subclass: 'Draconic Bloodline',
        specialization: world === 'MEETS' ? 'Red Dragon' : 'Blue Dragon'
      }
    ]
  })
  const compiled = srdRegistry.classes[SAMPLE_SUBCLASS_ID]!
  const spellFeature = compileFeature(
    feature(testUuid(0xfa60), {
      spells: [
        {
          ...every,
          id: testUuid(0xfa61),
          grantKind: 'SPELL_GRANT',
          authoringModeKind: 'SELECTED',
          spellIds: [SAMPLE_SPELL.id],
          restrictions
        }
      ]
    })
  )
  return (
    evaluateDnd5eCharacterSpellAccess({
      ...facts,
      ...buildCharacterSpellRuleFacts(snapshot, {
        ...srdRegistry,
        classes: {
          ...srdRegistry.classes,
          [SAMPLE_SUBCLASS_ID]: { ...compiled, features: [spellFeature] }
        }
      })
    }).spellAccess.length > 0
  )
}

const READERS: Record<
  Exclude<FacetPlace, 'MODIFIER_GRANT'>,
  (facet: FacetAuthored, world: World, each: Case, constraint: Constraint) => boolean
> = {
  FEATURE: (_facet, world, each, constraint) =>
    folded('FEATURE', each, constraint, world) !== undefined,
  ITEM: (_facet, world, each, constraint) => folded('ITEM', each, constraint, world) !== undefined,
  FEATURE_OPTION: (facet, world) => builderOffers(facet, false, world),
  FEAT_PREREQUISITE: featAllowed,
  STARTING_EQUIPMENT: (facet, world) => builderOffers(facet, true, world),
  SPELL_GRANT: spellGranted,
  SPELL_FILTER: (facet, world) =>
    matchesSpellFilter(
      world === 'MEETS'
        ? { ...SAMPLE_SPELL, attributes: ['CONCENTRATION', 'RITUAL'] }
        : {
            id: testUuid(0xfa07),
            level: SAMPLE_SPELL.level - 1,
            magicSchoolId: testUuid(0xfa08),
            attributes: []
          },
      facet as FacetAuthored<'SPELL'>
    ),
  ITEM_EFFECT: (facet, world) =>
    encounterActionRequirementsHold(
      facet as Parameters<typeof encounterActionRequirementsHold>[0],
      {
        turnSequence: 1,
        actingItemInstanceId: 'off-hand',
        attackAction: {
          kind: 'ATTACK_ACTION',
          turnSequence: 1,
          alternatives: [{ slots: [{ count: 1, fillers: [{ kind: 'ANY_ATTACK' }] }] }],
          attacks: [
            {
              actionId: 'attack',
              attack: true,
              targetIds: [],
              item: {
                itemInstanceId: 'main-hand',
                properties: world === 'MEETS' ? ['LIGHT'] : ['HEAVY']
              }
            }
          ]
        }
      }
    ),
  USE_PATH: (facet, world) =>
    holderStateRestrictionsHold(
      normalizeCharacterGrantRestrictions(facet),
      state('CHARACTER', world)
    ),
  ATTACK_PATH: (facet, world) => pathApplies('ON_HIT', facet, world),
  SAVE_PATH: (facet, world) => pathApplies('ON_SAVE_FAIL', facet, world),
  BASIC_ACTION: (facet, world, each) =>
    encounterBasicActionAdmission(
      facet as Parameters<typeof encounterBasicActionAdmission>[0],
      state(holderKind(each, world), world)
    ).kind === 'MET'
}

const readings = (each: Case, constraint: Constraint, world: World): boolean[] =>
  each.place === 'MODIFIER_GRANT'
    ? modifierReadings(each, constraint, world)
    : [READERS[each.place](facetFor(each, constraint), world, each, constraint)]

/** Publication refuses the Exclude of these: no reader tells such a save from any other roll. */
const NEVER_EXCLUDED: readonly (PredicateCode | undefined)[] = ['CONCENTRATION_SAVE']

const everyCase = FACET_PLACE_CODES.flatMap(casesOf).map(
  (each) => [`${each.place} ${each.subject} ${each.predicateCode ?? 'alone'}`, each] as const
)

describe('a condition its place offers', () => {
  it.each(everyCase)('%s is met in one world and not in the other', (_name, each) => {
    const met = readings(each, 'INCLUDE', 'MEETS')
    expect(met).toContain(true)
    // A modifier has several readers, so each answers its own.
    const lacking = readings(each, 'INCLUDE', 'LACKS')
    expect(lacking.filter((_reading, reader) => met[reader])).toContain(false)
  })

  it.each(
    everyCase.filter(
      ([, { predicateCode }]) => predicateCode && !NEVER_EXCLUDED.includes(predicateCode)
    )
  )('%s can be excluded: met in the other world, and not in the first', (_name, each) => {
    const met = readings(each, 'INCLUDE', 'MEETS')
    const read = (world: World) =>
      readings(each, 'EXCLUDE', world).filter((_reading, reader) => met[reader])
    expect(read('MEETS')).not.toContain(true)
    expect(read('LACKS')).toContain(true)
  })

  it.each(
    FACET_PLACE_CODES.flatMap((place) =>
      facetPlaceSubjects(place).flatMap((subject): [string, Case][] =>
        facetPlaceEmptyContext(place, subject) === 'NEEDS_CONDITION'
          ? [[`${place} ${subject}`, { place, subject, predicateCode: undefined }]]
          : []
      )
    ).filter(([, { place }]) => place !== 'MODIFIER_GRANT' && place !== 'FEATURE')
  )('%s with no condition says the same in both worlds, so it needs one', (_name, each) => {
    expect(readings(each, 'INCLUDE', 'MEETS')).toEqual(readings(each, 'INCLUDE', 'LACKS'))
  })
})

describe('a grant with no Restrictions of its own', () => {
  const grants = (part: number): FeatureAuthored['grants'] => ({
    proficiencies: [
      {
        ...every,
        id: testUuid(part),
        grantKind: 'PROFICIENCY_GRANT',
        proficiencyKind: 'SKILL',
        level: 'DOUBLE'
      }
    ],
    senses: [
      {
        ...every,
        id: testUuid(part + 1),
        grantKind: 'SENSE_GRANT',
        authoringModeKind: 'SELECTED',
        senseIds: [SRD_DARKVISION_SENSE_ID],
        range: { id: testUuid(part + 2), rangeKind: 'DISTANCE', amount: 60, unit: 'FEET' }
      }
    ],
    feats: [
      {
        ...every,
        id: testUuid(part + 3),
        grantKind: 'FEAT_GRANT',
        authoringModeKind: 'SELECTED',
        featIds: [SAMPLE_FEAT.id]
      }
    ]
  })

  it.each([
    [2, { proficiencies: 0, senses: 0, feats: 0 }],
    [3, { proficiencies: 1, senses: 1, feats: 1 }]
  ])(
    'is gated by its feature’s Restrictions: at level %d of the 3 they ask for',
    (level, expected) => {
      const gated = feature(
        testUuid(0xfa80),
        grants(0xfa81),
        sampleFacet('CHARACTER', 'CHARACTER_LEVEL')
      )
      const { grantFold } = evaluateSrdCharacter({
        classes: [{ label: 'Sorcerer', level }],
        extraFeatures: [gated],
        features: [acquired(sorcerer.id, gated)]
      }).output
      const granted = (rows: readonly { grantId?: string }[], id: string) =>
        rows.filter(({ grantId }) => grantId === id).length
      expect({
        proficiencies: granted(grantFold.proficiencies, testUuid(0xfa81)),
        senses: granted(grantFold.senses, testUuid(0xfa82)),
        feats: grantFold.unlockedFeatIds.filter((id) => id === SAMPLE_FEAT.id).length
      }).toEqual(expected)
    }
  )
})

it('has a sample of every condition, and every condition is read somewhere', () => {
  expect(
    new Set(FACET_PLACE_CODES.flatMap(casesOf).flatMap(({ predicateCode }) => predicateCode ?? []))
  ).toEqual(new Set(Object.keys(FACET_CONDITION_SAMPLES)))
})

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
  FACET_PLACES,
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
import { matchesSpellFilter } from '../character/chosenGrantChoiceResolver.js'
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
import { foldDnd5eCreatureFeatureGrants } from '../systems/dnd5e/creatureFeatureGrantFold.js'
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
  SAMPLE_CREATURE_TYPE_ID,
  SAMPLE_DAMAGE_TYPE_ID,
  SAMPLE_EFFECT_ID,
  SAMPLE_FEAT,
  SAMPLE_OPTION,
  SAMPLE_RESOURCE_ID,
  SAMPLE_SPELL,
  SAMPLE_SUBCLASS_ID,
  SAMPLE_WEAPON,
  sampleFacet
} from '../testing/facetConditionSamples.js'

/**
 * Every condition a place offers is met by the code that reads that place, in one world built for it,
 * and its Exclude is not: a condition nothing reads can be neither offered nor published (RULES-10).
 */

type Case = {
  place: FacetPlace
  subject: NodeSubjectCode
  /** None when the place reads the subject alone. */
  predicateCode: PredicateCode | undefined
}

function casesOf(place: FacetPlace): Case[] {
  const subjects: readonly NodeSubjectCode[] = FACET_PLACES[place].subjects
  return subjects.flatMap((subject): Case[] => {
    const options = getPredicateOptionsForSubject(subject, place)
    return options.length === 0
      ? [{ place, subject, predicateCode: undefined }]
      : options.map(({ code }) => ({ place, subject, predicateCode: code }))
  })
}

const CONSTRAINTS = ['INCLUDE', 'EXCLUDE'] as const
type Constraint = (typeof CONSTRAINTS)[number]
const keyOf = ({ subject, predicateCode }: Case, constraint: Constraint) =>
  `${subject} ${predicateCode ?? 'alone'} ${constraint}`

const weapon: Dnd5eAttackingItem = {
  equipmentIds: [SAMPLE_WEAPON.id],
  category: 'WEAPON',
  properties: ['FINESSE'],
  grip: 'ONE_HANDED',
  otherWeaponEquipped: false
}

const state = (kind: EncounterHolderState['kind']): EncounterHolderState => ({
  kind,
  creatureTypeIds: kind === 'CREATURE' ? [SAMPLE_CREATURE_TYPE_ID] : [],
  canAct: true,
  speedAboveZero: true,
  freeHand: true,
  stowableHeldItemInstanceId: null,
  turnMovement: { usedFeet: 5, speedFeet: 30 },
  activeAuthoredEffectIds: [SAMPLE_EFFECT_ID],
  heldConcentrationCount: 2
})

/* ── One Character holding every item, feature and modifier case, folded once ── */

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
      facet: sampleFacet(each.subject, each.predicateCode, constraint)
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
const rings = [
  ring(0, { modifiers: facetsOf('MODIFIER_GRANT').map(({ id, facet }) => advantage(id, facet)) }),
  ring(1, {
    features: facetsOf('FEATURE').map(({ id, facet }) =>
      feature(id, { modifiers: [advantage(id, unrestricted())] }, facet)
    )
  } as Partial<EquipmentAuthored>),
  ...facetsOf('ITEM').map(({ id, facet }, index) =>
    ring(index + 2, {
      restrictions: facet as FacetAuthored<'CHARACTER'>,
      modifiers: [advantage(id, unrestricted())]
    })
  )
]
const character = evaluateSrdCharacter({
  abilities: { STRENGTH: 15 },
  race: 'Dwarf',
  classes: [
    { label: 'Sorcerer', level: 3, subclass: 'Draconic Bloodline', specialization: 'Red Dragon' }
  ],
  extraFeatures: [LEARNED],
  features: [
    {
      acquisitionId: 'acquired:learned',
      featureId: LEARNED.id,
      source: { kind: 'CLASS', classId: sorcerer.id, classLevel: 1 },
      timing: { kind: 'CLASS_LEVEL', classId: sorcerer.id, classLevel: 1 }
    },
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
  extraEquipment: rings,
  items: [
    { label: SAMPLE_WEAPON.label, equipped: true },
    ...rings.map(({ label }) => ({ label, equipped: true, attuned: true }))
  ]
})
const folded = (place: FacetPlace, key: string) =>
  character.output.grantFold.modifiers.find(({ grantId }) => grantId === idOf(place, key))

/* ── The readers ── */

const attack: Dnd5eModifierTarget = {
  sourceIds: [],
  item: weapon,
  attackAbility: 'STRENGTH',
  activation: 'BONUS_ACTION',
  spell: {
    id: SAMPLE_SPELL.id,
    level: SAMPLE_SPELL.level,
    magicSchoolId: SAMPLE_SPELL.magicSchoolId,
    damageTypeId: SAMPLE_DAMAGE_TYPE_ID
  },
  concentrationSave: { heldCount: 2, spellLevel: 1, damage: 20 }
}

/** An attack roll of a holder in bright daylight, its target beside an enemy and yet to act. */
const attackGains = (modifiers: CharacterGrantFoldOutput['modifiers']) =>
  creatureFeatureAttackContributors(testUuid(0xfa40), 'MELEE', null, modifiers, 5, true, {
    brightLight: true,
    daylight: true
  }).length > 0

/**
 * Each reader of a modifier's conditions: the grant fold with the roll it modifies, the holder's
 * live state (a held effect's grants too) with the source, and a Creature's own attack roll.
 */
function modifierReadings(each: Case, constraint: Constraint, facet: FacetAuthored): boolean[] {
  const modifier = folded('MODIFIER_GRANT', keyOf(each, constraint))
  const qualifier = holderStateSourceQualifier(
    normalizeCharacterGrantRestrictions(facet),
    state(each.subject === 'CREATURE' ? 'CREATURE' : 'CHARACTER')
  )
  return [
    modifier !== undefined &&
      (modifier.scopeResourceIds?.includes(SAMPLE_RESOURCE_ID) ??
        dnd5eModifierApplies(dnd5eAcceptedModifierApplicability(modifier), attack)),
    qualifier !== null &&
      sourceQualifierAdmits(qualifier, {
        creatureTypeIds: [SAMPLE_CREATURE_TYPE_ID],
        traits: ['MAGICAL']
      }),
    attackGains(
      foldDnd5eCreatureFeatureGrants({
        ...srdCreatures[0]!,
        features: [feature(testUuid(0xfa41), { modifiers: [advantage(testUuid(0xfa42), facet)] })]
      })
    )
  ]
}

function builderOffers(facet: FacetAuthored, starting: boolean) {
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
  return evaluateDnd5e2014CharacterPolicy({ ...character.facts, eligibilityFacets })
    .eligibilityFacets[0]!.passed
}

function pathApplies(pathCode: 'ON_HIT' | 'ON_SAVE_FAIL', restrictions: FacetAuthored) {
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
            damageTypeId: SAMPLE_DAMAGE_TYPE_ID,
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
    weapon
  )
  return effect.entries.slice(1).some(
    (entry) =>
      !('restrictions' in entry) ||
      !entry.restrictions ||
      attackRestrictionsMet(entry.restrictions, {
        rollMode: 'ADVANTAGE',
        enemyProximity: { nearestFeet: 5 },
        moveToward: { closedFeet: 20 },
        targetCreatureTypeId: SAMPLE_CREATURE_TYPE_ID,
        targetSize: 'LARGE',
        targetBelowMaximumHitPoints: true,
        attackItemBindingEffectIds: [SAMPLE_EFFECT_ID]
      })
  )
}

/** Whether the Red Dragon sorcerer is granted a spell restricted so by its subclass's feature. */
function spellGranted(restrictions: FacetAuthored) {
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
      ...character.facts,
      ...buildCharacterSpellRuleFacts(character.snapshot, {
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
  FacetPlace,
  (facet: FacetAuthored, each: Case, constraint: Constraint) => boolean
> = {
  MODIFIER_GRANT: (facet, each, constraint) =>
    modifierReadings(each, constraint, facet).includes(true),
  FEATURE: (facet, each, constraint) =>
    each.subject === 'CREATURE'
      ? foldDnd5eCreatureFeatureGrants({
          ...srdCreatures[0]!,
          features: [
            feature(
              testUuid(0xfa41),
              { modifiers: [advantage(testUuid(0xfa42), unrestricted())] },
              facet
            )
          ]
        }).length > 0
      : folded('FEATURE', keyOf(each, constraint)) !== undefined,
  ITEM: (_facet, each, constraint) => folded('ITEM', keyOf(each, constraint)) !== undefined,
  FEATURE_OPTION: (facet) => builderOffers(facet, false),
  STARTING_EQUIPMENT: (facet) => builderOffers(facet, true),
  SPELL_GRANT: spellGranted,
  SPELL_FILTER: (facet) =>
    matchesSpellFilter(
      { ...SAMPLE_SPELL, attributes: ['CONCENTRATION', 'RITUAL'] },
      facet as FacetAuthored<'SPELL'>
    ),
  ITEM_EFFECT: (facet) =>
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
              item: { itemInstanceId: 'main-hand', properties: ['LIGHT'] }
            }
          ]
        }
      }
    ),
  USE_PATH: (facet) =>
    holderStateRestrictionsHold(normalizeCharacterGrantRestrictions(facet), state('CHARACTER')),
  ATTACK_PATH: (facet) => pathApplies('ON_HIT', facet),
  SAVE_PATH: (facet) => pathApplies('ON_SAVE_FAIL', facet),
  BASIC_ACTION: (facet, { subject }) =>
    encounterBasicActionAdmission(
      facet as Parameters<typeof encounterBasicActionAdmission>[0],
      state(subject === 'CREATURE' ? 'CREATURE' : 'CHARACTER')
    ).kind === 'MET'
}

describe.each(FACET_PLACE_CODES)('%s', (place) => {
  it.each(
    casesOf(place).map(
      (each) => [`${each.subject} ${each.predicateCode ?? 'alone'}`, each] as const
    )
  )('meets %s', (_name, each) => {
    expect(READERS[place](sampleFacet(each.subject, each.predicateCode), each, 'INCLUDE')).toBe(
      true
    )
  })
})

describe('an Exclude of a met condition', () => {
  it.each(
    FACET_PLACE_CODES.flatMap(casesOf)
      // A subject alone has no constraint, and a spell grant reads Exclude as Include.
      .filter(({ place, predicateCode }) => predicateCode && place !== 'SPELL_GRANT')
      .map((each) => [`${each.place} ${each.subject} ${each.predicateCode}`, each] as const)
  )('is not met: %s', (_name, each) => {
    const excluded = sampleFacet(each.subject, each.predicateCode, 'EXCLUDE')
    if (each.place !== 'MODIFIER_GRANT')
      return expect(READERS[each.place](excluded, each, 'EXCLUDE')).toBe(false)
    // A modifier has several readers in several worlds, so each answers its own Include.
    const met = modifierReadings(each, 'INCLUDE', sampleFacet(each.subject, each.predicateCode))
    const readings = modifierReadings(each, 'EXCLUDE', excluded)
    expect(readings.filter((_reading, reader) => met[reader])).not.toContain(true)
  })

  it('a spell grant for another specialization is not granted', () => {
    const facet = sampleFacet('SUBCLASS', 'SUBCLASS_SPECIALIZATION')
    const other = structuredClone(facet) as unknown as {
      groups: { contexts: { conditions: { specializationIds: string[] }[] }[] }[]
    }
    other.groups[0]!.contexts[0]!.conditions[0]!.specializationIds = [testUuid(0xfa70)]
    expect(spellGranted(facet)).toBe(true)
    expect(spellGranted(other as unknown as FacetAuthored)).toBe(false)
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
        features: [
          {
            acquisitionId: 'acquired:gated',
            featureId: gated.id,
            source: { kind: 'CLASS', classId: sorcerer.id, classLevel: 1 },
            timing: { kind: 'CLASS_LEVEL', classId: sorcerer.id, classLevel: 1 }
          }
        ]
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

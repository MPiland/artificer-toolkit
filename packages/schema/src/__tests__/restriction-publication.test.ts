import { describe, expect, it } from 'vitest'

import { modifierGrantDtoSchema } from '../grants/modifier.js'
import { manifestBehaviorPathDtoSchema } from '../effects/path.js'
import { facetDtoSchema } from '../shared/facet.js'
import { creatureAuthoredDtoSchema } from '../subjects/creature.js'
import { vehicleAuthoredDtoSchema } from '../subjects/vehicle.js'

const uuid = (suffix: number) => `00000000-0000-4000-8000-${suffix.toString(16).padStart(12, '0')}`

const facet = (context: object) => ({
  id: 'facet',
  groups: [{ id: 'group', order: 0, contexts: [{ id: 'context', order: 0, ...context }] }]
})
const condition = (predicate: object) => ({
  id: 'condition',
  order: 0,
  kind: 'PREDICATE',
  constraint: 'INCLUDE',
  ...predicate
})
const messages = (parsed: { error?: { issues: { message: string }[] } }) =>
  parsed.error?.issues.map(({ message }) => message)

const canAct = facet({
  subject: 'CHARACTER',
  conditions: [condition({ predicateCode: 'CAN_ACT' })]
})

const levelled = facet({
  subject: 'CHARACTER',
  conditions: [condition({ predicateCode: 'CHARACTER_LEVEL', min: 5 })]
})
const armor = {
  grantKind: 'MODIFIER_GRANT',
  id: uuid(15),
  order: 1,
  selectionKind: 'GRANTED',
  scope: 'GLOBAL',
  valueDomainCode: 'ARMOR_CLASS',
  domain: {},
  modifierKind: 'BONUS',
  payload: { valueKind: 'FIXED', amount: 1 }
}

const effects = (pathCode: 'ON_USE' | 'ON_HIT', restrictions: object) => [
  {
    id: uuid(6),
    order: 1,
    invocation: {
      kind: 'ACTION',
      activation: { code: 'ACTION', amount: 1 },
      triggerCode: pathCode === 'ON_HIT' ? 'MELEE_WEAPON_ATTACK' : 'ACTIVATED',
      range: { id: uuid(7), rangeKind: 'DISTANCE', amount: 5, unit: 'FEET' },
      targeting: { selectionKind: 'SINGLE_TARGET', dispositionKind: 'ANY' }
    },
    paths: [
      {
        id: uuid(8),
        order: 1,
        pathCode,
        groupType: 'SINGLE',
        selectionKind: 'FIXED',
        restrictions,
        results: [
          {
            id: uuid(9),
            order: 1,
            resultKind: 'SINGLE',
            outcomes: [
              {
                id: uuid(10),
                effectKind: 'DAMAGE',
                damageTypeId: uuid(11),
                valueKind: 'FIXED',
                scalingKind: 'NONE',
                amount: 1
              }
            ]
          }
        ]
      }
    ]
  }
]

describe('a modifier’s Restrictions (RULES-10)', () => {
  const parse = (context: object) =>
    modifierGrantDtoSchema.safeParse({
      grantKind: 'MODIFIER_GRANT',
      id: 'modifier',
      order: 1,
      selectionKind: 'GRANTED',
      scope: 'GLOBAL',
      valueDomainCode: 'ARMOR_CLASS',
      domain: {},
      modifierKind: 'BONUS',
      payload: { valueKind: 'FIXED', amount: 1 },
      restrictions: facet(context)
    })

  it('needs a requirement of a context that says nothing alone', () => {
    expect(messages(parse({ subject: 'SUBCLASS', subclassIds: [uuid(1)] }))).toEqual([
      "Subclass needs a requirement in a modifier's Restrictions."
    ])
    expect(messages(parse({ subject: 'EQUIPMENT', authoringModeKind: 'ALL' }))).toEqual([
      "Equipment needs a requirement or a selection in a modifier's Restrictions."
    ])
    for (const context of [
      { subject: 'EQUIPMENT', authoringModeKind: 'SELECTED', equipmentIds: [uuid(1)] },
      { subject: 'CHARACTER' }
    ])
      expect(messages(parse(context))).toBeUndefined()
  })

  it('names which ones a context covers only where its reader can tell them apart', () => {
    const specialization = condition({
      predicateCode: 'SUBCLASS_SPECIALIZATION',
      authoringModeKind: 'ALL'
    })
    // A Subclass context always names its subclasses.
    expect(parse({ subject: 'SUBCLASS', conditions: [specialization] }).success).toBe(false)
    const named = { subject: 'SUBCLASS', subclassIds: [uuid(1)], conditions: [specialization] }
    expect(messages(parse(named))).toBeUndefined()
    // A Creature context covers the one its reader has at hand.
    expect(messages(parse({ subject: 'CREATURE' }))).toBeUndefined()
    // A Spell context still covers all or named ones.
    const spells = (context: object) =>
      facetDtoSchema.safeParse(facet({ subject: 'SPELL', ...context }))
    expect(spells({}).success).toBe(false)
    expect(messages(spells({ authoringModeKind: 'ALL' }))).toBeUndefined()
  })

  it('asks an Ability Score of one named ability', () => {
    const score = (predicate: object) =>
      parse({
        subject: 'CHARACTER',
        conditions: [condition({ predicateCode: 'ABILITY_SCORE', min: 13, ...predicate })]
      }).success
    expect(score({ abilities: 'STRENGTH' })).toBe(true)
    expect(score({})).toBe(false)
  })
})

describe('a Creature’s restrictions, which nothing reads (RULES-10)', () => {
  const parse = (feature: object) =>
    creatureAuthoredDtoSchema.safeParse({
      id: uuid(1),
      label: 'Rat',
      userId: uuid(2),
      systemId: uuid(3),
      category: 'BEAST',
      creatureTypeId: uuid(4),
      size: 'TINY',
      abilityScores: { STRENGTH: 2 },
      naturalArmorBonus: 0,
      hitPoints: 1,
      speeds: [],
      details: [],
      proficiencies: [],
      senses: [],
      features: [
        { id: uuid(5), label: 'Keen Smell', description: 'Smells well.', order: 1, ...feature }
      ]
    })
  it('refuses them on its features, their options and their On Use paths, each where it is', () => {
    const own = "Restrictions cannot be used on a Creature's feature or option."
    const option = { id: uuid(12), label: 'Sniff', description: 'Sniffs.', order: 1 }
    expect(parse({}).error?.issues).toBeUndefined()
    expect(parse({ options: [option] }).error?.issues).toBeUndefined()
    expect(parse({ restrictions: levelled }).error?.issues).toMatchObject([
      { path: ['features', 0, 'restrictions'], message: own }
    ])
    expect(parse({ options: [{ ...option, restrictions: levelled }] }).error?.issues).toMatchObject(
      [{ path: ['features', 0, 'options', 0, 'restrictions'], message: own }]
    )
    expect(parse({ effects: effects('ON_USE', canAct) }).error?.issues).toMatchObject([
      {
        path: ['features', 0, 'effects', 0, 'paths', 0, 'restrictions'],
        message: "On Use restrictions cannot be used on a Creature's action."
      }
    ])
  })

  it('keeps what its attack reads of a target', () => {
    const large = facet({
      subject: 'CREATURE',
      conditions: [
        condition({
          predicateCode: 'CREATURE_SIZE',
          authoringModeKind: 'SELECTED',
          sizes: ['LARGE']
        })
      ]
    })
    expect(parse({ effects: effects('ON_HIT', large) }).error?.issues).toBeUndefined()
  })

  it('refuses the grants it does not read, and every grant of an option', () => {
    const language = {
      grantKind: 'PROFICIENCY_GRANT',
      id: uuid(13),
      order: 1,
      proficiencyKind: 'LANGUAGE',
      selectionKind: 'GRANTED',
      scalingKind: 'NONE',
      authoringModeKind: 'SELECTED',
      level: 'FULL',
      languageIds: [uuid(14)]
    }
    expect(parse({ grants: { modifiers: [armor], proficiencies: [] } }).error).toBeUndefined()
    expect(parse({ grants: { proficiencies: [language] } }).error?.issues).toMatchObject([
      {
        path: ['features', 0, 'grants', 'proficiencies'],
        message: "Proficiency Grants cannot be used on a Creature's feature."
      }
    ])
    const option = {
      id: uuid(12),
      label: 'Sniff',
      description: 'Sniffs.',
      order: 1,
      grants: { modifiers: [armor] }
    }
    expect(parse({ options: [option] }).error?.issues).toMatchObject([
      {
        path: ['features', 0, 'options', 0, 'grants', 'modifiers'],
        message: "Modifier Grants cannot be used on a Creature's option."
      }
    ])
  })

  it('refuses a bonus row of a kind it has no value for, where the row is', () => {
    const charges = (...bonuses: object[]) => ({
      charges: {
        id: uuid(19),
        limitKind: 'FIXED_AMOUNT',
        scalingKind: 'NONE',
        amount: 1,
        resetKind: 'LONG_REST',
        bonuses
      }
    })
    const ability = { id: uuid(15), bonusKind: 'ABILITY_BONUS', ability: 'STRENGTH', order: 1 }
    const proficiency = { id: uuid(16), bonusKind: 'PROFICIENCY_BONUS', order: 2 }
    const skill = { id: uuid(17), bonusKind: 'SKILL_BONUS', skillId: uuid(18), order: 3 }
    expect(parse(charges(ability, proficiency)).error?.issues).toBeUndefined()
    expect(parse(charges(ability, skill)).error?.issues).toMatchObject([
      {
        path: ['features', 0, 'charges', 'bonuses', 1, 'bonusKind'],
        message:
          'A Creature has no skill total or class level to add. Choose Ability Modifier or Proficiency Bonus.'
      }
    ])
  })

  it('refuses the spellcasting ability, which a Creature cannot supply', () => {
    const result = parse({
      charges: {
        id: uuid(19),
        limitKind: 'FIXED_AMOUNT',
        scalingKind: 'NONE',
        amount: 1,
        resetKind: 'LONG_REST',
        bonuses: [{ id: uuid(15), bonusKind: 'ABILITY_BONUS', ability: 'SPELLCASTING', order: 1 }]
      }
    })
    expect(result.error?.issues).toMatchObject([
      {
        path: ['features', 0, 'charges', 'bonuses', 0, 'ability'],
        message: 'A Creature has no spellcasting ability to add. Choose an ability.'
      }
    ])
  })
})

describe('a Vehicle’s features, which are read as text (RULES-10)', () => {
  it('refuses every restriction and grant on them', () => {
    const parse = (feature: object) =>
      vehicleAuthoredDtoSchema.safeParse({
        id: uuid(1),
        label: 'Warship',
        userId: uuid(2),
        systemId: uuid(3),
        category: 'WATER',
        features: [{ id: uuid(5), label: 'Ram', description: 'Rams.', order: 1, ...feature }]
      })
    expect(parse({}).error).toBeUndefined()
    expect(
      messages(
        parse({
          restrictions: levelled,
          effects: effects('ON_USE', canAct),
          grants: { modifiers: [armor] }
        })
      )
    ).toEqual([
      "Restrictions cannot be used on a Vehicle's feature or option.",
      "Modifier Grants cannot be used on a Vehicle's feature.",
      "On Use restrictions cannot be used on a Vehicle's action."
    ])
  })
})

describe('a manifest behavior’s restrictions, which nothing applies (RULES-10)', () => {
  it('refuses them', () => {
    const [path] = effects('ON_USE', canAct)[0]!.paths
    const { restrictions: _restrictions, ...unrestricted } = path!
    expect(manifestBehaviorPathDtoSchema.safeParse(unrestricted).error).toBeUndefined()
    expect(messages(manifestBehaviorPathDtoSchema.safeParse(path))).toEqual([
      "Restrictions cannot be used on a manifest's behavior."
    ])
  })
})

import { describe, expect, it } from 'vitest'

import { modifierGrantDtoSchema } from '../grants/modifier.js'
import { creatureAuthoredDtoSchema } from '../subjects/creature.js'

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

  it('needs a condition of a context that says nothing alone', () => {
    expect(messages(parse({ subject: 'SUBCLASS', authoringModeKind: 'ALL' }))).toEqual([
      "Subclass needs a condition in a modifier's Restrictions."
    ])
    expect(messages(parse({ subject: 'EQUIPMENT', authoringModeKind: 'ALL' }))).toEqual([
      "Equipment needs a condition or a selection in a modifier's Restrictions."
    ])
    for (const context of [
      { subject: 'EQUIPMENT', authoringModeKind: 'SELECTED', equipmentIds: [uuid(1)] },
      { subject: 'CHARACTER' }
    ])
      expect(messages(parse(context))).toBeUndefined()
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
  const canAct = facet({
    subject: 'CHARACTER',
    conditions: [condition({ predicateCode: 'CAN_ACT' })]
  })
  const levelled = facet({
    subject: 'CHARACTER',
    conditions: [condition({ predicateCode: 'CHARACTER_LEVEL', min: 5 })]
  })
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
      authoringModeKind: 'ALL',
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
})

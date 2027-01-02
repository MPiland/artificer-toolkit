import { describe, expect, it } from 'vitest'

import { builderChoiceTitle, featureOptionsChoice } from '../character/builderChoiceTitles.js'

const fighter = { kind: 'CLASS', classId: 'fighter', classLevel: 3 } as const
const human = { kind: 'RACE', raceId: 'human' } as const
const linguist = { kind: 'FEAT', featId: 'linguist' } as const

describe('the name of a missing choice', () => {
  it.each([
    ['a class', 'Fighting Style, Fighter 1', 'Fighting Style', fighter, 'Fighter', 1],
    [
      'a subclass',
      'Additional Style, Champion 10',
      'Additional Style',
      { kind: 'SUBCLASS', subclassId: 'champion' } as const,
      'Champion',
      10
    ],
    ['a race', 'Extra Language, Human', 'Extra Language', human, 'Human', 1],
    ['a race above level 1', 'Gift, Human, level 5', 'Gift', human, 'Human', 5],
    ['a feat', 'Languages, Linguist', 'Languages', linguist, 'Linguist', 1],
    ['a feature named like its source', 'Linguist', 'Linguist', linguist, 'Linguist', 1]
  ])('of %s', (_source, title, what, source, sourceLabel, level) => {
    expect(builderChoiceTitle({ what, source, sourceLabel, level })).toBe(title)
  })

  it('names feature options by the level that asks for the next missing one', () => {
    const feature = {
      id: 'metamagic',
      label: 'Metamagic',
      optionChoices: [
        { level: 10, count: 1 },
        { level: 3, count: 2 },
        { level: 17, count: 1 }
      ]
    }
    const titleWith = (selected: number) =>
      featureOptionsChoice(
        feature,
        {
          source: { kind: 'CLASS', classId: 'sorcerer', classLevel: 12 },
          sourceLabel: 'Sorcerer',
          level: 12
        },
        selected
      ).title
    expect([0, 1, 2, 3].map(titleWith)).toEqual([
      'Metamagic, Sorcerer 3',
      'Metamagic, Sorcerer 3',
      'Metamagic, Sorcerer 10',
      'Metamagic, Sorcerer 10'
    ])
  })
})

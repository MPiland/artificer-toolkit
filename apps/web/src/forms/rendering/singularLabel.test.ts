import { describe, expect, it } from 'vitest'

import { singularLabel } from './singularLabel'

describe('singularLabel', () => {
  it.each([
    ['Senses', 'Sense'],
    ['Uses', 'Use'],
    ['Damages', 'Damage'],
    ['Classes', 'Class'],
    ['Reduction Bonuses', 'Reduction Bonus'],
    ['Boxes', 'Box'],
    ['Switches', 'Switch'],
    ['Abilities', 'Ability'],
    ['Active Effects', 'Active Effect'],
    ['Class', 'Class'],
    ['Bonus', 'Bonus'],
    ['Movement', 'Movement']
  ])('names one row of %s a %s', (list, row) => {
    expect(singularLabel(list)).toBe(row)
  })
})

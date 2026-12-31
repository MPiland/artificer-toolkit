import { brownBear } from '@artificer-toolkit/source-data/srd/creatures/brown-bear.js'
import { describe, expect, it } from 'vitest'

import { parsePublicationDocument } from '../authoredPublicationRead.js'
import { findAbilityScoreRefusal, requireAuthoredAbilities } from '../systemAbilities.js'

describe('authored ability scores', () => {
  it('accepts a Creature scored on exactly its System abilities', () => {
    expect(() =>
      requireAuthoredAbilities(parsePublicationDocument('CREATURE', brownBear))
    ).not.toThrow()
  })

  it('refuses a Creature score under an ability the System does not list', () => {
    const creature = parsePublicationDocument('CREATURE', {
      ...brownBear,
      abilityScores: { ...brownBear.abilityScores, SANITY: 12 }
    })
    expect(() => requireAuthoredAbilities(creature)).toThrow(
      'The Game System does not define the ability "SANITY".'
    )
  })

  it('refuses a Creature missing a score for a System ability', () => {
    const { CHARISMA: _charisma, ...abilityScores } = brownBear.abilityScores
    const creature = parsePublicationDocument('CREATURE', { ...brownBear, abilityScores })
    expect(() => requireAuthoredAbilities(creature)).toThrow(
      'The Creature has no score for CHARISMA.'
    )
  })

  it('returns the refusal to a caller that shows it, and nothing for a complete Creature', () => {
    const { CHARISMA: _charisma, ...abilityScores } = brownBear.abilityScores

    expect(findAbilityScoreRefusal(parsePublicationDocument('CREATURE', brownBear))).toBeUndefined()
    expect(
      findAbilityScoreRefusal(parsePublicationDocument('CREATURE', { ...brownBear, abilityScores }))
    ).toBe('The Creature has no score for CHARISMA.')
  })
})

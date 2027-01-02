import { describe, expect, it } from 'vitest'
import type { CharacterFormValues } from '../core/characterBuilder.types'
import { clearBackgroundDependents, clearRemovedOptionChoices } from './dependencyClearing'
import { EMPTY_CHARACTER_FORM_VALUES } from './formNormalization'

type Intent = CharacterFormValues['intent']

const acquisition = (optionIds: string[]): Intent['featureAcquisitions'][number] => ({
  id: 'acquisition-specialty',
  featureId: 'feature-specialty',
  source: { kind: 'FEAT', featId: 'feat-linguist' },
  timing: { kind: 'IMMEDIATE' },
  selections: [{ selectionKey: 'options', values: [{ kind: 'IDS', ids: optionIds }] }]
})

describe('clearRemovedOptionChoices', () => {
  const ofFeat = {
    id: 'selection-language',
    grantId: 'grant-language',
    source: { kind: 'FEAT' as const, featId: 'feat-linguist' },
    timing: { kind: 'IMMEDIATE' as const },
    targetIds: ['elvish']
  }
  const ofOption = {
    ...ofFeat,
    id: 'selection-guide',
    grantId: 'grant-guide',
    source: {
      kind: 'OPTION' as const,
      acquiredParentId: 'acquisition-specialty',
      optionId: 'guide'
    }
  }

  it('keeps what a chosen option asks for', () => {
    expect(clearRemovedOptionChoices([ofFeat, ofOption], [acquisition(['guide'])])).toEqual([
      ofFeat,
      ofOption
    ])
  })

  it.each([
    ['another option is chosen', [acquisition(['scribe'])]],
    ['the feature choice is cleared', []]
  ])('drops it once %s', (_case, acquisitions) => {
    expect(clearRemovedOptionChoices([ofFeat, ofOption], acquisitions)).toEqual([ofFeat])
  })
  it('drops them with the Background whose feature had the option', () => {
    const source = { kind: 'BACKGROUND' as const, backgroundId: 'background-sage' }
    const cleared = clearBackgroundDependents({
      ...EMPTY_CHARACTER_FORM_VALUES,
      intent: {
        ...EMPTY_CHARACTER_FORM_VALUES.intent,
        featureAcquisitions: [{ ...acquisition(['guide']), source }],
        chosenGrantSelections: [ofFeat, ofOption]
      }
    })
    expect(cleared.intent.chosenGrantSelections).toEqual([ofFeat])
  })
})

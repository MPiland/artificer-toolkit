import {
  srdBuilderPayload,
  srdCharacter,
  withSrdChoicesAnswered
} from '@artificer-toolkit/rules-runtime/testing/srdBuilder'
import { srdBackgrounds } from '@artificer-toolkit/source-data/srd/backgrounds/index.js'
import { srdClasses } from '@artificer-toolkit/source-data/srd/classes/index.js'
import { describe, expect, it } from 'vitest'
import { clearLostLevelAnswers } from './dependencyClearing'
import { toCharacterFormValues } from './formNormalization'

const classId = (label: string) => srdClasses.find((record) => record.label === label)!.id

/** Every SRD Class answers every choice it is asked, then loses levels, over the real rules. */
describe('clearLostLevelAnswers', () => {
  it.each([
    { label: 'Bard', subclass: 'College of Lore', from: 10, to: 2 },
    { label: 'Fighter', subclass: 'Champion', from: 10, to: 9 },
    { label: 'Ranger', subclass: 'Hunter', from: 3, to: 1 },
    { label: 'Warlock', subclass: 'The Fiend', from: 11, to: 1 },
    { label: 'Wizard', subclass: 'School of Evocation', from: 20, to: 1 }
  ])(
    'leaves a $label lowered from $from to $to nothing without a control to fix it',
    async ({ label, subclass, from, to }) => {
      const answered = await withSrdChoicesAnswered(
        srdCharacter({
          background: { backgroundId: srdBackgrounds[0]!.id },
          classes: [{ classId: classId(label), classLevel: from, subclassId: classId(subclass) }]
        })
      )
      const { references } = await srdBuilderPayload(answered)
      const lowered = clearLostLevelAnswers(
        {
          ...toCharacterFormValues({ character: answered }),
          intent: {
            ...toCharacterFormValues({ character: answered }).intent,
            classes: [{ ...answered.intent.classes[0]!, classLevel: to }]
          }
        },
        references.classes
      )
      const { view } = await srdBuilderPayload({
        ...answered,
        intent: { ...answered.intent, ...lowered.intent }
      })

      expect(view.review.items.filter((item) => !item.choice)).toEqual([])
      // The level 1 answers are still given, so nothing at level 1 is asked again.
      const [lost] = view.classes.selectedClasses
      for (const choice of lost!.grantChoices)
        expect(choice.selectedTargetIds, choice.title).toHaveLength(choice.requiredCount)
      for (const choice of lost!.featureChoices)
        expect(choice.selectedOptionIds.length, choice.title).toBeGreaterThanOrEqual(
          choice.requiredCount
        )
    },
    30_000
  )
})

import { acolyte } from '@artificer-toolkit/source-data/srd/backgrounds/acolyte.js'
import { bard } from '@artificer-toolkit/source-data/srd/classes/bard.js'
import { rogue } from '@artificer-toolkit/source-data/srd/classes/rogue.js'
import { wizard } from '@artificer-toolkit/source-data/srd/classes/wizard.js'
import { human } from '@artificer-toolkit/source-data/srd/races/human.js'
import { describe, expect, it } from 'vitest'

import { PROFICIENCY_GROUPS } from '../character/proficiencyGroups.js'
import { srdBuilderPayload, srdCharacter } from '../testing/srdBuilder.js'

const acolyteBard = () =>
  srdCharacter({
    race: { raceId: human.id },
    background: { backgroundId: acolyte.id },
    classes: [{ classId: bard.id, classLevel: 1 }]
  })

describe('Builder proficiency groups', () => {
  it('shows the SRD Acolyte fixed skills and its language choice on the Background view', async () => {
    const { view } = await srdBuilderPayload(acolyteBard())
    const languageGrantId = acolyte.proficiencies?.find(
      (proficiency) => proficiency.proficiencyKind === 'LANGUAGE'
    )?.id
    const languageChoice = view.background.grantChoices.find(
      (choice) => choice.grantId === languageGrantId
    )

    expect(languageChoice).toBeDefined()
    expect(
      view.background.proficiencyGroups.map((group) => ({
        ...group,
        granted: group.granted.map(({ label }) => label)
      }))
    ).toEqual([
      {
        id: `proficiencies:SKILLS:BACKGROUND:${acolyte.id}`,
        category: 'SKILLS',
        label: 'Skills',
        granted: ['Insight', 'Religion'],
        choiceInstructions: [],
        choiceIds: []
      },
      {
        id: `proficiencies:LANGUAGES:BACKGROUND:${acolyte.id}`,
        category: 'LANGUAGES',
        label: 'Languages',
        granted: [],
        choiceInstructions: [
          { label: expect.stringMatching(/^Choose (any )?2\b/), required: true }
        ],
        choiceIds: [languageChoice!.id]
      }
    ])
  }, 30_000)

  it('groups the SRD Bard instrument choice under Tools with one instruction', async () => {
    const { view } = await srdBuilderPayload(acolyteBard())
    const instrumentGrant =
      bard.category === 'BASE'
        ? bard.proficiencies?.find(
            (proficiency) =>
              proficiency.proficiencyKind === 'EQUIPMENT' && proficiency.selectionKind === 'CHOSEN'
          )
        : undefined
    const bardView = view.classes.selectedClasses[0]
    const instrumentChoice = bardView?.grantChoices.find(
      (choice) => choice.grantId === instrumentGrant?.id
    )
    const tools = bardView?.proficiencyGroups.find((group) => group.category === 'TOOLS')

    expect(instrumentChoice).toBeDefined()
    expect(tools?.choiceInstructions).toEqual([
      { label: expect.stringMatching(/^Choose 3 from /), required: true }
    ])
    expect(tools?.choiceIds).toEqual([instrumentChoice!.id])
    expect(bardView?.proficiencyGroups.map((group) => group.category)).not.toContain('OTHER')
  }, 30_000)

  it.each([
    {
      second: 'Bard',
      classId: bard.id,
      granted: { ARMOR: ['Light armor'] },
      asks: { TOOLS: /^Choose 1 from /, SKILLS: /^Choose any 1$/ }
    },
    {
      second: 'Rogue',
      classId: rogue.id,
      granted: { ARMOR: ['Light armor'], TOOLS: ["Thieves' Tools"] },
      asks: { SKILLS: /^Choose 1 from / }
    }
  ])(
    'lists what a second class gives, not what $second gives at level 1',
    async ({ classId, granted, asks }) => {
      const { view } = await srdBuilderPayload(
        srdCharacter({
          classes: [
            { classId: wizard.id, classLevel: 1 },
            { classId, classLevel: 1 }
          ]
        })
      )
      const groups = view.classes.selectedClasses[1]!.proficiencyGroups

      expect(groups.map(({ category }) => category)).toEqual(
        PROFICIENCY_GROUPS.map(({ category }) => category).filter(
          (category) => category in granted || category in asks
        )
      )
      expect(
        Object.fromEntries(
          groups
            .filter((group) => group.granted.length)
            .map((group) => [group.category, group.granted.map(({ label }) => label)])
        )
      ).toEqual(granted)
      expect(
        Object.fromEntries(
          groups
            .filter((group) => group.choiceInstructions.length)
            .map((group) => [group.category, group.choiceInstructions[0]!.label])
        )
      ).toEqual(
        Object.fromEntries(
          Object.entries(asks).map(([category, label]) => [category, expect.stringMatching(label)])
        )
      )
    },
    30_000
  )
})

import { acolyte } from '@artificer-toolkit/source-data/srd/backgrounds/acolyte.js'
import { bard } from '@artificer-toolkit/source-data/srd/classes/bard.js'
import { srdClasses } from '@artificer-toolkit/source-data/srd/classes/index.js'
import { human } from '@artificer-toolkit/source-data/srd/races/human.js'
import { SRD_SKILLS } from '@artificer-toolkit/source-data/srd/vocabulary.js'
import { describe, expect, it } from 'vitest'

import type { ProficiencyGroupCategory } from '../character/proficiencyGroups.js'
import { srdBuilderPayload, srdCharacter } from '../testing/srdBuilder.js'

type Groups = Partial<Record<ProficiencyGroupCategory, string[]>>

const INSTRUMENTS = [
  'Bagpipes',
  'Drum',
  'Dulcimer',
  'Flute',
  'Lute',
  'Lyre',
  'Horn',
  'Pan Flute',
  'Shawm',
  'Viol'
]

const srdClassId = (label: string) => srdClasses.find((record) => record.label === label)!.id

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

  // SRD 5.1, Multiclassing Proficiencies. A new Class gives these and nothing else it starts with.
  it.each<{ second: string; granted?: Groups; asks?: Groups }>([
    {
      second: 'Barbarian',
      granted: { ARMOR: ['Shields'], WEAPONS: ['Martial weapons', 'Simple weapons'] }
    },
    {
      second: 'Bard',
      granted: { ARMOR: ['Light armor'] },
      asks: { SKILLS: SRD_SKILLS.map(({ label }) => label), TOOLS: INSTRUMENTS }
    },
    { second: 'Cleric', granted: { ARMOR: ['Light armor', 'Medium armor', 'Shields'] } },
    { second: 'Druid', granted: { ARMOR: ['Light armor', 'Medium armor', 'Shields'] } },
    {
      second: 'Fighter',
      granted: {
        ARMOR: ['Light armor', 'Medium armor', 'Shields'],
        WEAPONS: ['Martial weapons', 'Simple weapons']
      }
    },
    { second: 'Monk', granted: { WEAPONS: ['Shortsword', 'Simple weapons'] } },
    {
      second: 'Paladin',
      granted: {
        ARMOR: ['Light armor', 'Medium armor', 'Shields'],
        WEAPONS: ['Martial weapons', 'Simple weapons']
      }
    },
    {
      second: 'Ranger',
      granted: {
        ARMOR: ['Light armor', 'Medium armor', 'Shields'],
        WEAPONS: ['Martial weapons', 'Simple weapons']
      },
      asks: {
        SKILLS: [
          'Animal Handling',
          'Athletics',
          'Insight',
          'Investigation',
          'Nature',
          'Perception',
          'Stealth',
          'Survival'
        ]
      }
    },
    {
      second: 'Rogue',
      granted: { ARMOR: ['Light armor'], TOOLS: ["Thieves' Tools"] },
      asks: {
        SKILLS: [
          'Acrobatics',
          'Athletics',
          'Deception',
          'Insight',
          'Intimidation',
          'Investigation',
          'Perception',
          'Performance',
          'Persuasion',
          'Sleight of Hand',
          'Stealth'
        ]
      }
    },
    { second: 'Sorcerer' },
    { second: 'Warlock', granted: { ARMOR: ['Light armor'], WEAPONS: ['Simple weapons'] } },
    { second: 'Wizard' }
  ])(
    'gives a second class $second its multiclass proficiencies and no others',
    async ({ second, granted = {}, asks = {} }) => {
      const classId = srdClassId(second)
      const { view } = await srdBuilderPayload(
        srdCharacter({
          classes: [
            { classId: srdClassId(second === 'Wizard' ? 'Sorcerer' : 'Wizard'), classLevel: 1 },
            { classId, classLevel: 1 }
          ]
        })
      )
      const { grantChoices, proficiencyGroups } = view.classes.selectedClasses[1]!
      const byGroup = (list: (group: (typeof proficiencyGroups)[number]) => string[]) =>
        Object.fromEntries(
          proficiencyGroups
            .map((group) => [group.category, list(group).toSorted()] as const)
            .filter(([, labels]) => labels.length)
        )
      const asked = (group: (typeof proficiencyGroups)[number]) =>
        grantChoices.filter(({ id }) => group.choiceIds.includes(id))

      expect(byGroup((group) => group.granted.map(({ label }) => label))).toEqual(granted)
      expect(
        byGroup((group) => asked(group).flatMap(({ options }) => options.map((o) => o.label)))
      ).toEqual(Object.fromEntries(Object.entries(asks).map(([id, list]) => [id, list.toSorted()])))
      for (const group of proficiencyGroups) {
        expect(asked(group).map(({ requiredCount }) => requiredCount)).toEqual(
          group.category in asks ? [1] : []
        )
        expect(group.choiceInstructions).toHaveLength(group.category in asks ? 1 : 0)
      }
    },
    30_000
  )
})

import type { CharacterAuthored } from '@artificer-toolkit/shared/subjects/authored'
import { acolyte } from '@artificer-toolkit/source-data/srd/backgrounds/acolyte.js'
import { bard } from '@artificer-toolkit/source-data/srd/classes/bard.js'
import { srdEquipment } from '@artificer-toolkit/source-data/srd/equipment/index.js'
import { human } from '@artificer-toolkit/source-data/srd/races/human.js'
import { describe, expect, it } from 'vitest'

import { prepareCharacterBuilderFromContext } from '../character/builderPreparation.js'
import { toCharacterBuilderPayload } from '../character/characterBuilderView.js'
import {
  assembleCharacterBuilderContext,
  prepareCharacterRuleContext,
  requireCharacterPresentation
} from '../character/contextPreparation.js'
import { createSnapshotReaders } from '../character/snapshotReaders.js'
import { emptyCharacter, scopeObjects, system } from '../testing/characterContextFixtures.js'

async function srdBuilderView() {
  const readers = createSnapshotReaders(
    scopeObjects({ RACE: [human], CLASS: [bard], BACKGROUND: [acolyte], EQUIPMENT: srdEquipment })
  )
  const empty = emptyCharacter()
  const character: CharacterAuthored = {
    ...empty,
    intent: {
      ...empty.intent,
      race: { raceId: human.id },
      background: { backgroundId: acolyte.id },
      classes: [{ classId: bard.id, classLevel: 1 }]
    }
  }
  const ruleContext = requireCharacterPresentation(
    await prepareCharacterRuleContext(character, system, undefined, readers)
  )
  const context = await assembleCharacterBuilderContext(character, ruleContext, {
    scope: 'resolution',
    readers
  })
  const prepared = await prepareCharacterBuilderFromContext({
    character,
    current: null,
    mode: 'create',
    context
  })
  return toCharacterBuilderPayload(
    prepared.character,
    prepared.resolution,
    prepared.context.presentation
  ).view
}

describe('Builder proficiency groups', () => {
  it('shows the SRD Acolyte fixed skills and its language choice on the Background view', async () => {
    const view = await srdBuilderView()
    const languageGrantId = acolyte.proficiencies?.find(
      (proficiency) => proficiency.proficiencyKind === 'LANGUAGE'
    )?.id
    const languageChoice = view.background.grantChoices.find(
      (choice) => choice.grantId === languageGrantId
    )

    expect(languageChoice).toBeDefined()
    expect(view.background.proficiencyGroups).toEqual([
      {
        category: 'SKILLS',
        label: 'Skills',
        grantedEntries: ['Insight', 'Religion'],
        choiceInstructions: [],
        choiceIds: []
      },
      {
        category: 'LANGUAGES',
        label: 'Languages',
        grantedEntries: [],
        choiceInstructions: [
          { label: expect.stringMatching(/^Choose (any )?2\b/), required: true }
        ],
        choiceIds: [languageChoice!.id]
      }
    ])
  }, 30_000)

  it('groups the SRD Bard instrument choice under Tools with one instruction', async () => {
    const view = await srdBuilderView()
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
})

import type { CharacterBuilderPayloadDto } from '@artificer-toolkit/schema/api/characterBuilder'
import type { CharacterAuthored } from '@artificer-toolkit/shared/subjects/authored'
import { srdBackgrounds } from '@artificer-toolkit/source-data/srd/backgrounds/index.js'
import { srdClasses } from '@artificer-toolkit/source-data/srd/classes/index.js'
import { srdEquipment } from '@artificer-toolkit/source-data/srd/equipment/index.js'
import { srdFeats } from '@artificer-toolkit/source-data/srd/feats/index.js'
import { srdRaces } from '@artificer-toolkit/source-data/srd/races/index.js'
import { srdSpells } from '@artificer-toolkit/source-data/srd/spells/index.js'

import { resolveSnapshotCharacterBuilderPayload } from '../character/snapshotBuilderEvaluation.js'
import { createSnapshotReaders } from '../character/snapshotReaders.js'
import { emptyCharacter, scopeObjects, system } from './characterContextFixtures.js'

let readers: ReturnType<typeof createSnapshotReaders> | undefined

/** What the Builder shows for the Character while the player edits, over the whole SRD. */
export function srdBuilderPayload(
  character: CharacterAuthored
): Promise<CharacterBuilderPayloadDto> {
  readers ??= createSnapshotReaders(
    scopeObjects({
      RACE: srdRaces,
      CLASS: srdClasses,
      BACKGROUND: srdBackgrounds,
      EQUIPMENT: srdEquipment,
      FEAT: srdFeats,
      SPELL: srdSpells
    })
  )
  return resolveSnapshotCharacterBuilderPayload(
    {
      character,
      previousCharacter: null,
      mode: 'create',
      system,
      publicId: 'srd-builder',
      baseActiveUpdatedAt: null,
      contentMaturity: null
    },
    readers
  )
}

/** A new Character with these intent rows and nothing answered. */
export function srdCharacter(intent: Partial<CharacterAuthored['intent']>): CharacterAuthored {
  const empty = emptyCharacter()
  return { ...empty, intent: { ...empty.intent, ...intent } }
}

/** The Character after the first open options answer every feature, grant and spell choice asked. */
export async function withSrdChoicesAnswered(
  character: CharacterAuthored
): Promise<CharacterAuthored> {
  let answered = character
  // An answered option can ask for more, so each pass answers what the last one revealed.
  for (let pass = 0; pass < 5; pass += 1) {
    const { view } = await srdBuilderPayload(answered)
    const { selectedClasses } = view.classes
    const steps = [view.race, view.background, ...selectedClasses, ...view.feats]
    const next: CharacterAuthored['intent'] = {
      ...answered.intent,
      featureAcquisitions: steps
        .flatMap((step) => step.featureChoices)
        .map((choice) => ({
          id: `features:${choice.id}`,
          featureId: choice.featureId,
          source: choice.source,
          timing: choice.timing,
          selections: [
            {
              selectionKey: choice.selectionKey,
              values: [{ kind: 'IDS', ids: openOptionIds(choice.options, choice.requiredCount) }]
            }
          ]
        })),
      chosenGrantSelections: steps
        .flatMap((step) => step.grantChoices)
        .map((choice) => ({
          id: choice.id,
          grantId: choice.grantId,
          source: choice.source,
          timing: choice.timing,
          progressionLevel: choice.progressionLevel,
          targetIds: openOptionIds(choice.options, choice.requiredCount)
        })),
      spellSelections: selectedClasses
        .flatMap((step) => step.spellChoices)
        .map((choice) => ({
          id: choice.id,
          source: choice.source,
          timing: choice.timing,
          spells: [
            ...openOptionIds(choice.cantripOptions, choice.cantripLimit),
            ...openOptionIds(choice.spellOptions, choice.learnedSpellLimit)
          ]
        }))
    }
    if (JSON.stringify(next) === JSON.stringify(answered.intent)) break
    answered = { ...answered, intent: next }
  }
  return answered
}

const openOptionIds = (
  options: readonly { id: string; disabled?: boolean }[],
  count: number
): string[] =>
  options
    .filter((option) => !option.disabled)
    .slice(0, count)
    .map((option) => option.id)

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
  let { intent } = character
  // An answer can ask for more and close other options, so each pass answers what is still asked.
  for (let pass = 0; pass < 8; pass += 1) {
    const { view } = await srdBuilderPayload({ ...character, intent })
    const steps = [
      view.race,
      view.background,
      ...view.classes.selectedClasses.map(({ spellChoices: _, ...step }) => step),
      ...view.feats
    ]
    const taken = new Set<string>()
    const pick = (options: readonly { id: string; disabled?: boolean }[], count: number) => {
      const ids = options
        .filter((option) => !option.disabled && !taken.has(option.id))
        .slice(0, count)
        .map((option) => option.id)
      for (const id of ids) taken.add(id)
      return ids
    }

    const features = steps
      .flatMap((step) => step.featureChoices)
      .filter((choice) => choice.selectedOptionIds.length < choice.requiredCount)
      .map((choice) => ({
        id: `features:${choice.id}`,
        featureId: choice.featureId,
        source: choice.source,
        timing: choice.timing,
        selections: [
          {
            selectionKey: choice.selectionKey,
            values: [{ kind: 'IDS' as const, ids: pick(choice.options, choice.requiredCount) }]
          }
        ]
      }))
    const grants = steps
      .flatMap((step) => step.grantChoices)
      .filter((choice) => choice.selectedTargetIds.length < choice.requiredCount)
      .map((choice) => ({
        id: choice.id,
        grantId: choice.grantId,
        source: choice.source,
        timing: choice.timing,
        progressionLevel: choice.progressionLevel,
        targetIds: pick(choice.options, choice.requiredCount)
      }))
      .filter(({ targetIds }) => targetIds.length > 0)
    const spells = view.classes.selectedClasses
      .flatMap((step) => step.spellChoices)
      .filter((choice) => !choice.selectedCantripIds.length && !choice.selectedSpellIds.length)
      .flatMap(({ source, ...choice }) =>
        source.kind === 'CLASS' || source.kind === 'SUBCLASS'
          ? [
              {
                id: choice.id,
                source,
                timing: choice.timing,
                spells: [
                  ...pick(choice.cantripOptions, choice.cantripLimit),
                  ...pick(choice.spellOptions, choice.learnedSpellLimit)
                ]
              }
            ]
          : []
      )
    if (!features.length && !grants.length && !spells.length) break
    intent = {
      ...intent,
      featureAcquisitions: [...intent.featureAcquisitions, ...features],
      chosenGrantSelections: [...(intent.chosenGrantSelections ?? []), ...grants],
      spellSelections: [...(intent.spellSelections ?? []), ...spells]
    }
  }
  return { ...character, intent }
}

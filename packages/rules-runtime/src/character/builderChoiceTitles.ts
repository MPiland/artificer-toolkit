import type { CompiledFeature } from '@artificer-toolkit/shared/compilers'
import {
  getCharacterProvenanceIdentityKey,
  type CharacterProvenance
} from '@artificer-toolkit/shared/subjects/authored'
import { CHARACTER_BUILDER_CHOICE_ID } from '@artificer-toolkit/schema/api/characterBuilderChoices'

import type { CharacterBuilderChoiceRef } from './builderTypes.js'

export const ABILITIES_CHOICE: CharacterBuilderChoiceRef = {
  id: CHARACTER_BUILDER_CHOICE_ID.ABILITIES,
  title: 'Ability Scores'
}
export const HIT_POINTS_CHOICE: CharacterBuilderChoiceRef = {
  id: CHARACTER_BUILDER_CHOICE_ID.HIT_POINTS,
  title: 'Hit Points'
}

/**
 * How the Builder names a choice: what is chosen, then what asks for it and from which level, as in
 * "Fighting Style, Fighter 1" or "Extra Language, Human". Only a Class counts its own levels, so any
 * other source names the character level, and only when it is above 1.
 */
export function builderChoiceTitle(choice: {
  what: string
  source: CharacterProvenance
  sourceLabel: string
  level: number
}): string {
  const { what, source, sourceLabel, level } = choice
  if (source.kind === 'CLASS' || source.kind === 'SUBCLASS')
    return `${what}, ${sourceLabel} ${level}`
  return [
    what,
    ...(sourceLabel === what ? [] : [sourceLabel]),
    ...(level > 1 ? [`level ${level}`] : [])
  ].join(', ')
}

/** The options a granted feature asks for, named by the level that asks for the next missing one. */
export function featureOptionsChoice(
  feature: Pick<CompiledFeature, 'id' | 'label' | 'availableAtLevel' | 'optionChoices'>,
  granted: { source: CharacterProvenance; sourceLabel: string; level: number },
  selectedCount: number
): CharacterBuilderChoiceRef {
  const reached = (feature.optionChoices ?? [])
    .filter((choice) => choice.level <= granted.level)
    .sort((left, right) => left.level - right.level)
  let asked = 0
  const next = reached.find((choice) => (asked += choice.count) > selectedCount) ?? reached.at(-1)
  return {
    id: `options:${encodeURIComponent(feature.id)}:${getCharacterProvenanceIdentityKey(granted.source)}`,
    title: builderChoiceTitle({
      what: feature.label,
      source: granted.source,
      sourceLabel: granted.sourceLabel,
      level: Math.max(next?.level ?? 1, feature.availableAtLevel ?? 1)
    })
  }
}

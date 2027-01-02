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

type BuilderSource = { source: CharacterProvenance; sourceLabel: string; level: number }

const countsOwnLevels = ({ source }: BuilderSource) =>
  source.kind === 'CLASS' || source.kind === 'SUBCLASS'

/**
 * How the Builder names a source, as in "Fighter 1" or "Human". Only a Class counts its own levels,
 * so any other source names the character level, and only when it is above 1.
 */
export function builderSourceName(from: BuilderSource): string {
  const { sourceLabel, level } = from
  if (countsOwnLevels(from)) return `${sourceLabel} ${level}`
  return level > 1 ? `${sourceLabel}, level ${level}` : sourceLabel
}

/**
 * How the Builder names a choice, or a record that gives something: what it is, then its source, as
 * in "Fighting Style, Fighter 1" or "Extra Language, Human".
 */
export function builderChoiceTitle(choice: BuilderSource & { what: string }): string {
  const name = builderSourceName(choice)
  return choice.sourceLabel === choice.what && !countsOwnLevels(choice)
    ? name
    : `${choice.what}, ${name}`
}

export const featureOptionsChoiceId = (featureId: string, source: CharacterProvenance) =>
  `options:${encodeURIComponent(featureId)}:${getCharacterProvenanceIdentityKey(source)}`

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
    id: featureOptionsChoiceId(feature.id, granted.source),
    title: builderChoiceTitle({
      what: feature.label,
      source: granted.source,
      sourceLabel: granted.sourceLabel,
      level: Math.max(next?.level ?? 1, feature.availableAtLevel ?? 1)
    })
  }
}

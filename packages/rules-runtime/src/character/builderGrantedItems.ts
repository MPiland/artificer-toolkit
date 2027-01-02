import { AUTHORING_SELECTION_KIND, GRANT_KIND } from '@artificer-toolkit/shared/core'
import {
  getCharacterProvenanceIdentityKey,
  isSameCharacterProvenanceIdentity,
  type CharacterAuthored,
  type CharacterProvenance
} from '@artificer-toolkit/shared/subjects/authored'
import type {
  CharacterBuilderGrantedGroupDto,
  CharacterBuilderGrantedItemDto
} from '@artificer-toolkit/schema/api/characterBuilder'
import { characterFeatureChoiceId } from '@artificer-toolkit/schema/api/characterBuilderChoices'

import { createProficiencyVocabulary, getProficiencyTargets } from './builderCatalog.js'
import {
  builderChoiceTitle,
  builderSourceName,
  featureOptionsChoiceId
} from './builderChoiceTitles.js'
import { characterBuilderSectionOfSource } from './builderPresentation.js'
import type { CharacterBuilderResolution } from './builderTypes.js'
import {
  listGrantedFeats,
  type CharacterBuilderChosenGrantChoice,
  type CharacterChosenGrantOwner
} from './chosenGrantChoiceResolver.js'
import { PROFICIENCY_GROUPS, type ProficiencyGroupCategory } from './proficiencyGroups.js'

type GrantedSource = CharacterBuilderGrantedItemDto['sources'][number]

/** One thing the Character has, in the group and section the Review step lists it under. */
export type CharacterGrantedItem = CharacterBuilderGrantedItemDto & {
  groupId: CharacterBuilderGrantedGroupDto['id']
  sectionLabel?: string
}

/** What gives a record's own proficiencies: a subclass's are shown with its Class. */
export const proficiencyRootOf = ({
  source,
  timing
}: CharacterChosenGrantOwner): CharacterProvenance =>
  timing.kind === 'CLASS_LEVEL' ? { kind: 'CLASS', classId: timing.classId } : source

export const proficiencyGroupId = (category: ProficiencyGroupCategory, root: CharacterProvenance) =>
  `proficiencies:${category}:${getCharacterProvenanceIdentityKey(root)}`

const spellSectionLabel = (level: number) => (level === 0 ? 'Cantrips' : `Level ${level}`)

/**
 * Every proficiency, feature and Spell the Character has, once each, with everything that gives it.
 * A source opens the control that picked it, or else the feature or group that shows it. Things the
 * player reads as the same, such as Extra Attack from two Classes, are one item.
 */
export function listCharacterGrantedItems(
  character: CharacterAuthored,
  resolution: CharacterBuilderResolution
): CharacterGrantedItem[] {
  const { catalog, chosenGrantChoices, featGivers, grants, registry } = resolution
  const vocabulary = createProficiencyVocabulary(registry.system, catalog.equipment)
  const spells = new Map(catalog.spells.map((spell) => [spell.id, spell]))
  const items = new Map<string, CharacterGrantedItem>()

  const add = (
    groupId: CharacterGrantedItem['groupId'],
    sectionLabel: string | undefined,
    label: string,
    source: GrantedSource
  ) => {
    const key = JSON.stringify([groupId, sectionLabel, label])
    const item = items.get(key) ?? { groupId, sectionLabel, label, sources: [] }
    if (!item.sources.some((other) => other.label === source.label)) item.sources.push(source)
    items.set(key, item)
  }
  const addSpell = (spellId: string, source: GrantedSource) => {
    const spell = spells.get(spellId)
    if (spell) add('SPELLS', spellSectionLabel(spell.level), spell.label, source)
  }

  // A feat is shown where it is given, and only when it asks for something.
  const featureIdOf = (source: CharacterProvenance, featureId = ''): string => {
    const giver = source.kind === 'FEAT' ? featGivers.get(source.featId) : undefined
    if (!giver) return characterFeatureChoiceId(featureId, source)
    return giver.choiceId ?? featureIdOf(giver.source, giver.featureId)
  }
  const sourceOf = (
    owner: CharacterChosenGrantOwner,
    id: string,
    level = owner.level
  ): GrantedSource => ({
    id,
    label: ownerName(owner, level),
    sectionId: characterBuilderSectionOfSource(owner.recordSource, featGivers)
  })
  const fixedSource = (
    owner: CharacterChosenGrantOwner,
    category: ProficiencyGroupCategory = 'OTHER'
  ) => {
    const { optionOf, ownerFeatureId, recordSource } = owner
    if (optionOf && ownerFeatureId)
      return sourceOf(owner, featureOptionsChoiceId(ownerFeatureId, recordSource))
    return ownerFeatureId || recordSource.kind === 'FEAT'
      ? sourceOf(owner, featureIdOf(recordSource, ownerFeatureId))
      : sourceOf(owner, proficiencyGroupId(category, proficiencyRootOf(owner)))
  }
  const pickSource = (
    owner: CharacterChosenGrantOwner,
    choice: Pick<CharacterBuilderChosenGrantChoice, 'id' | 'progressionLevel'>
  ) => sourceOf(owner, choice.id, choice.progressionLevel)

  for (const { choice, source, sourceLabel, level } of resolution.spellRequirements) {
    const learned = character.intent.spellSelections?.find((selection) =>
      isSameCharacterProvenanceIdentity(selection.source, source)
    )
    for (const spellId of learned?.spells ?? [])
      addSpell(spellId, {
        id: choice.id,
        label: builderSourceName({ source, sourceLabel, level }),
        sectionId: characterBuilderSectionOfSource(source, featGivers)
      })
  }

  for (const owner of resolution.grantOwners) {
    for (const grant of owner.grants.proficiencies ?? []) {
      if (grant.selectionKind !== AUTHORING_SELECTION_KIND.GRANTED) continue
      for (const { category, label } of getProficiencyTargets(grant, vocabulary).targets)
        add('PROFICIENCIES', groupLabel(category), label, fixedSource(owner, category))
    }
    for (const grant of owner.grants.spells ?? []) {
      if (grant.selectionKind !== AUTHORING_SELECTION_KIND.GRANTED) continue
      for (const access of resolution.spellAccess)
        if (access.grantId === grant.id) addSpell(access.spellId, fixedSource(owner))
    }
    for (const choice of chosenGrantChoices) {
      if (!isSameCharacterProvenanceIdentity(choice.source, owner.source)) continue
      if (choice.ownerFeatureId !== owner.ownerFeatureId) continue
      const picked = choice.options.filter(({ id }) => choice.selectedTargetIds.includes(id))
      for (const { id, label } of picked) {
        if (choice.grantKind === GRANT_KIND.SPELL_GRANT) addSpell(id, pickSource(owner, choice))
        if (choice.grantKind === GRANT_KIND.PROFICIENCY_GRANT)
          add('PROFICIENCIES', groupLabel(choice.displayCategory), label, pickSource(owner, choice))
      }
    }
    for (const { featId, choiceId } of listGrantedFeats(character, owner)) {
      const feat = registry.feats?.find(({ id }) => id === featId)
      if (!feat) continue
      const picked = chosenGrantChoices.find(({ id }) => id === choiceId)
      const source = picked ? pickSource(owner, picked) : fixedSource(owner)
      add('FEATURES', undefined, feat.label, source)
    }
  }

  for (const grant of [...grants.features, ...grants.resources, ...grants.spellcasting])
    add('FEATURES', undefined, grant.label, {
      id: featureIdOf(grant.source, grant.id),
      label: builderSourceName({ ...grant, level: grant.availableAtLevel ?? 1 }),
      sectionId: characterBuilderSectionOfSource(grant.source, featGivers)
    })

  return [...items.values()]
}

function ownerName(owner: CharacterChosenGrantOwner, level: number): string {
  const from = { source: owner.recordSource, sourceLabel: owner.sourceLabel, level }
  return owner.ownerFeatureId
    ? builderChoiceTitle({ ...from, what: owner.label })
    : builderSourceName(from)
}

const groupLabel = (category: string | undefined) =>
  PROFICIENCY_GROUPS.find((group) => group.category === category)?.label

const SECTION_ORDER = [
  ...PROFICIENCY_GROUPS.map(({ label }) => label as string),
  ...Array.from({ length: 10 }, (_, level) => spellSectionLabel(level))
]

/** The items as the Review step lists them: by section, then by name. */
export function toGrantedGroups(
  items: readonly CharacterGrantedItem[]
): CharacterBuilderGrantedGroupDto[] {
  return (
    [
      ['PROFICIENCIES', 'Proficiencies'],
      ['FEATURES', 'Features'],
      ['SPELLS', 'Spells']
    ] as const
  ).flatMap(([id, label]) => {
    const inGroup = items.filter((item) => item.groupId === id)
    const sections = [...new Set(inGroup.map((item) => item.sectionLabel))]
      .sort((left, right) => SECTION_ORDER.indexOf(left ?? '') - SECTION_ORDER.indexOf(right ?? ''))
      .map((sectionLabel) => ({
        label: sectionLabel,
        items: inGroup
          .filter((item) => item.sectionLabel === sectionLabel)
          .map((item) => ({ label: item.label, sources: item.sources }))
          .sort((left, right) => left.label.localeCompare(right.label, 'en'))
      }))
    return sections.length ? [{ id, label, sections }] : []
  })
}

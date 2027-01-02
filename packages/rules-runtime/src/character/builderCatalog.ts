import {
  CLASS_CATEGORY,
  EQUIPMENT_PROPERTY_REGISTRY,
  MEASUREMENT_UNIT_REGISTRY,
  PROFICIENCY_KIND,
  RACE_CATEGORY_CODE,
  type EquipmentCategoryCode,
  type EquipmentPropertyCode
} from '@artificer-toolkit/shared/core'
import type { ClassAuthored, SpellAuthored } from '@artificer-toolkit/shared/subjects/authored'
import type { FacetAuthored, ModifierGrantAuthored } from '@artificer-toolkit/shared/authored'
import type { CompiledProficiencyGrant } from '@artificer-toolkit/shared/compilers'
import type {
  CompiledEquipment,
  ResolvedEquipment,
  ResolvedRace
} from '@artificer-toolkit/shared/subjects/compilers'
import type {
  ContentSnapshotAbilityScoreIncreaseFact,
  ContentSnapshotIndexEntry
} from '@artificer-toolkit/schema/api/contentSnapshots'
import type { SystemAuthoredDto } from '@artificer-toolkit/schema/vocabulary/system'

import { equipmentLineage, isContainerEquipment } from '../containerCapacity.js'
import { systemCoreCodeRegistry } from '../platformSystemCoreCodes.js'
import {
  PROFICIENCY_GROUPS,
  getChosenProficiencyGroupCategory,
  getProficiencyGroupCategory,
  type ProficiencyGroupCategory
} from './proficiencyGroups.js'

type RaceIndexEntry = ContentSnapshotIndexEntry<'RACE'>
type BaseRaceIndexEntry = Extract<RaceIndexEntry, { category: 'BASE' }>

/**
 * A Race's picker facts after parent resolution: a subrace carries its base Race's size and speeds,
 * and the base Race's Ability Score Increase facts before its own, as `resolveRaceAuthored` merges
 * features parent first.
 */
export type CharacterBuilderRaceCatalogSource =
  | BaseRaceIndexEntry
  | (Extract<RaceIndexEntry, { category: 'SUBRACE' }> & Pick<BaseRaceIndexEntry, 'size' | 'speeds'>)
/** Class and Background picker facts are exactly their snapshot index entries. */
export type CharacterBuilderClassCatalogSource = ContentSnapshotIndexEntry<'CLASS'>
export type CharacterBuilderBackgroundCatalogSource = ContentSnapshotIndexEntry<'BACKGROUND'>

/**
 * A Race's picker facts from index entries: a subrace joins its readable base Race's size, speeds
 * and Ability Score Increase facts, as `toCharacterBuilderRaceCatalogSource` resolves them.
 */
export function joinRaceCatalogSource(
  race: RaceIndexEntry,
  parent: RaceIndexEntry | undefined
): CharacterBuilderRaceCatalogSource {
  if (race.category === 'BASE') return race
  if (parent?.category !== 'BASE' || parent.id !== race.parentRaceId || parent.id === race.id)
    throw new Error('A readable base Race in the same System is required.')
  return {
    ...race,
    size: parent.size,
    speeds: parent.speeds,
    abilityScoreIncreaseFacts: [
      ...parent.abilityScoreIncreaseFacts,
      ...race.abilityScoreIncreaseFacts
    ]
  }
}

export function toCharacterBuilderRaceCatalogSource(
  race: ResolvedRace
): CharacterBuilderRaceCatalogSource {
  const abilityScoreIncreaseFacts = getRaceAbilityScoreIncreaseFacts(race)
  const { id, label, description, size, speeds } = race
  return race.category === RACE_CATEGORY_CODE.BASE
    ? {
        id,
        label,
        category: race.category,
        description,
        selectionMode: race.selectionMode,
        size,
        speeds,
        abilityScoreIncreaseFacts
      }
    : {
        id,
        label,
        category: race.category,
        parentRaceId: race.parentRaceId,
        description,
        size,
        speeds,
        abilityScoreIncreaseFacts
      }
}

export type CharacterBuilderRaceCatalogRecord = {
  id: string
  label: string
  category: ResolvedRace['category']
  parentRaceId?: string
  description?: string
  selectionMode?: 'DIRECT' | 'REQUIRES_SUBRACE'
  sizeLabel?: string
  speedLabels?: string[]
  abilityScoreIncreaseFacts?: Array<{ label: string; value: string }>
}

export type CharacterBuilderClassCatalogRecord = {
  id: string
  label: string
  category: ClassAuthored['category']
  parentClassId?: string
  subclassSelectionLevel?: number
  description?: string
  hitpoint?: Extract<ClassAuthored, { category: typeof CLASS_CATEGORY.BASE }>['hitpoint']
  requirementGroups?: Extract<
    ClassAuthored,
    { category: typeof CLASS_CATEGORY.BASE }
  >['multiclass']['requirementGroups']
  savingThrowLabels?: string[]
  proficiencyGroups?: CharacterBuilderProficiencyGroup[]
}

/** A Class's or Background's proficiencies in one display group; chosen grants are "Choose N" entries. */
export type CharacterBuilderProficiencyGroup = {
  category: ProficiencyGroupCategory
  label: string
  entries: string[]
}

export type CharacterBuilderBackgroundCatalogRecord = {
  id: string
  label: string
  description?: string
  summary: string
  grantFacts: Array<{ label: string; value: string }>
  featureLabels: string[]
  hiddenGrantFactCount: number
  hiddenFeatureCount: number
}

export type CharacterBuilderEquipmentCatalogRecord = {
  id: string
  label: string
  category?: EquipmentCategoryCode
  isContainer: boolean
  maxStack?: number
  /** Variant ancestry, nearest parent first; empty for base equipment. */
  parentEquipmentIds: string[]
  properties: EquipmentPropertyCode[]
  requiresAttunement: boolean
}

export function toCharacterBuilderEquipmentCatalogRecord(
  equipment: ResolvedEquipment | CompiledEquipment | CharacterBuilderEquipmentCatalogRecord
): CharacterBuilderEquipmentCatalogRecord {
  if ('isContainer' in equipment)
    return {
      ...equipment,
      parentEquipmentIds: [...equipment.parentEquipmentIds],
      properties: [...equipment.properties]
    }
  const maxStack =
    equipment.maxStack != null && equipment.maxStack > 0 ? equipment.maxStack : undefined
  return {
    id: equipment.id,
    label: equipment.label,
    category: equipment.category,
    isContainer: isContainerEquipment(equipment),
    parentEquipmentIds: equipmentLineage(equipment).slice(1),
    maxStack: equipment.charges ? 1 : maxStack,
    properties: [...equipment.properties],
    requiresAttunement: equipment.requiresAttunement ?? false
  }
}
export type CharacterBuilderFeatCatalogRecord = Pick<
  ContentSnapshotIndexEntry<'FEAT'>,
  'id' | 'label'
> & { prerequisites?: FacetAuthored<'CHARACTER'> | undefined }

export type CharacterBuilderSpellCatalogRecord = Pick<
  SpellAuthored,
  | 'attributes'
  | 'castingTime'
  | 'classIds'
  | 'components'
  | 'description'
  | 'id'
  | 'label'
  | 'level'
  | 'magicSchoolId'
  | 'materialDescription'
>

export function toCharacterBuilderSpellCatalogRecord(
  spell: CharacterBuilderSpellCatalogRecord | ContentSnapshotIndexEntry<'SPELL'>
): CharacterBuilderSpellCatalogRecord {
  return {
    id: spell.id,
    label: spell.label,
    attributes: spell.attributes,
    castingTime: spell.castingTime,
    classIds: spell.classIds,
    components: spell.components,
    description: spell.description,
    level: spell.level,
    magicSchoolId: spell.magicSchoolId,
    materialDescription: spell.materialDescription
  }
}

export interface CharacterBuilderCatalog {
  races: CharacterBuilderRaceCatalogRecord[]
  classes: CharacterBuilderClassCatalogRecord[]
  backgrounds: CharacterBuilderBackgroundCatalogRecord[]
  equipment: CharacterBuilderEquipmentCatalogRecord[]
  feats: CharacterBuilderFeatCatalogRecord[]
  spells: CharacterBuilderSpellCatalogRecord[]
}

export function createCharacterBuilderCatalog({
  system,
  races,
  classes,
  backgrounds,
  equipment,
  feats,
  spells
}: {
  system: SystemAuthoredDto | null
  races: readonly CharacterBuilderRaceCatalogSource[]
  classes: readonly CharacterBuilderClassCatalogSource[]
  backgrounds: readonly CharacterBuilderBackgroundCatalogSource[]
  equipment: readonly (ResolvedEquipment | CharacterBuilderEquipmentCatalogRecord)[]
  feats: readonly CharacterBuilderFeatCatalogRecord[]
  spells: CharacterBuilderSpellCatalogRecord[]
}): CharacterBuilderCatalog {
  const vocabulary = createProficiencyVocabulary(system, equipment)
  const sizes = system ? systemCoreCodeRegistry.entries(system.id, 'size') : []
  return {
    races: races.flatMap((race) => {
      return [
        {
          id: race.id,
          label: race.label,
          category: race.category,
          parentRaceId:
            race.category === RACE_CATEGORY_CODE.SUBRACE ? race.parentRaceId : undefined,
          description: race.description,
          selectionMode: race.category === RACE_CATEGORY_CODE.BASE ? race.selectionMode : undefined,
          sizeLabel: sizes.find(({ code }) => code === race.size)?.label,
          speedLabels: (race.speeds ?? []).map((speed) => {
            const speedLabel = system?.speeds.find(
              (candidate) => candidate.id === speed.speedId
            )?.label
            return `${speedLabel ?? 'Speed'} ${speed.amount} ${MEASUREMENT_UNIT_REGISTRY[speed.unit].short}`
          }),
          abilityScoreIncreaseFacts: race.abilityScoreIncreaseFacts.map((fact) =>
            'ability' in fact
              ? {
                  label:
                    system?.abilities.find(({ code }) => code === fact.ability)?.label ??
                    fact.ability,
                  value: fact.value
                }
              : fact
          )
        }
      ]
    }),
    classes: classes.flatMap((classRecord) => {
      const proficiencies = classRecord.proficiencies ?? []
      return [
        {
          id: classRecord.id,
          label: classRecord.label,
          category: classRecord.category,
          parentClassId:
            classRecord.category === CLASS_CATEGORY.SUBCLASS
              ? classRecord.parentClassId
              : undefined,
          subclassSelectionLevel:
            classRecord.category === CLASS_CATEGORY.BASE
              ? classRecord.subclassSelectionLevel
              : undefined,
          description: classRecord.description,
          hitpoint: classRecord.category === CLASS_CATEGORY.BASE ? classRecord.hitpoint : undefined,
          requirementGroups:
            classRecord.category === CLASS_CATEGORY.BASE
              ? classRecord.requirementGroups
              : undefined,
          savingThrowLabels: proficiencies
            .filter(({ proficiencyKind }) => proficiencyKind === PROFICIENCY_KIND.SAVE_ABILITY)
            .flatMap((proficiency) => getProficiencyTargets(proficiency, vocabulary).targets)
            .map(({ label }) => label),
          proficiencyGroups: getProficiencyGroups(proficiencies, vocabulary)
        }
      ]
    }),
    backgrounds: backgrounds.flatMap((background) => {
      const grantFacts = getProficiencyGroups(background.proficiencies ?? [], vocabulary).map(
        (group) => ({ label: group.label, value: group.entries.join(', ') })
      )
      const { featureLabels } = background
      return [
        {
          id: background.id,
          label: background.label,
          description: background.description,
          summary: toPlainText(background.description ?? ''),
          grantFacts: grantFacts.slice(0, 4),
          featureLabels: featureLabels.slice(0, 2),
          hiddenGrantFactCount: Math.max(0, grantFacts.length - 4),
          hiddenFeatureCount: Math.max(0, featureLabels.length - 2)
        }
      ]
    }),
    equipment: equipment.map(toCharacterBuilderEquipmentCatalogRecord),
    feats: feats.map(({ id, label, prerequisites }) => ({ id, label, prerequisites })),
    spells
  }
}

type GrantedProficiency =
  | NonNullable<CharacterBuilderClassCatalogSource['proficiencies']>[number]
  | NonNullable<CharacterBuilderBackgroundCatalogSource['proficiencies']>[number]
  | CompiledProficiencyGrant

/** The names of everything a proficiency grant can point at. */
export type ProficiencyVocabulary = {
  skills: readonly { id: string; label: string }[]
  languages: readonly { id: string; label: string }[]
  abilities: readonly { id: string; label: string }[]
  equipmentById: ReadonlyMap<string, { category?: string | null; label: string }>
}

export const createProficiencyVocabulary = (
  system: SystemAuthoredDto | null,
  equipment: readonly { id: string; label: string; category?: string | null }[]
): ProficiencyVocabulary => ({
  skills: system?.skills ?? [],
  languages: system?.languages ?? [],
  abilities: (system?.abilities ?? []).map(({ code, label }) => ({ id: code, label })),
  equipmentById: new Map(equipment.map((item) => [item.id, item]))
})

// Snapshot facts are built without the System record, so they label the ability code (RULES-2.T9f3).
export function getRaceAbilityScoreIncreaseFacts(
  race: Pick<ResolvedRace, 'features' | 'systemId'> | undefined
): ContentSnapshotAbilityScoreIncreaseFact[] {
  const facts: ContentSnapshotAbilityScoreIncreaseFact[] = []

  for (const feature of race?.features ?? []) {
    if (feature.label !== 'Ability Score Increase') continue

    const fixedFacts = (feature.grants?.modifiers ?? []).flatMap((modifier) => {
      const fact = getFixedAbilityScoreIncreaseFact(modifier)
      return fact ? [fact] : []
    })
    const uniformValue = fixedFacts[0]?.value
    const fixedAbilities = new Set(fixedFacts.map((fact) => fact.ability))
    if (
      race &&
      uniformValue &&
      fixedFacts.every((fact) => fact.value === uniformValue) &&
      systemCoreCodeRegistry
        .abilityCodes(race.systemId)
        .every((ability) => fixedAbilities.has(ability))
    ) {
      facts.push({ label: 'All abilities', value: uniformValue })
    } else {
      facts.push(...fixedFacts)
    }

    const optionAmounts = [
      ...new Set(
        (feature.options ?? [])
          .flatMap((option) => option.grants?.modifiers ?? [])
          .flatMap((modifier) => {
            const fact = getFixedAbilityScoreIncreaseFact(modifier)
            return fact ? [fact.value] : []
          })
      )
    ]

    for (const choice of feature.optionChoices ?? []) {
      if (choice.count < 1) continue
      facts.push({
        label: `Choose ${choice.count} ${choice.count === 1 ? 'ability' : 'abilities'}`,
        value: optionAmounts.length === 1 ? `${optionAmounts[0]} each` : 'See options'
      })
    }
  }

  return facts
}

function getFixedAbilityScoreIncreaseFact(
  modifier: ModifierGrantAuthored
): { ability: string; value: string } | null {
  if (modifier.valueDomainCode !== 'ABILITY_SCORE' || modifier.modifierKind !== 'BONUS') {
    return null
  }
  if (
    typeof modifier.payload !== 'object' ||
    modifier.payload === null ||
    !('valueKind' in modifier.payload) ||
    modifier.payload.valueKind !== 'FIXED' ||
    !('amount' in modifier.payload) ||
    typeof modifier.payload.amount !== 'number'
  ) {
    return null
  }

  return {
    ability: modifier.domain.ability,
    value: `+${modifier.payload.amount}`
  }
}

function getProficiencyGroups(
  proficiencies: readonly GrantedProficiency[],
  vocabulary: ProficiencyVocabulary
): CharacterBuilderProficiencyGroup[] {
  const groups = PROFICIENCY_GROUPS.map(({ category, label }) => ({
    category,
    label,
    entries: [] as string[]
  }))

  for (const proficiency of proficiencies) {
    if (proficiency.proficiencyKind === PROFICIENCY_KIND.SAVE_ABILITY) continue
    const entries =
      proficiency.selectionKind === 'CHOSEN'
        ? [describeProficiencyChoice(proficiency, vocabulary)]
        : getProficiencyTargets(proficiency, vocabulary).targets
    for (const { category, label } of entries)
      groups.find((group) => group.category === category)?.entries.push(label)
  }

  return groups.filter((group) => group.entries.length > 0)
}

/** What a chosen proficiency grant asks for, in the group its control is shown in. */
export function describeProficiencyChoice(
  proficiency: GrantedProficiency,
  vocabulary: ProficiencyVocabulary
): { category: ProficiencyGroupCategory; label: string } {
  const { targets, coversVocabulary } = getProficiencyTargets(proficiency, vocabulary)
  const count = 'count' in proficiency ? proficiency.count : 0
  const labels = targets
    .map((target) => target.label)
    .sort((left, right) => left.localeCompare(right, 'en'))
  return {
    category: getChosenProficiencyGroupCategory(
      proficiency,
      (equipmentId) => vocabulary.equipmentById.get(equipmentId)?.category
    ),
    label: coversVocabulary ? `Choose any ${count}` : `Choose ${count} from ${labels.join(', ')}`
  }
}

/** What a proficiency grant names, each in its display group, and whether it names a whole vocabulary. */
export function getProficiencyTargets(
  proficiency: GrantedProficiency,
  { skills, languages, abilities, equipmentById }: ProficiencyVocabulary
): {
  targets: Array<{ category: ProficiencyGroupCategory; label: string }>
  coversVocabulary: boolean
} {
  const { proficiencyKind } = proficiency
  const fromVocabulary = (
    ids: readonly string[],
    vocabulary: readonly { id: string; label: string }[]
  ) => ({
    targets: ids
      .map((id) => vocabulary.find((entry) => entry.id === id)?.label ?? id)
      .sort((left, right) => left.localeCompare(right, 'en'))
      .map((label) => ({ category: getProficiencyGroupCategory(proficiencyKind), label })),
    coversVocabulary: vocabulary.length > 0 && vocabulary.every((entry) => ids.includes(entry.id))
  })

  if (proficiency.proficiencyKind === PROFICIENCY_KIND.SKILL)
    return fromVocabulary(
      'skillIds' in proficiency ? (proficiency.skillIds ?? []) : skills.map((skill) => skill.id),
      skills
    )
  if (proficiency.proficiencyKind === PROFICIENCY_KIND.LANGUAGE)
    return fromVocabulary(
      'languageIds' in proficiency
        ? (proficiency.languageIds ?? [])
        : languages.map((language) => language.id),
      languages
    )
  if (proficiency.proficiencyKind === PROFICIENCY_KIND.SAVE_ABILITY) {
    // Abilities keep the System's order, which players know, and not the alphabet's.
    const listed = 'abilities' in proficiency ? proficiency.abilities : undefined
    return {
      targets: abilities
        .filter(({ id }) => !listed || listed.includes(id))
        .map(({ label }) => ({ category: getProficiencyGroupCategory(proficiencyKind), label })),
      coversVocabulary: !listed
    }
  }
  if (
    proficiency.proficiencyKind === PROFICIENCY_KIND.EQUIPMENT_PROPERTY &&
    'properties' in proficiency
  ) {
    const category = getProficiencyGroupCategory(proficiencyKind, proficiency.category)
    const suffix =
      category === 'ARMOR'
        ? ' armor'
        : category === 'WEAPONS'
          ? ' weapons'
          : category === 'TOOLS'
            ? ' tools'
            : ''
    return {
      targets: proficiency.properties.map((property) => {
        const propertyLabel =
          property in EQUIPMENT_PROPERTY_REGISTRY
            ? EQUIPMENT_PROPERTY_REGISTRY[property as EquipmentPropertyCode].label
            : formatCatalogLabel(property)
        return { category, label: `${propertyLabel}${suffix}` }
      }),
      coversVocabulary: false
    }
  }
  if (proficiency.proficiencyKind === PROFICIENCY_KIND.EQUIPMENT) {
    const equipmentIds = 'equipmentIds' in proficiency ? (proficiency.equipmentIds ?? []) : []
    if (!equipmentIds.length) {
      const label =
        proficiency.category === 'SHIELD'
          ? 'Shields'
          : proficiency.category === 'ARMOR'
            ? 'Armor'
            : proficiency.category === 'WEAPON'
              ? 'Weapons'
              : proficiency.category === 'TOOL'
                ? 'Tools'
                : 'Equipment'
      return {
        targets: [
          { category: getProficiencyGroupCategory(proficiencyKind, proficiency.category), label }
        ],
        coversVocabulary: true
      }
    }
    return {
      targets: equipmentIds.map((equipmentId) => {
        const equipment = equipmentById.get(equipmentId)
        return {
          category: getProficiencyGroupCategory(proficiencyKind, equipment?.category),
          label: equipment?.label ?? equipmentId
        }
      }),
      coversVocabulary: false
    }
  }
  return {
    targets: [{ category: 'OTHER', label: formatCatalogLabel(proficiencyKind) }],
    coversVocabulary: false
  }
}

function toPlainText(value: string): string {
  return value
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function formatCatalogLabel(value: string): string {
  return value
    .toLowerCase()
    .replaceAll('_', ' ')
    .replace(/\b\w/g, (letter) => letter.toUpperCase())
}

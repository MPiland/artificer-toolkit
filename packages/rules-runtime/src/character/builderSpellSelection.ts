import { GRANT_KIND } from '@artificer-toolkit/shared/core'
import {
  isSameCharacterProvenanceIdentity,
  type CharacterAuthored,
  type CharacterProvenance,
  type CharacterSpellSelectionRecord
} from '@artificer-toolkit/shared/subjects/authored'
import type { CompiledSpellcasting } from '@artificer-toolkit/shared/subjects/compilers'
import type { CharacterBuilderChosenGrantChoice } from './chosenGrantChoiceResolver.js'
import type { CharacterBuilderCatalog } from './builderCatalog.js'
import { answerSource, type ResolvedClassSelection } from './characterBuilderSelections.js'
import { builderChoiceTitle } from './builderChoiceTitles.js'
import type {
  CharacterBuilderChoiceRef,
  CharacterBuilderSectionId,
  CharacterBuilderValidation
} from './builderTypes.js'

export interface CharacterSpellChoiceRequirement {
  choice: CharacterBuilderChoiceRef
  sourceLabel: string
  source: CharacterSpellSelectionRecord['source']
  /** The level the list's Class has now. */
  level: number
  cantripLimit: number
  learnedSpellLimit: number
  maxSpellLevel: number
  allowedClassIds: string[]
  allowedSpellIds?: string[]
}

function getActiveSpellLimit(
  spellcasting: CompiledSpellcasting | undefined,
  classLevel: number
): CompiledSpellcasting['spellLimits'][number] | undefined {
  return spellcasting?.spellLimits
    .filter((limit) => limit.classLevel <= classLevel)
    .sort((left, right) => right.classLevel - left.classLevel)[0]
}

export function getSpellSelectionCounts(
  selection: CharacterSpellSelectionRecord | undefined,
  catalog: CharacterBuilderCatalog
): { cantrips: number; spells: number } {
  const spellIds = selection?.spells ?? []

  return {
    cantrips: spellIds.filter(
      (spellId) => catalog.spells.find((spell) => spell.id === spellId)?.level === 0
    ).length,
    spells: spellIds.filter((spellId) => {
      const spell = catalog.spells.find((record) => record.id === spellId)
      return spell && spell.level > 0
    }).length
  }
}

function isSpellAllowedForClassRequirement(
  spell: CharacterBuilderCatalog['spells'][number],
  requirement: CharacterSpellChoiceRequirement
): boolean {
  const matchesClass =
    spell.classIds.some((classId) => requirement.allowedClassIds.includes(classId)) ||
    requirement.allowedSpellIds?.includes(spell.id)
  if (!matchesClass) return false
  if (spell.level === 0) return true

  return spell.level <= requirement.maxSpellLevel
}

export function getInvalidSpellSelectionIds(
  selection: CharacterSpellSelectionRecord | undefined,
  requirement: CharacterSpellChoiceRequirement,
  catalog: CharacterBuilderCatalog
): string[] {
  if (!selection) return []

  return selection.spells.filter((spellId) => {
    const spell = catalog.spells.find((record) => record.id === spellId)

    return !spell || !isSpellAllowedForClassRequirement(spell, requirement)
  })
}

export const spellListChoiceId = (classId: string) => `${classId}:spellcasting`

/** Spells learned from a list belong to the level that gives the list. */
export const spellListSource = <T extends CharacterProvenance>(
  source: T,
  spellcasting: CompiledSpellcasting
): T => answerSource(source, spellcasting.availableAtLevel ?? 1)

/** A class's own Spell list grows with the class, so its current level names it. */
function spellListChoice(
  record: { id: string; label: string; spellcasting?: CompiledSpellcasting },
  source: CharacterProvenance,
  level: number
): CharacterBuilderChoiceRef {
  return {
    id: spellListChoiceId(record.id),
    title: builderChoiceTitle({
      what: record.spellcasting?.magicName ?? 'Spellcasting',
      source,
      sourceLabel: record.label,
      level
    })
  }
}

export function getClassSpellChoiceRequirements(
  classSelections: ResolvedClassSelection[]
): CharacterSpellChoiceRequirement[] {
  return classSelections.flatMap((selection) => {
    const requirements: CharacterSpellChoiceRequirement[] = []

    if (selection.baseClass?.spellcasting) {
      const activeLimit = getActiveSpellLimit(
        selection.baseClass.spellcasting,
        selection.row.classLevel
      )
      if (
        activeLimit &&
        ((activeLimit.cantripsLimit ?? 0) > 0 || (activeLimit.learnedSpellsLimit ?? 0) > 0)
      ) {
        const spellSlotLevels = activeLimit.slots.map((slot) => slot.spellLevel)

        const source = spellListSource(
          { kind: 'CLASS', classId: selection.baseClass.id } as const,
          selection.baseClass.spellcasting
        )

        requirements.push({
          choice: spellListChoice(selection.baseClass, source, selection.row.classLevel),
          sourceLabel: selection.baseClass.label,
          source,
          level: selection.row.classLevel,
          cantripLimit: activeLimit.cantripsLimit ?? 0,
          learnedSpellLimit: activeLimit.learnedSpellsLimit ?? 0,
          maxSpellLevel:
            Math.max(...spellSlotLevels, 0) || selection.baseClass.spellcasting.maxSpellLevel,
          allowedClassIds: [selection.baseClass.id],
          allowedSpellIds: selection.baseClass.spellcasting.availableSpellIds
        })
      }
    }

    if (selection.subclass?.spellcasting) {
      const activeLimit = getActiveSpellLimit(
        selection.subclass.spellcasting,
        selection.row.classLevel
      )
      if (
        activeLimit &&
        ((activeLimit.cantripsLimit ?? 0) > 0 || (activeLimit.learnedSpellsLimit ?? 0) > 0)
      ) {
        const spellSlotLevels = activeLimit.slots.map((slot) => slot.spellLevel)

        const source = spellListSource(
          { kind: 'SUBCLASS', subclassId: selection.subclass.id } as const,
          selection.subclass.spellcasting
        )

        requirements.push({
          choice: spellListChoice(selection.subclass, source, selection.row.classLevel),
          sourceLabel: selection.subclass.label,
          source,
          level: selection.row.classLevel,
          cantripLimit: activeLimit.cantripsLimit ?? 0,
          learnedSpellLimit: activeLimit.learnedSpellsLimit ?? 0,
          maxSpellLevel:
            Math.max(...spellSlotLevels, 0) || selection.subclass.spellcasting.maxSpellLevel,
          allowedClassIds: [...new Set([selection.row.classId, selection.subclass.id])],
          allowedSpellIds: selection.subclass.spellcasting.availableSpellIds
        })
      }
    }

    return requirements
  })
}

export function appendDuplicateSpellSelectionIssues(
  character: CharacterAuthored,
  choices: CharacterBuilderChosenGrantChoice[],
  spellRequirements: readonly CharacterSpellChoiceRequirement[],
  catalog: CharacterBuilderCatalog,
  sectionOf: (source: CharacterProvenance) => CharacterBuilderSectionId,
  validations: CharacterBuilderValidation[]
): void {
  type Selected = {
    source: CharacterProvenance
    sectionId: CharacterBuilderSectionId
    choice?: CharacterBuilderChoiceRef
  }
  const selectedBySpellId = new Map<string, Selected[]>()
  const addSelections = (spellIds: readonly string[], selected: Selected): void => {
    for (const spellId of spellIds)
      selectedBySpellId.set(spellId, [...(selectedBySpellId.get(spellId) ?? []), selected])
  }

  for (const choice of choices) {
    if (choice.grantKind === GRANT_KIND.SPELL_GRANT) {
      addSelections(choice.selectedTargetIds, {
        source: choice.source,
        sectionId: sectionOf(choice.recordSource),
        choice: { id: choice.id, title: choice.title }
      })
    }
  }
  for (const selection of character.intent.spellSelections ?? []) {
    addSelections(selection.spells, {
      source: selection.source,
      sectionId: sectionOf(selection.source),
      choice: spellRequirements.find((requirement) =>
        isSameCharacterProvenanceIdentity(requirement.source, selection.source)
      )?.choice
    })
  }

  for (const [spellId, selected] of selectedBySpellId) {
    const first = selected[0]!
    const repeat = selected.find(
      ({ source }) => !isSameCharacterProvenanceIdentity(first.source, source)
    )
    if (!repeat) continue

    const spellLabel = catalog.spells.find((spell) => spell.id === spellId)?.label ?? spellId
    validations.push({
      code: 'DUPLICATE_SPELL_SELECTION',
      severity: 'blocking',
      sectionId: repeat.sectionId,
      choice: repeat.choice,
      message: `${spellLabel} is already chosen from another source. Choose a different spell.`
    })
  }
}

import type { ProficiencyGrantDto } from '@artificer-toolkit/schema/grants/proficiency'
import type { StartingEquipmentDto } from '@artificer-toolkit/schema/shared/startingEquipment'
import { EQUIPMENT_CATEGORY_CODE } from '@artificer-toolkit/shared/core'
import type { GuidedProficiencyContent } from '#forms/guided/guidedProficiencies'
import {
  isGuidedStartingEquipmentItem,
  type GuidedStartingEquipmentItem
} from '#forms/guided/guidedStartingEquipment'
import {
  getStartingEquipmentItems,
  replaceStartingEquipmentItem
} from '#forms/rendering/startingEquipmentDefaults'

export type GuidedProficiencyKind = 'SKILL' | 'EQUIPMENT' | 'LANGUAGE'

type StartingEquipmentGroup = StartingEquipmentDto['sets'][number]['groups'][number]

/**
 * Guided edits, per kind, one full proficiency every character gets and one "player chooses any N".
 * Anything else (restricted, half or expertise, narrowed choices, extra grants) is Advanced's.
 */
export function findGuidedGrant(
  proficiencies: ProficiencyGrantDto[],
  kind: GuidedProficiencyKind,
  selectionKind: 'GRANTED' | 'CHOSEN',
  toolIds: ReadonlySet<string>
) {
  return proficiencies.find(
    (grant) =>
      grant.proficiencyKind === kind &&
      grant.selectionKind === selectionKind &&
      grant.level === 'FULL' &&
      !grant.restrictions &&
      (selectionKind === 'GRANTED'
        ? grant.authoringModeKind === 'SELECTED'
        : grant.authoringModeKind === 'ALL' && grant.selectionDuplicatePolicy === 'UNIQUE') &&
      (grant.proficiencyKind !== 'EQUIPMENT' || isToolGrant(grant, toolIds))
  )
}

function isToolGrant(
  grant: Extract<ProficiencyGrantDto, { proficiencyKind: 'EQUIPMENT' }>,
  toolIds: ReadonlySet<string>
) {
  if (grant.properties?.length) return false
  if (grant.category) return grant.category === EQUIPMENT_CATEGORY_CODE.TOOL
  // Advanced may name tools without stating the category.
  return grant.authoringModeKind === 'SELECTED' && grant.equipmentIds.every((id) => toolIds.has(id))
}

export function readGrantedIds(grant: ProficiencyGrantDto | undefined): string[] {
  if (grant?.authoringModeKind !== 'SELECTED') return []
  if (grant.proficiencyKind === 'SKILL') return grant.skillIds
  if (grant.proficiencyKind === 'LANGUAGE') return grant.languageIds
  return grant.proficiencyKind === 'EQUIPMENT' ? grant.equipmentIds : []
}

export function grantedContent(
  kind: GuidedProficiencyKind,
  ids: string[]
): GuidedProficiencyContent | undefined {
  if (!ids.length) return undefined
  const selected = { authoringModeKind: 'SELECTED' } as const
  if (kind === 'SKILL') return { ...selected, proficiencyKind: kind, skillIds: ids }
  if (kind === 'LANGUAGE') return { ...selected, proficiencyKind: kind, languageIds: ids }
  return {
    ...selected,
    proficiencyKind: kind,
    equipmentIds: ids,
    category: EQUIPMENT_CATEGORY_CODE.TOOL
  }
}

export function chosenContent(
  kind: GuidedProficiencyKind,
  count: number
): GuidedProficiencyContent | undefined {
  if (count < 1) return undefined
  return {
    authoringModeKind: 'ALL',
    proficiencyKind: kind,
    ...(kind === 'EQUIPMENT' ? { category: EQUIPMENT_CATEGORY_CODE.TOOL } : {}),
    selectionKind: 'CHOSEN',
    count,
    selectionDuplicatePolicy: 'UNIQUE'
  }
}

export function hasAdvancedProficiencies(
  proficiencies: ProficiencyGrantDto[],
  toolIds: ReadonlySet<string>
) {
  const guided = new Set(
    (['SKILL', 'EQUIPMENT', 'LANGUAGE'] as const).flatMap((kind) => [
      findGuidedGrant(proficiencies, kind, 'GRANTED', toolIds),
      findGuidedGrant(proficiencies, kind, 'CHOSEN', toolIds)
    ])
  )
  return proficiencies.some((grant) => !guided.has(grant))
}

/** A group with one unconditional option is given to everyone; any other group is a choice. */
function isFixedGroup(group: StartingEquipmentGroup) {
  return group.options.length === 1 && !group.options[0].eligibility
}

/** The items Guided edits: single items everyone gets from the first set. */
export function getGuidedGearItems(equipment: StartingEquipmentDto): GuidedStartingEquipmentItem[] {
  return (equipment.sets[0]?.groups ?? [])
    .filter(isFixedGroup)
    .flatMap((group) => group.options[0].items)
    .filter(isGuidedStartingEquipmentItem)
    .filter((item) => item.equipmentIds.length <= 1)
}

export function hasAdvancedGear(equipment: StartingEquipmentDto) {
  return (
    equipment.sets.length > 1 ||
    equipment.sets.some((set) => !set.groups.every(isFixedGroup)) ||
    getStartingEquipmentItems(equipment).length !== getGuidedGearItems(equipment).length
  )
}

export function setGuidedGearItem(
  equipment: StartingEquipmentDto,
  item: GuidedStartingEquipmentItem
): StartingEquipmentDto {
  const [set = { id: crypto.randomUUID(), order: 1, groups: [] }, ...sets] = equipment.sets
  if (getGuidedGearItems(equipment).some((current) => current.id === item.id)) {
    const first = replaceStartingEquipmentItem({ ...equipment, sets: [set] }, item.id, item)
    return { ...equipment, sets: [...first.sets, ...sets] }
  }

  const target = set.groups.find(isFixedGroup)
  const groups = target
    ? set.groups.map((group) =>
        group === target
          ? {
              ...group,
              options: [{ ...group.options[0], items: [...group.options[0].items, item] }]
            }
          : group
      )
    : [
        ...set.groups,
        {
          id: crypto.randomUUID(),
          order: set.groups.length + 1,
          options: [{ id: crypto.randomUUID(), order: 1, items: [item] }]
        }
      ]
  return { ...equipment, sets: [{ ...set, groups }, ...sets] }
}

/** Removes the item, along with the group and set it leaves empty. */
export function removeGuidedGearItem(
  equipment: StartingEquipmentDto,
  itemId: string
): StartingEquipmentDto {
  const [set, ...sets] = equipment.sets
  if (!set) return equipment
  const groups = set.groups.flatMap((group) => {
    if (!isFixedGroup(group) || !group.options[0].items.some((item) => item.id === itemId)) {
      return [group]
    }
    const items = group.options[0].items.filter((item) => item.id !== itemId)
    return items.length ? [{ ...group, options: [{ ...group.options[0], items }] }] : []
  })
  return { ...equipment, sets: groups.length ? [{ ...set, groups }, ...sets] : sets }
}

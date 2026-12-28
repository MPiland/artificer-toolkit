import type { FeatureGrantsDto } from '@artificer-toolkit/schema/features'
import { EQUIPMENT_CATEGORY_CODE } from '@artificer-toolkit/shared/core'
import { hasOnlyKeys } from './guidedSimpleEffect.rehydrate'

export type BenefitKind = 'PROFICIENCY' | 'SENSE' | 'SPELL' | 'BONUS'
export type ProficiencyType = 'SKILL' | 'TOOL' | 'LANGUAGE' | 'WEAPON' | 'ARMOR'

/** One row of the benefit editor. It is written as a grant only once every field is filled in. */
export type BenefitRow = {
  id: string
  kind?: BenefitKind
  proficiencyType?: ProficiencyType
  /** The skill, language, item, sense or spell id, or what a bonus applies to. */
  target?: string
  /** A sense's range in feet, or the size of a bonus. */
  amount?: number
}

export const SAVE_BONUS_PREFIX = 'SAVE:'

type Grants = NonNullable<FeatureGrantsDto>
type ProficiencyGrant = NonNullable<Grants['proficiencies']>[number]
type SenseGrant = NonNullable<Grants['senses']>[number]
type SpellGrant = NonNullable<Grants['spells']>[number]
type ModifierGrant = NonNullable<Grants['modifiers']>[number]

const BASE_KEYS = ['id', 'order', 'grantKind', 'selectionKind']
const STATIC_KEYS = [...BASE_KEYS, 'scalingKind', 'authoringModeKind']

/** The grants Guided can show as rows. Every other grant belongs to Advanced. */
export function readBenefitRows(
  grants: FeatureGrantsDto | undefined,
  kinds: readonly BenefitKind[]
): BenefitRow[] {
  return [
    ...(grants?.proficiencies ?? []).map(readProficiency),
    ...(grants?.senses ?? []).map(readSense),
    ...(grants?.spells ?? []).map(readSpell),
    ...(grants?.modifiers ?? []).map(readBonus)
  ].filter((row): row is BenefitRow => Boolean(row?.kind && kinds.includes(row.kind)))
}

/** True when some grant cannot be shown as a row for these kinds. */
export function hasAdvancedGrants(
  grants: FeatureGrantsDto | undefined,
  kinds: readonly BenefitKind[]
): boolean {
  const total = Object.values(grants ?? {}).reduce(
    (count, value) => count + (Array.isArray(value) ? value.length : value ? 1 : 0),
    0
  )
  return total > readBenefitRows(grants, kinds).length
}

/** Rewrites the grants the rows own and leaves every other grant as it was. */
export function writeBenefitRows(
  grants: FeatureGrantsDto | undefined,
  rows: readonly BenefitRow[],
  kinds: readonly BenefitKind[]
): FeatureGrantsDto | undefined {
  const owned = <TGrant>(read: (grant: TGrant) => BenefitRow | null) => {
    return (grant: TGrant) => {
      const kind = read(grant)?.kind
      return Boolean(kind && kinds.includes(kind))
    }
  }
  const next: Grants = {
    ...grants,
    proficiencies: replaceOwned(
      grants?.proficiencies,
      rows,
      owned(readProficiency),
      buildProficiency
    ),
    senses: replaceOwned(grants?.senses, rows, owned(readSense), buildSense),
    spells: replaceOwned(grants?.spells, rows, owned(readSpell), buildSpell),
    modifiers: replaceOwned(grants?.modifiers, rows, owned(readBonus), buildBonus)
  }
  // Spell slots are one table rather than a list.
  const entries = Object.entries(next).filter(([, value]) =>
    Array.isArray(value) ? value.length : value
  )
  return entries.length ? Object.fromEntries(entries) : undefined
}

function replaceOwned<TGrant extends { id: string; order: number }>(
  grants: readonly TGrant[] | undefined,
  rows: readonly BenefitRow[],
  isOwned: (grant: TGrant) => boolean,
  build: (row: BenefitRow, order: number) => TGrant | null
): TGrant[] {
  const existing = grants ?? []
  const kept = existing.flatMap((grant) => {
    if (!isOwned(grant)) return [grant]
    const row = rows.find((item) => item.id === grant.id)
    const next = row ? build(row, grant.order) : null
    return next ? [next] : []
  })
  let order = Math.max(0, ...existing.map((grant) => grant.order))
  const added = rows
    .filter((row) => !existing.some((grant) => grant.id === row.id))
    .flatMap((row) => {
      const next = build(row, order + 1)
      if (!next) return []
      order += 1
      return [next]
    })
  return [...kept, ...added]
}

function readProficiency(grant: ProficiencyGrant): BenefitRow | null {
  if (
    grant.selectionKind !== 'GRANTED' ||
    grant.level !== 'FULL' ||
    grant.authoringModeKind !== 'SELECTED'
  ) {
    return null
  }
  const row = { id: grant.id, kind: 'PROFICIENCY' } as const
  const keys = [...STATIC_KEYS, 'level', 'proficiencyKind']

  if (grant.proficiencyKind === 'SKILL') {
    return hasOnlyKeys(grant, [...keys, 'skillIds']) && grant.skillIds.length === 1
      ? { ...row, proficiencyType: 'SKILL', target: grant.skillIds[0] }
      : null
  }
  if (grant.proficiencyKind === 'LANGUAGE') {
    return hasOnlyKeys(grant, [...keys, 'languageIds']) && grant.languageIds.length === 1
      ? { ...row, proficiencyType: 'LANGUAGE', target: grant.languageIds[0] }
      : null
  }
  if (grant.proficiencyKind !== 'EQUIPMENT') return null

  const proficiencyType = (['TOOL', 'WEAPON', 'ARMOR'] as const).find(
    (type) => EQUIPMENT_CATEGORY_CODE[type] === grant.category
  )
  return proficiencyType &&
    hasOnlyKeys(grant, [...keys, 'equipmentIds', 'category']) &&
    grant.equipmentIds.length === 1
    ? { ...row, proficiencyType, target: grant.equipmentIds[0] }
    : null
}

function buildProficiency(row: BenefitRow, order: number): ProficiencyGrant | null {
  if (row.kind !== 'PROFICIENCY' || !row.proficiencyType || !row.target) return null
  const base = {
    id: row.id,
    order,
    grantKind: 'PROFICIENCY_GRANT',
    selectionKind: 'GRANTED',
    scalingKind: 'NONE',
    authoringModeKind: 'SELECTED',
    level: 'FULL'
  } as const

  if (row.proficiencyType === 'SKILL') {
    return { ...base, proficiencyKind: 'SKILL', skillIds: [row.target] }
  }
  if (row.proficiencyType === 'LANGUAGE') {
    return { ...base, proficiencyKind: 'LANGUAGE', languageIds: [row.target] }
  }
  return {
    ...base,
    proficiencyKind: 'EQUIPMENT',
    category: EQUIPMENT_CATEGORY_CODE[row.proficiencyType],
    equipmentIds: [row.target]
  }
}

function readSense(grant: SenseGrant): BenefitRow | null {
  if (
    grant.selectionKind !== 'GRANTED' ||
    grant.authoringModeKind !== 'SELECTED' ||
    !hasOnlyKeys(grant, [...STATIC_KEYS, 'range', 'senseIds']) ||
    grant.senseIds.length !== 1 ||
    grant.range.rangeKind !== 'DISTANCE' ||
    grant.range.unit !== 'FEET' ||
    typeof grant.range.amount !== 'number'
  ) {
    return null
  }
  return { id: grant.id, kind: 'SENSE', target: grant.senseIds[0], amount: grant.range.amount }
}

function buildSense(row: BenefitRow, order: number): SenseGrant | null {
  if (row.kind !== 'SENSE' || !row.target || !row.amount) return null
  return {
    id: row.id,
    order,
    grantKind: 'SENSE_GRANT',
    selectionKind: 'GRANTED',
    scalingKind: 'NONE',
    authoringModeKind: 'SELECTED',
    senseIds: [row.target],
    range: { id: `${row.id}-range`, rangeKind: 'DISTANCE', amount: row.amount, unit: 'FEET' }
  }
}

function readSpell(grant: SpellGrant): BenefitRow | null {
  if (
    grant.selectionKind !== 'GRANTED' ||
    grant.scalingKind !== 'NONE' ||
    grant.authoringModeKind !== 'SELECTED' ||
    !hasOnlyKeys(grant, [...STATIC_KEYS, 'spellIds']) ||
    grant.spellIds.length !== 1
  ) {
    return null
  }
  return { id: grant.id, kind: 'SPELL', target: grant.spellIds[0] }
}

function buildSpell(row: BenefitRow, order: number): SpellGrant | null {
  if (row.kind !== 'SPELL' || !row.target) return null
  return {
    id: row.id,
    order,
    grantKind: 'SPELL_GRANT',
    selectionKind: 'GRANTED',
    scalingKind: 'NONE',
    authoringModeKind: 'SELECTED',
    spellIds: [row.target]
  }
}

function readBonus(grant: ModifierGrant): BenefitRow | null {
  const { payload } = grant
  if (
    grant.selectionKind !== 'GRANTED' ||
    grant.scope !== 'GLOBAL' ||
    grant.modifierKind !== 'BONUS' ||
    !hasOnlyKeys(grant, [
      ...BASE_KEYS,
      'scope',
      'valueDomainCode',
      'modifierKind',
      'domain',
      'payload'
    ]) ||
    !payload ||
    !('valueKind' in payload) ||
    payload.valueKind !== 'FIXED' ||
    !hasOnlyKeys(payload, ['valueKind', 'amount'])
  ) {
    return null
  }
  const row = { id: grant.id, kind: 'BONUS', amount: payload.amount } as const

  if (grant.valueDomainCode === 'ARMOR_CLASS' || grant.valueDomainCode === 'HIT_POINTS_MAX') {
    return hasOnlyKeys(grant.domain, []) ? { ...row, target: grant.valueDomainCode } : null
  }
  return grant.valueDomainCode === 'SAVING_THROW_MODIFIER' &&
    hasOnlyKeys(grant.domain, ['ability']) &&
    grant.domain.ability
    ? { ...row, target: `${SAVE_BONUS_PREFIX}${grant.domain.ability}` }
    : null
}

function buildBonus(row: BenefitRow, order: number): ModifierGrant | null {
  if (row.kind !== 'BONUS' || !row.target || !row.amount) return null
  const base = {
    id: row.id,
    order,
    grantKind: 'MODIFIER_GRANT',
    selectionKind: 'GRANTED',
    scope: 'GLOBAL',
    modifierKind: 'BONUS',
    payload: { valueKind: 'FIXED', amount: row.amount }
  } as const

  if (row.target === 'ARMOR_CLASS' || row.target === 'HIT_POINTS_MAX') {
    return { ...base, valueDomainCode: row.target, domain: {} }
  }
  return {
    ...base,
    valueDomainCode: 'SAVING_THROW_MODIFIER',
    domain: { ability: row.target.slice(SAVE_BONUS_PREFIX.length) }
  }
}

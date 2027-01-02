import {
  AUTHORED_SOURCE_FACTS_VERSION,
  authoredNodeRuntimeSourceFactsSchema,
  type AuthoredNodeRuntimeSourceFacts,
  type AuthoredSourceRoots,
  type NodeRuntimeSourceTable
} from '@artificer-toolkit/schema/api/nodeRuntimeSources'
import type { AuthoredDocumentVersion } from '@artificer-toolkit/schema/projections/authoredContent'
import { collectDocumentObjects, unambiguousDocumentObjects } from '@artificer-toolkit/shared/utils'
import type { EffectPathAuthored, ResultBlockAuthored } from '@artificer-toolkit/shared/authored'
import type { NodeRuntimeQueryWhere } from './nodeRuntimeSourceContract.js'

type Scalar = string | number | boolean | null
type Row = Record<string, Scalar>
type Subject = {
  [K in AuthoredDocumentVersion['subjectKind']]: Pick<
    Extract<AuthoredDocumentVersion, { subjectKind: K }>,
    'subjectKind' | 'document' | 'checksum'
  >
}[AuthoredDocumentVersion['subjectKind']]
type EffectFacts = {
  id: string
  paths: readonly EffectPathAuthored[]
}
type FeatureFacts = {
  id: string
  label: string
  options?: readonly { id: string; label: string }[]
}

const featureSubjectKinds = [
  'BACKGROUND',
  'CLASS',
  'CREATURE',
  'EQUIPMENT',
  'FEAT',
  'RACE',
  'VEHICLE'
] as const

const effectSubjectKinds = [...featureSubjectKinds, 'SPELL'] as const

/** Authored roots whose facts can populate each closed resolver source table. */
export const authoredSourceKindsByTable: Readonly<
  Partial<Record<NodeRuntimeSourceTable, readonly Subject['subjectKind'][]>>
> = {
  backgrounds: ['BACKGROUND'],
  charges: effectSubjectKinds.filter((kind) => kind !== 'VEHICLE'),
  class_resources: ['CLASS'],
  class_specializations: ['CLASS'],
  classes: ['CLASS'],
  creatures: ['CREATURE'],
  damages: ['EQUIPMENT', 'SPELL'],
  effect_path_result_blocks: ['EQUIPMENT', 'SPELL'],
  effect_paths: ['EQUIPMENT', 'SPELL'],
  effect_result_block_outcomes: ['EQUIPMENT', 'SPELL'],
  effects: effectSubjectKinds.filter((kind) => kind !== 'VEHICLE'),
  equipment: ['EQUIPMENT'],
  equipment_effects: ['EQUIPMENT'],
  equipment_properties: ['EQUIPMENT'],
  feats: ['FEAT'],
  feature_options: featureSubjectKinds,
  features: featureSubjectKinds,
  options: featureSubjectKinds,
  races: ['RACE'],
  spell_effects: ['SPELL'],
  spells: ['SPELL']
}

/**
 * For each table whose rows belong to one root: the column naming that root's public id and, on a
 * root's own row, the column holding its catalogue category. A read that pins one of them needs
 * only the roots it names. `rootRow` marks a table holding one row per root, keyed and labelled as
 * its catalogue entry is.
 */
export const authoredRootKeyColumns: Readonly<
  Partial<Record<NodeRuntimeSourceTable, { id: string; category?: string; rootRow?: true }>>
> = {
  backgrounds: { id: 'id', rootRow: true },
  charges: { id: 'document_id' },
  class_resources: { id: 'class_id' },
  class_specializations: { id: 'class_id' },
  effects: { id: 'document_id' },
  classes: { id: 'id', category: 'category', rootRow: true },
  creatures: { id: 'id', rootRow: true },
  equipment: { id: 'id', category: 'category', rootRow: true },
  equipment_effects: { id: 'equipment_id' },
  equipment_properties: { id: 'equipment_id' },
  feats: { id: 'id', rootRow: true },
  races: { id: 'id', category: 'category', rootRow: true },
  spell_effects: { id: 'spell_id' },
  spells: { id: 'id', rootRow: true }
}

/** Whether a read of `table` needs only what each root's catalogue entry holds: its id and label. */
export function readsRootCatalogueOnly(table: NodeRuntimeSourceTable, columns: readonly string[]) {
  return (
    authoredRootKeyColumns[table]?.rootRow === true &&
    columns.every((column) => column === 'id' || column === 'label')
  )
}

/** The roots a read of `table` needs, from the root key or category its predicate pins. */
export function authoredSourceRootsForRead(
  table: NodeRuntimeSourceTable,
  where: NodeRuntimeQueryWhere | undefined
): AuthoredSourceRoots {
  const keys = authoredRootKeyColumns[table]
  const ids = keys && pinnedStrings(where, keys.id)
  if (ids) return { by: 'ID', ids }
  const categories = keys?.category === undefined ? undefined : pinnedStrings(where, keys.category)
  if (categories) return { by: 'CATEGORY', categories }
  return { by: 'KIND' }
}

/** The predicate that reads exactly `roots`, so a checked read replays on the same roots. */
export function authoredSourceRootsWhere(
  table: NodeRuntimeSourceTable,
  roots: AuthoredSourceRoots
): NodeRuntimeQueryWhere | undefined {
  if (roots.by === 'KIND') return undefined
  const column =
    roots.by === 'ID' ? authoredRootKeyColumns[table]?.id : authoredRootKeyColumns[table]?.category
  if (!column) throw new Error(`Authoring source roots do not key ${table}.`)
  const values = roots.by === 'ID' ? roots.ids : roots.categories
  return { kind: 'PREDICATE', column, op: 'IN', values }
}

// Root keys and categories are strings, so a pinned value of another type matches no root.
function pinnedStrings(
  where: NodeRuntimeQueryWhere | undefined,
  column: string
): string[] | undefined {
  if (where?.kind === 'AND')
    return where.expressions
      .map((expression) => pinnedStrings(expression, column))
      .find((values) => values !== undefined)
  if (where?.kind !== 'PREDICATE' || where.column !== column || where.op === '!=') return undefined
  const values = where.op === 'IN' ? where.values : [where.value]
  return [...new Set(values.filter((value): value is string => typeof value === 'string'))].sort()
}

function projectionRows() {
  const rows: Partial<Record<NodeRuntimeSourceTable, Row[]>> = {}
  const identities = new Map<NodeRuntimeSourceTable, Map<string, string>>()
  const seen = new Map<NodeRuntimeSourceTable, Set<string>>()

  function add(table: NodeRuntimeSourceTable, row: Row) {
    const canonical = JSON.stringify(row)
    const id = row.id
    if (typeof id === 'string') {
      const known = identities.get(table) ?? new Map<string, string>()
      const previous = known.get(id)
      if (previous && previous !== canonical)
        throw new Error(`Incompatible ${table} row for ${id}.`)
      known.set(id, canonical)
      identities.set(table, known)
    }
    const knownRows = seen.get(table) ?? new Set<string>()
    if (knownRows.has(canonical)) return
    knownRows.add(canonical)
    seen.set(table, knownRows)
    const tableRows = rows[table] ?? []
    tableRows.push(row)
    rows[table] = tableRows
  }

  return { rows, add }
}

/** Derives the resolver's compact, checksum-bound source facts from one validated authored root. */
export function authoredSourceFacts(subject: Subject): AuthoredNodeRuntimeSourceFacts {
  const { rows, add } = projectionRows()

  const addResultBlock = (resultBlock: ResultBlockAuthored) => {
    for (const outcome of resultBlock.outcomes) {
      add('effect_result_block_outcomes', {
        result_block_id: resultBlock.id,
        outcome_id: outcome.id
      })
      if (outcome.effectKind === 'DAMAGE')
        add('damages', { id: outcome.id, damage_type_id: outcome.damageTypeId ?? null })
    }
  }

  const addEffect = (effect: EffectFacts) => {
    for (const path of effect.paths) {
      add('effect_paths', { effect_id: effect.id, id: path.id })
      // A choice option, a roll table row and a hit point tier each hold their own blocks.
      const resultBlocks =
        path.selectionKind === 'FIXED'
          ? path.results
          : path.results.flatMap((result) => ('resultBlocks' in result ? result.resultBlocks : []))
      for (const resultBlock of resultBlocks) {
        add('effect_path_result_blocks', { path_id: path.id, result_block_id: resultBlock.id })
        addResultBlock(resultBlock)
      }
    }
  }

  const addFeature = (feature: FeatureFacts) => {
    add('features', { id: feature.id, label: feature.label })
    for (const option of feature.options ?? []) {
      add('options', { id: option.id, label: option.label })
      add('feature_options', { feature_id: feature.id, option_id: option.id })
    }
  }

  switch (subject.subjectKind) {
    case 'BACKGROUND': {
      const { document } = subject
      add('backgrounds', { id: document.id, label: document.label })
      for (const feature of document.features ?? []) addFeature(feature)
      break
    }
    case 'CLASS': {
      const { document } = subject
      add('classes', {
        id: document.id,
        label: document.label,
        category: document.category,
        parent_class_id: document.category === 'SUBCLASS' ? document.parentClassId : null
      })
      for (const feature of document.features ?? []) addFeature(feature)
      if (document.resources) {
        add('class_resources', {
          class_id: document.id,
          id: document.resources.id,
          label: document.resources.label
        })
      }
      const specializations = document.category === 'SUBCLASS' ? document.specializations : []
      for (const specialization of specializations ?? [])
        add('class_specializations', {
          class_id: document.id,
          id: specialization.id,
          label: specialization.label
        })
      break
    }
    case 'CREATURE': {
      const { document } = subject
      add('creatures', { id: document.id, label: document.label })
      for (const feature of document.features) addFeature(feature)
      break
    }
    case 'EQUIPMENT': {
      const { document } = subject
      add('equipment', {
        id: document.id,
        label: document.label,
        category: document.category
      })
      for (const property of document.properties ?? [])
        add('equipment_properties', { equipment_id: document.id, property_code: property })
      for (const feature of document.features ?? []) addFeature(feature)
      for (const effect of document.effects ?? []) {
        add('equipment_effects', { equipment_id: document.id, effect_id: effect.id })
        addEffect(effect)
      }
      break
    }
    case 'FEAT': {
      const { document } = subject
      add('feats', {
        id: document.id,
        label: document.label
      })
      for (const feature of document.features ?? []) addFeature(feature)
      break
    }
    case 'RACE': {
      const { document } = subject
      add('races', {
        id: document.id,
        label: document.label,
        category: document.category,
        parent_race_id: document.category === 'SUBRACE' ? document.parentRaceId : null
      })
      for (const feature of document.features ?? []) addFeature(feature)
      const ancestry = document.category === 'BASE' ? document.ancestry : undefined
      for (const option of ancestry?.options ?? [])
        for (const feature of option.features ?? []) addFeature(feature)
      break
    }
    case 'SPELL': {
      const { document } = subject
      add('spells', {
        id: document.id,
        label: document.label,
        magic_school_id: document.magicSchoolId
      })
      for (const effect of document.effects ?? []) {
        add('spell_effects', { spell_id: document.id, effect_id: effect.id })
        addEffect(effect)
      }
      break
    }
    case 'VEHICLE':
      for (const feature of subject.document.features ?? []) addFeature(feature)
      break
  }

  // A vehicle has no document identity for a child to name as its parent.
  if (subject.subjectKind !== 'VEHICLE')
    for (const key of ['charges', 'effects'] as const)
      for (const { value, label } of unambiguousDocumentObjects(
        collectDocumentObjects(subject.document, key)
      ))
        add(key, { document_id: subject.document.id, id: value, label })

  for (const tableRows of Object.values(rows))
    tableRows?.sort((left, right) => JSON.stringify(left).localeCompare(JSON.stringify(right)))
  return authoredNodeRuntimeSourceFactsSchema.parse({
    checksum: subject.checksum,
    factsVersion: AUTHORED_SOURCE_FACTS_VERSION,
    rows
  })
}

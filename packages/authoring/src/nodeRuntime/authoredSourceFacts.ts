import {
  AUTHORED_SOURCE_FACTS_VERSION,
  authoredNodeRuntimeSourceFactsSchema,
  type AuthoredNodeRuntimeSourceFacts,
  type AuthoredSourceRoots,
  type NodeRuntimeSourceTable
} from '@artificer-toolkit/schema/api/nodeRuntimeSources'
import type { AuthoredDocumentVersion } from '@artificer-toolkit/schema/projections/authoredContent'
import { collectDocumentObjects, unambiguousDocumentObjects } from '@artificer-toolkit/shared/utils'
import type {
  EffectPathAuthored,
  ProficiencyGrantAuthored,
  ResultBlockAuthored
} from '@artificer-toolkit/shared/authored'
import type { NodeRuntimeQueryWhere } from './nodeRuntimeSourceContract.js'

type Scalar = string | number | boolean | null
type Row = Record<string, Scalar>
type Subject = {
  [K in AuthoredDocumentVersion['subjectKind']]: Pick<
    Extract<AuthoredDocumentVersion, { subjectKind: K }>,
    'subjectKind' | 'document' | 'checksum'
  >
}[AuthoredDocumentVersion['subjectKind']]
type ChargeFacts = { limitKind?: string; resetKind?: string }
type EffectFacts = {
  id: string
  invocation: { kind?: string; range?: { rangeKind: string }; resourceUse?: object | null }
  paths: readonly EffectPathAuthored[]
}
type ProficiencyGrantFacts = { proficiencies?: readonly ProficiencyGrantAuthored[] }
type FeatureOptionFacts = {
  id: string
  label: string
  effects?: readonly EffectFacts[]
  grants?: ProficiencyGrantFacts
  charges?: ChargeFacts
  actionReference?: object
}
type FeatureFacts = FeatureOptionFacts & { options?: readonly FeatureOptionFacts[] }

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
  background_features: ['BACKGROUND'],
  background_proficiency_grants: ['BACKGROUND'],
  backgrounds: ['BACKGROUND'],
  charges: effectSubjectKinds.filter((kind) => kind !== 'VEHICLE'),
  class_features: ['CLASS'],
  class_proficiency_grants: ['CLASS'],
  class_resources: ['CLASS'],
  class_specializations: ['CLASS'],
  class_spellcasting: ['CLASS'],
  classes: ['CLASS'],
  conditions: effectSubjectKinds,
  creatures: ['CREATURE'],
  damages: effectSubjectKinds,
  effect_invocations: effectSubjectKinds,
  effect_path_result_blocks: effectSubjectKinds,
  effect_paths: effectSubjectKinds,
  effect_result_block_outcomes: effectSubjectKinds,
  effects: effectSubjectKinds.filter((kind) => kind !== 'VEHICLE'),
  effect_result_blocks: effectSubjectKinds,
  equipment: ['EQUIPMENT'],
  equipment_effects: ['EQUIPMENT'],
  equipment_features: ['EQUIPMENT'],
  equipment_properties: ['EQUIPMENT'],
  feat_effects: ['FEAT'],
  feat_features: ['FEAT'],
  feat_proficiency_grants: ['FEAT'],
  feats: ['FEAT'],
  feature_charges: featureSubjectKinds,
  feature_effects: featureSubjectKinds,
  feature_options: featureSubjectKinds,
  feature_proficiency_grants: featureSubjectKinds,
  features: featureSubjectKinds,
  option_charges: featureSubjectKinds,
  option_effects: featureSubjectKinds,
  option_proficiency_grants: featureSubjectKinds,
  options: featureSubjectKinds,
  proficiency_grant_equipment: featureSubjectKinds,
  proficiency_grant_equipment_properties: featureSubjectKinds,
  proficiency_grant_languages: featureSubjectKinds,
  proficiency_grant_save_abilities: featureSubjectKinds,
  proficiency_grant_skills: featureSubjectKinds,
  race_ancestries: ['RACE'],
  race_ancestry_option_features: ['RACE'],
  race_ancestry_options: ['RACE'],
  race_features: ['RACE'],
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
  background_features: { id: 'background_id' },
  background_proficiency_grants: { id: 'background_id' },
  backgrounds: { id: 'id', rootRow: true },
  charges: { id: 'document_id' },
  class_features: { id: 'class_id' },
  class_proficiency_grants: { id: 'class_id' },
  class_resources: { id: 'class_id' },
  class_specializations: { id: 'class_id' },
  class_spellcasting: { id: 'class_id' },
  effects: { id: 'document_id' },
  classes: { id: 'id', category: 'category', rootRow: true },
  creatures: { id: 'id', rootRow: true },
  equipment: { id: 'id', category: 'category', rootRow: true },
  equipment_effects: { id: 'equipment_id' },
  equipment_features: { id: 'equipment_id' },
  equipment_properties: { id: 'equipment_id' },
  feat_effects: { id: 'feat_id' },
  feat_features: { id: 'feat_id' },
  feat_proficiency_grants: { id: 'feat_id' },
  feats: { id: 'id', rootRow: true },
  race_ancestries: { id: 'race_id' },
  race_features: { id: 'race_id' },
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

const grantOwnerColumns = {
  background_proficiency_grants: 'background_id',
  class_proficiency_grants: 'class_id',
  feat_proficiency_grants: 'feat_id',
  feature_proficiency_grants: 'feature_id',
  option_proficiency_grants: 'option_id'
} as const

const chargeColumns = (charges: ChargeFacts | undefined) => ({
  charge_limit_kind: charges?.limitKind ?? null,
  charge_reset_kind: charges?.resetKind ?? null
})

// An option without a pool of its own can only spend its owner Feature's, never a granted record's.
const optionCharges = (option: FeatureOptionFacts, feature: FeatureFacts) => {
  const spendsOwnerPool =
    option.actionReference !== undefined ||
    option.effects?.some(
      ({ invocation }) => invocation.kind === 'ACTION' && Boolean(invocation.resourceUse)
    )
  return option.charges ?? (spendsOwnerPool ? feature.charges : undefined)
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
      if (outcome.effectKind === 'CONDITION')
        add('conditions', { id: outcome.id, condition_type_id: outcome.conditionId })
      if (outcome.effectKind === 'DAMAGE')
        add('damages', { id: outcome.id, damage_type_id: outcome.damageTypeId ?? null })
    }
  }

  const addEffect = (effect: EffectFacts) => {
    if (effect.invocation.range)
      add('effect_invocations', {
        effect_id: effect.id,
        range_kind: effect.invocation.range.rangeKind
      })
    for (const path of effect.paths) {
      add('effect_paths', { effect_id: effect.id, id: path.id })
      // A choice option, a roll table row and a hit point tier each hold their own blocks.
      const resultBlocks =
        path.selectionKind === 'FIXED'
          ? path.results
          : path.results.flatMap((result) => ('resultBlocks' in result ? result.resultBlocks : []))
      for (const resultBlock of resultBlocks) {
        add('effect_path_result_blocks', { path_id: path.id, result_block_id: resultBlock.id })
        if (resultBlock.duration)
          add('effect_result_blocks', {
            id: resultBlock.id,
            duration_kind: resultBlock.duration.durationKind
          })
        addResultBlock(resultBlock)
      }
    }
  }

  const addGrant = (
    grant: ProficiencyGrantAuthored,
    table:
      | 'background_proficiency_grants'
      | 'class_proficiency_grants'
      | 'feat_proficiency_grants'
      | 'feature_proficiency_grants'
      | 'option_proficiency_grants',
    ownerId: string
  ) => {
    add(table, {
      [grantOwnerColumns[table]]: ownerId,
      proficiency_grant_id: grant.id,
      proficiency_kind: grant.proficiencyKind
    })
    if (grant.authoringModeKind !== 'SELECTED') return
    if (grant.proficiencyKind === 'SAVE_ABILITY')
      for (const abilityCode of grant.abilities)
        add('proficiency_grant_save_abilities', {
          proficiency_grant_id: grant.id,
          ability_code: abilityCode
        })
    if (grant.proficiencyKind === 'SKILL')
      for (const skillId of grant.skillIds)
        add('proficiency_grant_skills', { proficiency_grant_id: grant.id, skill_id: skillId })
    if (grant.proficiencyKind === 'LANGUAGE')
      for (const languageId of grant.languageIds)
        add('proficiency_grant_languages', {
          proficiency_grant_id: grant.id,
          language_id: languageId
        })
    if (grant.proficiencyKind === 'EQUIPMENT')
      for (const equipmentId of grant.equipmentIds)
        add('proficiency_grant_equipment', {
          proficiency_grant_id: grant.id,
          equipment_id: equipmentId
        })
    if (grant.proficiencyKind === 'EQUIPMENT_PROPERTY')
      for (const propertyCode of grant.properties)
        add('proficiency_grant_equipment_properties', {
          proficiency_grant_id: grant.id,
          property_code: propertyCode
        })
  }

  const addFeature = (
    feature: FeatureFacts,
    owner: {
      table:
        | 'background_features'
        | 'class_features'
        | 'equipment_features'
        | 'feat_features'
        | 'race_features'
        | 'race_ancestry_option_features'
      key: string
      id: string
    } | null
  ) => {
    add('features', { id: feature.id, label: feature.label })
    // Most Features and options hold no pool, so a pool has a row of its own.
    if (feature.charges)
      add('feature_charges', { feature_id: feature.id, ...chargeColumns(feature.charges) })
    if (owner) add(owner.table, { [owner.key]: owner.id, feature_id: feature.id })
    for (const effect of feature.effects ?? []) {
      add('feature_effects', { feature_id: feature.id, effect_id: effect.id })
      addEffect(effect)
    }
    for (const grant of feature.grants?.proficiencies ?? [])
      addGrant(grant, 'feature_proficiency_grants', feature.id)
    for (const option of feature.options ?? []) {
      add('options', { id: option.id, label: option.label })
      const pool = optionCharges(option, feature)
      if (pool) add('option_charges', { option_id: option.id, ...chargeColumns(pool) })
      add('feature_options', { feature_id: feature.id, option_id: option.id })
      for (const effect of option.effects ?? []) {
        add('option_effects', { option_id: option.id, effect_id: effect.id })
        addEffect(effect)
      }
      for (const grant of option.grants?.proficiencies ?? [])
        addGrant(grant, 'option_proficiency_grants', option.id)
    }
  }

  switch (subject.subjectKind) {
    case 'BACKGROUND': {
      const { document } = subject
      add('backgrounds', { id: document.id, label: document.label })
      for (const grant of document.proficiencies ?? [])
        addGrant(grant, 'background_proficiency_grants', document.id)
      for (const feature of document.features ?? [])
        addFeature(feature, { table: 'background_features', key: 'background_id', id: document.id })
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
      for (const feature of document.features ?? [])
        addFeature(feature, { table: 'class_features', key: 'class_id', id: document.id })
      const ability = document.spellcasting?.ability
      if (ability) add('class_spellcasting', { class_id: document.id, ability_code: ability })
      if (document.resources) {
        add('class_resources', {
          class_id: document.id,
          id: document.resources.id,
          label: document.resources.label,
          ...chargeColumns(document.resources.charges)
        })
      }
      const specializations = document.category === 'SUBCLASS' ? document.specializations : []
      for (const specialization of specializations ?? [])
        add('class_specializations', {
          class_id: document.id,
          id: specialization.id,
          label: specialization.label
        })
      for (const grant of [
        ...(document.proficiencies ?? []),
        ...(document.category === 'BASE' ? (document.multiclass.proficiencies ?? []) : [])
      ])
        addGrant(grant, 'class_proficiency_grants', document.id)
      break
    }
    case 'CREATURE': {
      const { document } = subject
      add('creatures', { id: document.id, label: document.label })
      for (const feature of document.features) addFeature(feature, null)
      break
    }
    case 'EQUIPMENT': {
      const { document } = subject
      add('equipment', {
        id: document.id,
        label: document.label,
        category: document.category,
        ...chargeColumns(document.charges)
      })
      for (const property of document.properties ?? [])
        add('equipment_properties', { equipment_id: document.id, property_code: property })
      for (const feature of document.features ?? [])
        addFeature(feature, { table: 'equipment_features', key: 'equipment_id', id: document.id })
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
        label: document.label,
        ...chargeColumns(document.charges)
      })
      for (const feature of document.features ?? [])
        addFeature(feature, { table: 'feat_features', key: 'feat_id', id: document.id })
      for (const effect of document.effects ?? []) {
        add('feat_effects', { feat_id: document.id, effect_id: effect.id })
        addEffect(effect)
      }
      for (const grant of document.grants?.proficiencies ?? [])
        addGrant(grant, 'feat_proficiency_grants', document.id)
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
      for (const feature of document.features ?? [])
        addFeature(feature, { table: 'race_features', key: 'race_id', id: document.id })
      const ancestry = document.category === 'BASE' ? document.ancestry : undefined
      if (ancestry) {
        add('race_ancestries', { id: ancestry.id, race_id: document.id })
        for (const option of ancestry.options) {
          add('race_ancestry_options', {
            ancestry_id: ancestry.id,
            id: option.id,
            label: option.label
          })
          for (const feature of option.features ?? [])
            addFeature(feature, {
              table: 'race_ancestry_option_features',
              key: 'ancestry_option_id',
              id: option.id
            })
        }
      }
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
      for (const feature of subject.document.features ?? []) addFeature(feature, null)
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

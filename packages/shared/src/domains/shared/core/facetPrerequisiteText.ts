import type { FacetAuthored, FacetConditionAuthored } from '../authored/facet.js'

/** The name of an id or code a condition lists; undefined when the reader cannot name it. */
export type PrerequisiteNameLookup = (id: string) => string | undefined

/**
 * A Character facet in plain words, one line per alternative group ("Strength 13 or higher").
 * Every condition in a line is required.
 */
export function describePrerequisiteGroups(
  facet: FacetAuthored<'CHARACTER'> | undefined,
  nameOf: PrerequisiteNameLookup = () => undefined
): string[] {
  return (facet?.groups ?? []).flatMap((group) => {
    const conditions = group.contexts.flatMap(({ conditions }) =>
      (conditions ?? []).flatMap((condition) => {
        const text = describeCondition(condition, nameOf)
        if (!text) return []
        return [condition.constraint === 'EXCLUDE' ? `no ${text}` : text]
      })
    )
    return conditions.length ? [conditions.join(' and ')] : []
  })
}

function describeCondition(
  condition: FacetConditionAuthored<'CHARACTER'>,
  nameOf: PrerequisiteNameLookup
): string | null {
  if (condition.kind !== 'PREDICATE') return null
  /** The listed ids by name, or `any` when the condition is met by any of its kind. */
  const names = (ids: readonly string[] | undefined, any: string) =>
    ids?.length
      ? new Intl.ListFormat('en', { type: 'disjunction' }).format(
          ids.map((id) => nameOf(id) ?? (/^[A-Z_]+$/.test(id) ? titleCase(id) : any))
        )
      : any

  switch (condition.predicateCode) {
    case 'ABILITY_SCORE':
      return `${names([condition.abilities], 'an ability')} ${range(condition.min, condition.max)}`
    case 'CHARACTER_LEVEL':
      return `Character level ${range(condition.min, condition.max)}`
    case 'CLASS_LEVEL':
      return `${names(condition.classIds, 'Class')} level ${range(condition.min, condition.max)}`
    case 'CAN_CAST_SPELL':
      return 'spellcasting'
    case 'SKILL_PROFICIENCY':
      return `${rank(condition.level)} in ${names(
        condition.authoringModeKind === 'SELECTED' ? condition.skillIds : [],
        'a skill'
      )}`
    case 'LANGUAGE_PROFICIENCY':
      return `${rank(condition.level)} in ${names(
        condition.authoringModeKind === 'SELECTED' ? condition.languageIds : [],
        'a language'
      )}`
    case 'SAVE_ABILITY_PROFICIENCY':
      return condition.authoringModeKind === 'SELECTED'
        ? `${rank(condition.level)} in ${names([condition.abilities], 'one')} saving throws`
        : `${rank(condition.level)} in a saving throw`
    case 'EQUIPMENT_PROFICIENCY':
      return `${rank(condition.level)} with ${
        condition.authoringModeKind === 'SELECTED'
          ? names(condition.equipmentIds, 'specific equipment')
          : condition.category
            ? titleCase(condition.category)
            : 'equipment'
      }`
    case 'EQUIPMENT_PROPERTY_PROFICIENCY':
      return `proficiency with ${
        condition.authoringModeKind === 'SELECTED'
          ? `${names(condition.properties, 'specific')} equipment`
          : 'equipment'
      }`
    case 'EQUIPMENT_EQUIPPED':
      return `${
        condition.authoringModeKind === 'SELECTED'
          ? names(condition.equipmentIds, 'specific equipment')
          : condition.category
            ? titleCase(condition.category)
            : 'equipment'
      } equipped`
    case 'HERITAGE':
      return condition.authoringModeKind === 'SELECTED'
        ? `${names(condition.heritageIds, 'a specific')} heritage`
        : 'a heritage'
    case 'FEAT_OBTAINED':
      return `the ${names(condition.featIds, 'required')} feat`
    case 'FEATURE_OBTAINED':
      return `the ${names(condition.featureIds, 'required')} feature`
    case 'OPTION_OBTAINED':
      return `the ${names(condition.optionIds, 'required')} option`
    case 'SPELL_OBTAINED':
      return `the ${names(condition.spellIds, 'required')} spell`
    default:
      return null
  }
}

function range(min: number | undefined, max: number | undefined) {
  if (min === undefined) return `${max} or lower`
  return max === undefined ? `${min} or higher` : `${min} to ${max}`
}

function rank(level: string | undefined) {
  return level === 'DOUBLE' ? 'expertise' : 'proficiency'
}

function titleCase(code: string) {
  return code.toLowerCase().replace(/(^|_)([a-z])/g, (_, gap, letter) => {
    return `${gap ? ' ' : ''}${letter.toUpperCase()}`
  })
}

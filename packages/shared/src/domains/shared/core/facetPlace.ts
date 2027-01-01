import type { PathCode } from '../../effects/core/path.js'
import { PREDICATE_OPTIONS } from './facetPredicate.js'
import { NODE_SUBJECT_OPTIONS, type NodeSubjectCode } from './facetSubject.js'

/**
 * Every place a facet is authored and read, with the subjects its reader can answer for. Which of a
 * subject's predicates the reader knows is `PREDICATE_REGISTRY`'s; a place none of them names does
 * not compile. The authoring maps offer, and publication accepts, exactly this.
 *
 * Feat prerequisites are not here: nothing reads them yet.
 */
export const FACET_PLACES = {
  MODIFIER_GRANT: {
    label: "a modifier's Restrictions",
    subjects: ['CHARACTER', 'CREATURE', 'EQUIPMENT', 'SPELL', 'SUBCLASS', 'RESOURCE']
  },
  SPELL_GRANT: { label: "a spell grant's Restrictions", subjects: ['SUBCLASS'] },
  SPELL_FILTER: { label: "a spell grant's Filters", subjects: ['SPELL'] },
  FEATURE: {
    label: "a feature's Restrictions",
    subjects: ['CHARACTER', 'CREATURE', 'SUBCLASS']
  },
  FEATURE_OPTION: { label: "a feature option's Restrictions", subjects: ['CHARACTER'] },
  ITEM: { label: "an item's Restrictions", subjects: ['CHARACTER'] },
  ITEM_EFFECT: { label: "an item effect's Requirements", subjects: ['CHARACTER'] },
  STARTING_EQUIPMENT: {
    label: "a starting equipment option's Eligibility",
    subjects: ['CHARACTER']
  },
  USE_PATH: { label: 'On Use restrictions', subjects: ['CHARACTER'] },
  ATTACK_PATH: { label: 'On Hit and On Crit restrictions', subjects: ['EQUIPMENT', 'CREATURE'] },
  SAVE_PATH: { label: 'saving throw result restrictions', subjects: ['CREATURE'] },
  BASIC_ACTION: { label: "a basic action's restrictions", subjects: ['CHARACTER', 'CREATURE'] }
} as const satisfies Record<
  string,
  { label: string; subjects: readonly [NodeSubjectCode, ...NodeSubjectCode[]] }
>

export type FacetPlace = keyof typeof FACET_PLACES

export const FACET_PLACE_CODES = Object.keys(FACET_PLACES) as FacetPlace[]

export type FacetPlaceSubject<P extends FacetPlace> = (typeof FACET_PLACES)[P]['subjects'][number]

export type FacetMapIds = Readonly<Record<'facet' | 'group' | 'context' | 'condition', string>>

/** The map ids of one place's facet, which the form's blank rows are registered by. */
export function facetPlaceMapIds(place: FacetPlace): FacetMapIds {
  return {
    facet: `facet.${place}`,
    group: `facetGroup.${place}`,
    context: `facetContext.${place}`,
    condition: `facetCondition.${place}`
  }
}

/** The place of a path's restrictions by its code; a path of any other code has none. */
export const PATH_FACET_PLACE = {
  ON_USE: 'USE_PATH',
  ON_HIT: 'ATTACK_PATH',
  ON_CRIT: 'ATTACK_PATH',
  ON_SAVE_FAIL: 'SAVE_PATH',
  ON_SAVE_SUCCESS: 'SAVE_PATH'
} as const satisfies { readonly [C in PathCode]?: FacetPlace }

export function pathFacetPlace(pathCode: string): FacetPlace | null {
  return pathCode in PATH_FACET_PLACE
    ? PATH_FACET_PLACE[pathCode as keyof typeof PATH_FACET_PLACE]
    : null
}

/** A facet as any store holds it: a draft's context may have no subject or unfinished conditions. */
type StoredFacet = {
  readonly groups: readonly {
    readonly contexts: readonly {
      readonly subject?: string
      readonly conditions?: readonly { readonly kind?: string; readonly predicateCode?: string }[]
    }[]
  }[]
}

/** What a facet asks that its place does not read, each with its path and the reason in words. */
export function facetPlaceIssues(
  place: FacetPlace,
  facet: StoredFacet
): { path: (string | number)[]; message: string }[] {
  const { label: placeLabel, subjects } = FACET_PLACES[place]
  const issue = (path: (string | number)[], label: string) => ({
    path,
    message: `${label} cannot be used in ${placeLabel}.`
  })
  return facet.groups.flatMap(({ contexts }, groupIndex) =>
    contexts.flatMap(({ subject: subjectCode, conditions }, contextIndex) => {
      if (subjectCode === undefined) return []
      const path = ['groups', groupIndex, 'contexts', contextIndex]
      const subject = subjects.find((code) => code === subjectCode)
      if (!subject)
        return [
          issue(
            [...path, 'subject'],
            NODE_SUBJECT_OPTIONS.find(({ code }) => code === subjectCode)?.label ?? subjectCode
          )
        ]
      return (conditions ?? []).flatMap(({ kind, predicateCode }, index) => {
        if (kind === 'EXISTS') return [issue([...path, 'conditions', index], 'Related Subject')]
        const option = PREDICATE_OPTIONS.find(({ code }) => code === predicateCode)
        return predicateCode === undefined || option?.subjects[subject]?.includes(place)
          ? []
          : [issue([...path, 'conditions', index], option?.label ?? predicateCode)]
      })
    })
  )
}

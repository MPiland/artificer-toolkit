import type { PathCode } from '../../effects/core/path.js'
import { PREDICATE_OPTIONS } from './facetPredicate.js'
import { NODE_SUBJECT_OPTIONS, type NodeSubjectCode } from './facetSubject.js'

/**
 * What a context with no condition says where it is read: something (the holder is a Character),
 * something only when it names which ones (these weapons), or nothing, so it needs a condition.
 */
type EmptyContext = 'READ' | 'READ_WHEN_SELECTED' | 'NEEDS_CONDITION'

/**
 * Every place a facet is authored and read, with the subjects its reader can answer for and what each
 * says alone. Which of a subject's predicates the reader knows is `PREDICATE_REGISTRY`'s; a place
 * none of them names does not compile. The authoring maps offer, and publication accepts, exactly this.
 *
 * Feat prerequisites are not here: nothing reads them yet. Neither are a Creature's features and
 * options, which have no Restrictions (`creatureRestrictionIssues`).
 */
export const FACET_PLACES = {
  MODIFIER_GRANT: {
    label: "a modifier's Restrictions",
    subjects: {
      CHARACTER: 'READ',
      CREATURE: 'READ',
      EQUIPMENT: 'READ_WHEN_SELECTED',
      SPELL: 'READ',
      SUBCLASS: 'NEEDS_CONDITION',
      RESOURCE: 'READ_WHEN_SELECTED'
    }
  },
  SPELL_GRANT: { label: "a spell grant's Restrictions", subjects: { SUBCLASS: 'NEEDS_CONDITION' } },
  SPELL_FILTER: { label: "a spell grant's Filters", subjects: { SPELL: 'READ_WHEN_SELECTED' } },
  FEATURE: {
    label: "a feature's Restrictions",
    // An item's feature may be folded for a Creature that holds the item, which is no Character.
    subjects: { CHARACTER: 'READ', SUBCLASS: 'NEEDS_CONDITION' }
  },
  FEATURE_OPTION: {
    label: "a feature option's Restrictions",
    subjects: { CHARACTER: 'NEEDS_CONDITION' }
  },
  ITEM: { label: "an item's Restrictions", subjects: { CHARACTER: 'READ' } },
  ITEM_EFFECT: {
    label: "an item effect's Requirements",
    subjects: { CHARACTER: 'NEEDS_CONDITION' }
  },
  STARTING_EQUIPMENT: {
    label: "a starting equipment option's Eligibility",
    subjects: { CHARACTER: 'NEEDS_CONDITION' }
  },
  USE_PATH: { label: 'On Use restrictions', subjects: { CHARACTER: 'NEEDS_CONDITION' } },
  ATTACK_PATH: {
    label: 'On Hit and On Crit restrictions',
    subjects: { EQUIPMENT: 'READ_WHEN_SELECTED', CREATURE: 'NEEDS_CONDITION' }
  },
  SAVE_PATH: {
    label: 'saving throw result restrictions',
    subjects: { CREATURE: 'NEEDS_CONDITION' }
  },
  BASIC_ACTION: {
    label: "a basic action's restrictions",
    subjects: { CHARACTER: 'READ', CREATURE: 'READ' }
  }
} as const satisfies Record<
  string,
  { label: string; subjects: { readonly [S in NodeSubjectCode]?: EmptyContext } }
>

export type FacetPlace = keyof typeof FACET_PLACES

export const FACET_PLACE_CODES = Object.keys(FACET_PLACES) as FacetPlace[]

export type FacetPlaceSubject<P extends FacetPlace> = keyof (typeof FACET_PLACES)[P]['subjects'] &
  NodeSubjectCode

/** What a context with no condition says in `place`, or undefined where the place has no such context. */
export function facetPlaceEmptyContext(
  place: FacetPlace,
  subject: NodeSubjectCode
): EmptyContext | undefined {
  const subjects: { readonly [S in NodeSubjectCode]?: EmptyContext } = FACET_PLACES[place].subjects
  return subjects[subject]
}

/** The subjects `place` reads, in the order the form lists them. */
export function facetPlaceSubjects<P extends FacetPlace>(place: P): FacetPlaceSubject<P>[] {
  return NODE_SUBJECT_OPTIONS.flatMap(({ code }) =>
    facetPlaceEmptyContext(place, code) ? [code as FacetPlaceSubject<P>] : []
  )
}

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
      readonly authoringModeKind?: string
      readonly conditions?: readonly { readonly kind?: string; readonly predicateCode?: string }[]
    }[]
  }[]
}

type RestrictionIssue = { path: (string | number)[]; message: string }

/** What a facet asks that its place does not read, each with its path and the reason in words. */
export function facetPlaceIssues(place: FacetPlace, facet: StoredFacet): RestrictionIssue[] {
  const placeLabel = FACET_PLACES[place].label
  const unread = (path: (string | number)[], label: string) => ({
    path,
    message: `${label} cannot be used in ${placeLabel}.`
  })
  return facet.groups.flatMap(({ contexts }, groupIndex) =>
    contexts.flatMap(
      ({ subject: subjectCode, authoringModeKind, conditions = [] }, contextIndex) => {
        if (subjectCode === undefined) return []
        const path = ['groups', groupIndex, 'contexts', contextIndex]
        const subject = NODE_SUBJECT_OPTIONS.find(({ code }) => code === subjectCode)
        const emptyContext = subject && facetPlaceEmptyContext(place, subject.code)
        if (!emptyContext) return [unread([...path, 'subject'], subject?.label ?? subjectCode)]
        if (conditions.length === 0) {
          if (emptyContext === 'READ') return []
          if (emptyContext === 'READ_WHEN_SELECTED' && authoringModeKind !== 'ALL') return []
          const needed =
            emptyContext === 'NEEDS_CONDITION' ? 'a condition' : 'a condition or a selection'
          return [
            {
              path: [...path, 'conditions'],
              message: `${subject.label} needs ${needed} in ${placeLabel}.`
            }
          ]
        }
        return conditions.flatMap(({ kind, predicateCode }, index) => {
          if (kind === 'EXISTS') return [unread([...path, 'conditions', index], 'Related Subject')]
          const option = PREDICATE_OPTIONS.find(({ code }) => code === predicateCode)
          return predicateCode === undefined || option?.subjects[subject.code]?.includes(place)
            ? []
            : [unread([...path, 'conditions', index], option?.label ?? predicateCode)]
        })
      }
    )
  )
}

type StoredFeature = {
  readonly restrictions?: unknown
  readonly effects?: readonly {
    readonly paths?: readonly { readonly pathCode?: string; readonly restrictions?: unknown }[]
  }[]
}

/**
 * The restrictions a Creature's feature or option holds that nothing reads for a Creature: its own,
 * which always or never held, and those of its On Use paths, which admit a Character's action.
 */
export function creatureRestrictionIssues({
  restrictions,
  effects = []
}: StoredFeature): RestrictionIssue[] {
  return [
    ...(restrictions === undefined
      ? []
      : [
          {
            path: ['restrictions'],
            message: "Restrictions cannot be used on a Creature's feature or option."
          }
        ]),
    ...effects.flatMap(({ paths = [] }, effectIndex) =>
      paths.flatMap((path, pathIndex) =>
        path.pathCode === 'ON_USE' && path.restrictions !== undefined
          ? [
              {
                path: ['effects', effectIndex, 'paths', pathIndex, 'restrictions'],
                message: "On Use restrictions cannot be used on a Creature's action."
              }
            ]
          : []
      )
    )
  ]
}

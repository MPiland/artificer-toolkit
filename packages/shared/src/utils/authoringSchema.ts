import {
  actionPresentationPresets,
  type ActionPresentation,
  type SemanticSurfacePresentation,
  type SemanticTextPresentation
} from '@artificer-toolkit/design-system'

/** Common platform-neutral action recipes available to Authoring Schema definitions. */
export const AUTHORING_ACTION_PRESENTATIONS = actionPresentationPresets

/** Whether an authored value is editable by authors or owned by the system. */
export const AUTHORING_EXPOSURE = {
  AUTHOR: 'author',
  SYSTEM: 'system'
} as const

export type AuthoringExposure = (typeof AUTHORING_EXPOSURE)[keyof typeof AUTHORING_EXPOSURE]

/** Platform-neutral editing layout selected by an object-group schema. */
export const OBJECT_GROUP_PRESENTATION = {
  INLINE: 'inline',
  BRANCH: 'branch'
} as const

export type ObjectGroupPresentation =
  (typeof OBJECT_GROUP_PRESENTATION)[keyof typeof OBJECT_GROUP_PRESENTATION]

/** Platform-neutral editing layout selected by an array-group schema. */
export const ARRAY_GROUP_PRESENTATION = {
  INLINE: 'inline',
  TABLE: 'table',
  SUMMARY: 'summary',
  BRANCH: 'branch',
  FOCUSED: 'focused'
} as const

export type ArrayGroupPresentation =
  (typeof ARRAY_GROUP_PRESENTATION)[keyof typeof ARRAY_GROUP_PRESENTATION]

export type GroupPresentation = ObjectGroupPresentation | ArrayGroupPresentation

/** Closed semantic command for adding an item to the current collection. */
export type CollectionAddAction = {
  type: 'collection.add'
  label: string
  presentation: ActionPresentation
}

/** Closed semantic command for opening an existing collection item for editing. */
export type CollectionEditAction = {
  type: 'collection.edit'
  label: string
  presentation: ActionPresentation
}

/** Closed semantic command for copying an item with new identities throughout its subtree. */
export type CollectionDuplicateAction = {
  type: 'collection.duplicate'
  label: string
  presentation: ActionPresentation
}

/** Closed semantic command for removing an item from the current collection. */
export type CollectionRemoveAction = {
  type: 'collection.remove'
  label: string
  presentation: ActionPresentation
}

/** Legal commands for an object group. Object groups cannot be edited or duplicated as rows. */
export type ObjectGroupAction = CollectionAddAction | CollectionRemoveAction

/** Legal commands for an array collection. */
export type CollectionAction =
  | CollectionAddAction
  | CollectionEditAction
  | CollectionDuplicateAction
  | CollectionRemoveAction

/** Fixed workspace navigation command. Domain schemas do not repeat these commands. */
export type StepNavigationAction = {
  type: 'step.navigate'
  direction: 'previous' | 'next'
  label: string
  presentation: ActionPresentation
}

/**
 * Collection order ownership. Derived collections are resolver-ordered. Manual collections use
 * a stable one-segment identity path and may persist a one-segment numeric order path.
 */
export type CollectionOrdering =
  | { mode: 'derived' }
  | {
      mode: 'manual'
      identityPath: readonly [string]
      orderPath?: readonly [string]
    }

export const COLLECTION_ROW_LAYOUT = ['default', 'card', 'flat', 'compact'] as const
export type CollectionRowLayout = (typeof COLLECTION_ROW_LAYOUT)[number]

export const COLLECTION_ROW_EXPANSION = ['collapsible', 'expanded'] as const
export type CollectionRowExpansion = (typeof COLLECTION_ROW_EXPANSION)[number]

export const COLLECTION_JOIN = ['AND', 'OR'] as const
export type CollectionJoin = (typeof COLLECTION_JOIN)[number]

/** Closed summary semantics understood by every authoring client. */
export const COLLECTION_ROW_SUMMARY = [
  'default',
  'facet-context',
  'facet-condition',
  'modifier',
  'effect',
  'effect-path',
  'outcome',
  'speed'
] as const

export type CollectionRowSummary = (typeof COLLECTION_ROW_SUMMARY)[number]

/** Common authoring metadata accepted by every node kind. */
export type NodeAuthoringMeta = {
  exposure?: AuthoringExposure
  /** Bookkeeping that says nothing of what its entry is, so a summary of the entry leaves it out. */
  quiet?: true
  /**
   * On a choice: the value that turns its entry into the opposite of what the rest of it says. A
   * summary of the entry then says "not" and what the entry holds, in place of the choice.
   */
  negates?: string
  /** A shorter name for the field, such as "STR", which a summary calls it by. */
  short?: string
}

/** Optional responsive visual intent for a group heading and its container. */
export type AuthoringGroupAppearance = {
  heading?: SemanticTextPresentation
  surface?: SemanticSurfacePresentation
}

/** Authoring semantics that apply only to array collections. */
export type NodeCollectionAuthoringMeta = {
  actions: readonly CollectionAction[]
  ordering: CollectionOrdering
  itemLabel?: string
  /** Path, beside the list, of the select whose chosen option names what the rows are keyed by. */
  keyLabelFrom?: string
  emptyLabel?: string
  showHeading?: boolean
  join?: CollectionJoin
  /**
   * Name, in each row, of the choice that says what the row is about. The list takes one row for
   * each option, so it takes no more once every option has its row.
   */
  oneEachOf?: string
  /** Name, in each row, of the choice whose chosen option the row is called by. */
  nameFrom?: string
  rowLayout?: CollectionRowLayout
  rowExpansion?: CollectionRowExpansion
  rowSummary?: CollectionRowSummary
  /** How one row reads back as one line; set by the resolver from the row map's own pattern. */
  summaryPattern?: string
}

/** Authoring semantics that apply only to object groups. */
export type NodeObjectAuthoringMeta = NodeAuthoringMeta & {
  actions?: readonly ObjectGroupAction[]
  appearance?: AuthoringGroupAppearance
  emptyLabel?: string
  /**
   * How the group reads back as one line, naming its fields in braces, such as "{dice} x {count}".
   * "{amount:use}" counts in a unit: "1 use", "3 uses". Used once every named field holds a value;
   * a part in square brackets is left out instead, also while a field in it holds the value named
   * after "!": "[, {resetKind!MANUAL} reset]".
   * "{min..max}" reads two bounds as one range and needs only one of them: "1 to 8", "5 or higher",
   * "4 or lower", or "3" where they are equal. Lines separated by "|" are tried in turn and the first
   * that fits is used. On a list's rows a line fits only when it names every value set on the row,
   * apart from quiet fields, the field that turns the row into its opposite, and the field its title
   * is read from, so a line never hides a value. A line that starts with the row's title is read
   * without it beside that title. A plus before a number below zero reads as a minus: "1d4 - 1".
   * Without one the group reads by its map's own pattern.
   */
  summaryPattern?: string
  /**
   * A tree client keeps the group's fields on the node that holds it, behind one row, and draws
   * only the lists inside it apart.
   */
  inPlace?: true
}

/** Authoring semantics that apply only to array groups. */
export type NodeArrayAuthoringMeta = NodeAuthoringMeta & {
  appearance?: AuthoringGroupAppearance
  /** Only what differs from the defaults for the list's presentation. */
  collection?: Partial<NodeCollectionAuthoringMeta>
  /** A tree client gives the list a node of its own, listing its entries, off one row. */
  ownNode?: true
}

/**
 * Marks a child map as something that happens, for clients that draw authored content as a tree.
 * A map without it describes its parent, so it is a field there. `node` maps are parts of their
 * own; `merged` maps only wrap, so their fields and parts belong to the parent.
 */
export type AuthoringPartMeta = {
  /** A `row` part is a line on the part that holds it, not a box; what it holds connects there. */
  display: 'node' | 'row' | 'merged'
  /** While the `rows` list holds at most one row, `value` is the only choice `select` has. */
  soleChoice?: Readonly<{ select: string; rows: string; value: string }>
  /**
   * `list` holds what the part applies, and its other values are settings of those. Where `list`
   * is itself a list of `merged` parts, each of those says what it applies in turn.
   * `lasting` names the settings that only govern entries whose `select` value is one of `values`,
   * unless `repeatsWith` has a value, which makes every entry happen again while they run.
   */
  applies?: Readonly<{
    list: string
    lasting?: Readonly<{
      select: string
      values: readonly string[]
      settings: readonly string[]
      repeatsWith: string
    }>
  }>
  /** For a list of `merged` parts: what the one line over all of their entries is called. */
  listLabel?: string
  /** Path, in this map's values, of the select that says which kind of part this is. */
  kindPath?: readonly string[]
  /** Paths of the selects whose chosen value names one part among others of its kind. */
  nameFields?: readonly string[]
  /** Ids of bookkeeping fields that stay out of the way while they hold a value. */
  quietFields?: readonly string[]
  /** Paths of the selects that stay out of the way only while they hold this usual value. */
  usualValues?: Readonly<Record<string, string>>
  /** The kind field is edited on the part; without this the part's title and slot already say it. */
  showsKind?: boolean
  /**
   * Selects whose choice opens settings of its own, keyed by the select's path: the paths of the
   * fields that belong to that choice, drawn as a detail of the part.
   */
  details?: Readonly<Record<string, readonly string[]>>
  /** Kinds listed first when a part is added, by the node map that holds the parts. */
  usualKinds?: Readonly<Record<string, readonly string[]>>
}

/** Child-map semantics; a containing array group may override the collection defaults. */
export type NodeMapAuthoringMeta = {
  collection?: Pick<NodeCollectionAuthoringMeta, 'keyLabelFrom' | 'rowSummary'>
  part?: AuthoringPartMeta
  /** How one record of this map reads back as one line, wherever it is held; see `summaryPattern`. */
  summaryPattern?: string
}

export type ResolvedInputAuthoringMeta = {
  exposure: AuthoringExposure
  quiet?: true
  negates?: string
  short?: string
}

export type ResolvedObjectAuthoringMeta = {
  exposure: AuthoringExposure
  actions: readonly ObjectGroupAction[]
  appearance?: AuthoringGroupAppearance
  emptyLabel?: string
  summaryPattern?: string
  inPlace?: true
  part?: AuthoringPartMeta
  /** Set by the resolver from the node maps; see `isDrawnApart`. */
  apart?: true
}

export type ResolvedArrayAuthoringMeta = {
  exposure: AuthoringExposure
  appearance?: AuthoringGroupAppearance
  collection: NodeCollectionAuthoringMeta
  part?: AuthoringPartMeta
  ownNode?: true
  apart?: true
}

/** Explicit metadata for fields that are owned by persistence or the resolver. */
export const SYSTEM_FIELD_AUTHORING = {
  authoring: { exposure: AUTHORING_EXPOSURE.SYSTEM }
} as const

/** A list the author arranges by dragging; each row's order is its position. */
export const ARRANGED_COLLECTION_AUTHORING = {
  collection: {
    ordering: { mode: 'manual', identityPath: ['id'], orderPath: ['order'] }
  }
} as const

export function resolveInputAuthoringMeta(
  authoring: NodeAuthoringMeta | undefined
): ResolvedInputAuthoringMeta {
  return {
    exposure: authoring?.exposure ?? AUTHORING_EXPOSURE.AUTHOR,
    ...(authoring?.quiet ? { quiet: true as const } : {}),
    ...(authoring?.negates === undefined ? {} : { negates: authoring.negates }),
    ...(authoring?.short === undefined ? {} : { short: authoring.short })
  }
}

export function resolveObjectAuthoringMeta(
  label: string,
  authoring: NodeObjectAuthoringMeta | undefined,
  mapAuthoring?: NodeMapAuthoringMeta
): ResolvedObjectAuthoringMeta {
  const authored = authoring?.actions ?? []
  assertUniqueActionTypes(authored, `${label} object group`)
  // A map states only the action it words differently: a group that can be added can be removed.
  const actions = [
    authored.find(({ type }) => type === 'collection.add') ?? {
      type: 'collection.add' as const,
      label: `Add ${label}`,
      presentation: AUTHORING_ACTION_PRESENTATIONS.button
    },
    authored.find(({ type }) => type === 'collection.remove') ?? {
      type: 'collection.remove' as const,
      label: `Remove ${label}`,
      presentation: AUTHORING_ACTION_PRESENTATIONS.icon
    }
  ]

  return {
    exposure: authoring?.exposure ?? AUTHORING_EXPOSURE.AUTHOR,
    actions,
    ...(authoring?.appearance === undefined ? {} : { appearance: authoring.appearance }),
    ...(authoring?.emptyLabel === undefined ? {} : { emptyLabel: authoring.emptyLabel }),
    ...((authoring?.summaryPattern ?? mapAuthoring?.summaryPattern) === undefined
      ? {}
      : { summaryPattern: authoring?.summaryPattern ?? mapAuthoring?.summaryPattern }),
    ...(authoring?.inPlace === undefined ? {} : { inPlace: authoring.inPlace }),
    ...(mapAuthoring?.part === undefined ? {} : { part: mapAuthoring.part })
  }
}

export function resolveArrayAuthoringMeta(
  label: string,
  presentation: ArrayGroupPresentation,
  authoring: NodeArrayAuthoringMeta | undefined,
  mapAuthoring: NodeMapAuthoringMeta | undefined
): ResolvedArrayAuthoringMeta {
  const defaultActions: readonly CollectionAction[] =
    presentation === ARRAY_GROUP_PRESENTATION.SUMMARY ||
    presentation === ARRAY_GROUP_PRESENTATION.FOCUSED
      ? [
          {
            type: 'collection.add',
            label: `Add ${label}`,
            presentation: AUTHORING_ACTION_PRESENTATIONS.button
          },
          {
            type: 'collection.edit',
            label: `Edit ${label}`,
            presentation: AUTHORING_ACTION_PRESENTATIONS.icon
          },
          {
            type: 'collection.duplicate',
            label: `Duplicate ${label}`,
            presentation: AUTHORING_ACTION_PRESENTATIONS.icon
          },
          {
            type: 'collection.remove',
            label: `Remove ${label}`,
            presentation: AUTHORING_ACTION_PRESENTATIONS.icon
          }
        ]
      : [
          {
            type: 'collection.add',
            label: `Add ${label}`,
            presentation: AUTHORING_ACTION_PRESENTATIONS.button
          },
          {
            type: 'collection.remove',
            label: `Remove ${label}`,
            presentation: AUTHORING_ACTION_PRESENTATIONS.icon
          }
        ]
  const collection = authoring?.collection
  const actions = collection?.actions ?? defaultActions
  assertUniqueActionTypes(actions, `${label} collection`)

  return {
    exposure: authoring?.exposure ?? AUTHORING_EXPOSURE.AUTHOR,
    ...(authoring?.appearance === undefined ? {} : { appearance: authoring.appearance }),
    ...(authoring?.ownNode === undefined ? {} : { ownNode: authoring.ownNode }),
    collection: {
      actions,
      ordering: collection?.ordering ?? { mode: 'derived' },
      ...(collection?.itemLabel === undefined ? {} : { itemLabel: collection.itemLabel }),
      ...(collection?.emptyLabel === undefined ? {} : { emptyLabel: collection.emptyLabel }),
      ...(collection?.showHeading === undefined ? {} : { showHeading: collection.showHeading }),
      ...(collection?.join === undefined ? {} : { join: collection.join }),
      ...(collection?.oneEachOf === undefined ? {} : { oneEachOf: collection.oneEachOf }),
      ...(collection?.nameFrom === undefined ? {} : { nameFrom: collection.nameFrom }),
      ...(collection?.rowLayout === undefined ? {} : { rowLayout: collection.rowLayout }),
      ...(collection?.rowExpansion === undefined ? {} : { rowExpansion: collection.rowExpansion }),
      ...((collection?.keyLabelFrom ?? mapAuthoring?.collection?.keyLabelFrom) === undefined
        ? {}
        : { keyLabelFrom: collection?.keyLabelFrom ?? mapAuthoring?.collection?.keyLabelFrom }),
      ...((collection?.rowSummary ?? mapAuthoring?.collection?.rowSummary) === undefined
        ? {}
        : { rowSummary: collection?.rowSummary ?? mapAuthoring?.collection?.rowSummary }),
      ...(mapAuthoring?.summaryPattern === undefined
        ? {}
        : { summaryPattern: mapAuthoring.summaryPattern })
    },
    ...(mapAuthoring?.part === undefined ? {} : { part: mapAuthoring.part })
  }
}

export function assertUniqueActionTypes(
  actions: readonly (CollectionAction | ObjectGroupAction)[],
  context: string
): void {
  const seen = new Set<string>()
  for (const action of actions) {
    if (seen.has(action.type)) {
      throw new Error(`${context} defines duplicate action ${action.type}`)
    }
    seen.add(action.type)
  }
}

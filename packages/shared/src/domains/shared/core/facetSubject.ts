import type { CoreMeta } from '../../core/core.js'
import { SUBJECT_REGISTRY } from '../../subjects/core/subject.js'
import { valuesOf, type EmptyObject } from '#utils'

export type SubjectPayloadByCode = {
  SPELL: { spellIds: string[] }
  EQUIPMENT: { equipmentIds: string[] }
  CREATURE: { creatureIds: string[] }
  VEHICLE: { vehicleIds: string[] }
  SUBCLASS: { subclassIds: string[] }
  RESOURCE: { resourceIds: string[] }

  // If a node subject cannot be selected directly, use EmptyObject
  CHARACTER: EmptyObject
}

export type NodeSubjectCode = keyof SubjectPayloadByCode

/**
 * Which of its subject a facet context can name: none of them where its reader has one at hand (the
 * Character, the Creature), always some where only named ones can be read, or all or some.
 */
export const CONTEXT_SELECTION = {
  CHARACTER: 'NONE',
  CREATURE: 'NONE',
  SUBCLASS: 'NAMED',
  RESOURCE: 'NAMED',
  SPELL: 'ALL_OR_NAMED',
  EQUIPMENT: 'ALL_OR_NAMED',
  VEHICLE: 'ALL_OR_NAMED'
} as const satisfies Record<NodeSubjectCode, 'NONE' | 'NAMED' | 'ALL_OR_NAMED'>

export type NodeSubjectOption<C extends NodeSubjectCode = NodeSubjectCode> = CoreMeta<C>

type NodeSubjectRegistry = { [C in NodeSubjectCode]: NodeSubjectOption<C> }

export const NODE_SUBJECT: NodeSubjectRegistry = {
  SPELL: SUBJECT_REGISTRY.SPELL,
  EQUIPMENT: SUBJECT_REGISTRY.EQUIPMENT,
  CREATURE: SUBJECT_REGISTRY.CREATURE,
  VEHICLE: SUBJECT_REGISTRY.VEHICLE,
  CHARACTER: SUBJECT_REGISTRY.CHARACTER,

  SUBCLASS: {
    code: 'SUBCLASS',
    label: 'Subclass',
    description: 'Narrows to a subclass.'
  },

  RESOURCE: {
    code: 'RESOURCE',
    label: 'Charges',
    description: 'Narrows to charges a class has.'
  }
} as const

export const NODE_SUBJECT_OPTIONS = valuesOf(NODE_SUBJECT)

export type SubjectSelectionPayload<S extends NodeSubjectCode> = SubjectPayloadByCode[S]

/** The related subjects a feat prerequisite can name; no other facet has a related-subject condition. */
export const RELATIONS = {
  CHARACTER: {
    CREATURE: { to: 'CREATURE' },
    VEHICLE: { to: 'VEHICLE' }
  }
} as const satisfies Partial<Record<NodeSubjectCode, Record<string, { to: NodeSubjectCode }>>>

export const RELATION_CODES = Array.from(
  new Set(valuesOf(RELATIONS).flatMap((m) => Object.keys(m)))
) as RelationCode<SubjectWithRelations>[]

type RelationsMap = typeof RELATIONS

/** Subjects that have relations */
export type SubjectWithRelations = keyof RelationsMap

/** Relation codes for a given subject */
export type RelationCode<S extends NodeSubjectCode> = S extends SubjectWithRelations
  ? keyof RelationsMap[S] & string
  : never

export type RelatedSubjectCodes<S extends NodeSubjectCode> = S extends SubjectWithRelations
  ? RelationSpec<S>['to'] & NodeSubjectCode
  : never

/** Correlated { relationCode, to } union for a given subject S */
type RelationSpec<S extends SubjectWithRelations> = {
  [R in keyof RelationsMap[S] & string]: {
    relationCode: R
    to: RelationsMap[S][R] extends { to: infer T } ? T : never
  }
}[keyof RelationsMap[S] & string]

/** Maps (S, R) → child subject, preserving correlation */
export type RelationTargetSubject<
  S extends NodeSubjectCode,
  R extends RelationCode<S>
> = S extends SubjectWithRelations
  ? Extract<RelationSpec<S>, { relationCode: R }>['to'] & NodeSubjectCode
  : never
export function getRelatedSubjectOptions<S extends NodeSubjectCode>(
  subject: S
): readonly NodeSubjectOption<RelatedSubjectCodes<S>>[] {
  const rel: Readonly<Record<string, { readonly to: NodeSubjectCode }>> | undefined =
    RELATIONS[subject as SubjectWithRelations]
  if (!rel) return []

  const codes = Array.from(new Set(valuesOf(rel).map((x) => x.to))) as RelatedSubjectCodes<S>[]
  return codes.map((c) => NODE_SUBJECT[c]) as readonly NodeSubjectOption<RelatedSubjectCodes<S>>[]
}

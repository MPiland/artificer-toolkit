import { buildNodeMap, type NodeMap } from '#utils'
import type {
  ExistsConditionAuthored,
  FacetBodyAuthored,
  FacetContextAuthored,
  SubjectSelectionAuthored
} from '#authored'
import { AUTHORING_CONSTRAINT_OPTIONS, getRelatedSubjectOptions } from '#core'
import type { AllUnionFields } from 'type-fest'
import { WHICH_ONES_OPTIONS } from './facetLogicAuthoring.js'

export type FacetExistMin = AllUnionFields<
  (Pick<ExistsConditionAuthored, 'relationCode'> | Pick<FacetContextAuthored, 'subject'>) &
    SubjectSelectionAuthored
>

/** The related-subject condition of a Character, the only subject that relates to others. */
export function createFacetExistsNodeMap(
  bodyNodeMap: NodeMap<FacetBodyAuthored>
): NodeMap<ExistsConditionAuthored> {
  return buildNodeMap<ExistsConditionAuthored>().define('facetExists', ({ map, nodes }) => {
    const { selectSingle, groupObject } = nodes

    map
      .set(
        'constraint',
        selectSingle(
          ['constraint'],
          'Match',
          {
            kind: 'INLINE_OPTIONS',
            options: AUTHORING_CONSTRAINT_OPTIONS
          },
          { order: 1, requiredIf: true }
        )
      )
      .set(
        'relationCode',
        selectSingle(
          ['relationCode'],
          'Relation',
          { kind: 'INLINE_OPTIONS', options: getRelatedSubjectOptions('CHARACTER') },
          { order: 2, requiredIf: true }
        )
      )
      .set(
        'authoringModeKind',
        selectSingle(
          ['authoringModeKind'],
          'Which ones',
          {
            kind: 'INLINE_OPTIONS',
            options: WHICH_ONES_OPTIONS
          },
          { order: 3 }
        )
      )
      .set(
        'where',
        groupObject(['where'], 'Where', () => bodyNodeMap, { presentation: 'inline' })
      )
  })
}

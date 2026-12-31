import { AUTHORING_ACTION_PRESENTATIONS } from '#utils'
import { PATH_CODE, SAVE_TARGET_PREDICATE_CODES } from '#core'
import {
  createNarrowedFacetConditionNodeMap,
  FACET_SCOPED_NODE_MAP
} from '../../shared/maps/facet.js'
import {
  createFacetContextNodeMap,
  createFacetGroupNodeMap,
  createFacetNodeMap
} from '../../shared/maps/facetChain.js'
import type { FacetNarrowing } from '../../shared/maps/facetNarrowing.js'

/** What a saving throw's result path may restrict: the creature that made the save. */
const SAVE_RESULT_NARROWING: FacetNarrowing = {
  field: 'pathCode',
  values: [PATH_CODE.ON_SAVE_FAIL, PATH_CODE.ON_SAVE_SUCCESS],
  subject: 'CREATURE',
  predicateCodes: SAVE_TARGET_PREDICATE_CODES
}

/**
 * A path's restrictions. A saving throw's result path offers only what a save knows of the creature
 * making it, so no restriction is authored there that the effect contract rejects (RULES-7).
 */
export const PATH_FACET_NODE_MAP = createFacetNodeMap(
  'pathFacet',
  createFacetGroupNodeMap(
    'pathFacetGroup',
    createFacetContextNodeMap(
      'pathFacetContext',
      FACET_SCOPED_NODE_MAP,
      createNarrowedFacetConditionNodeMap('pathFacetCondition', SAVE_RESULT_NARROWING),
      SAVE_RESULT_NARROWING
    )
  )
)

export const PATH_FACET_GROUP = {
  presentation: 'inline',
  authoring: {
    actions: [
      { type: 'collection.add', label: 'Add', presentation: AUTHORING_ACTION_PRESENTATIONS.button }
    ]
  }
} as const

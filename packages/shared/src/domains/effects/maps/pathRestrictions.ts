import type { EffectPathAuthored, FacetAuthored } from '#authored'
import { PATH_CODE, pathFacetPlace } from '#core'
import { AUTHORING_ACTION_PRESENTATIONS, buildNodeMap, valuesOf, type NodeMap } from '#utils'
import { FACET_PLACE_NODE_MAPS } from '../../shared/maps/facet.js'
import { EFFECT_FIELD_SECTIONS } from './effectFieldSections.js'

const pathRestrictions = buildNodeMap<Pick<EffectPathAuthored, 'pathCode' | 'restrictions'>>()

/** A path's restrictions, offering what its path code can read; the other path codes show none. */
export const PATH_RESTRICTIONS_NODE_MAP = pathRestrictions.define(
  'pathRestrictions',
  ({ map, nodes, cond, logic }) => {
    const pathCode = cond.local().field(['pathCode'])
    for (const [nodeId, place] of [
      ['useRestrictions', 'USE_PATH'],
      ['attackRestrictions', 'ATTACK_PATH'],
      ['saveRestrictions', 'SAVE_PATH']
    ] as const)
      map.set(
        nodeId,
        nodes.groupObject(
          ['restrictions'],
          'Restrictions',
          () => FACET_PLACE_NODE_MAPS[place] as NodeMap<FacetAuthored>,
          {
            section: EFFECT_FIELD_SECTIONS.limits,
            presentation: 'inline',
            hiddenBehavior: 'CLEAR',
            showIf: logic.or(
              valuesOf(PATH_CODE)
                .filter((code) => pathFacetPlace(code) === place)
                .map((code) => pathCode.eq(code))
            ),
            authoring: {
              actions: [
                {
                  type: 'collection.add',
                  label: 'Add',
                  presentation: AUTHORING_ACTION_PRESENTATIONS.button
                }
              ]
            }
          }
        )
      )
  }
)

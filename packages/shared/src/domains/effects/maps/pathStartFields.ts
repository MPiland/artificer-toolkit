import type { EffectPathAuthored } from '#authored'
import {
  PATH_GROUP_TYPE_OPTIONS,
  PATH_ORIGIN_KIND_OPTIONS,
  PATH_SELECTION_KIND_OPTIONS
} from '#core'
import { buildNodeMap, SYSTEM_FIELD_AUTHORING, type NodeMap } from '#utils'
import { inlineOptions } from './inlineOptions.js'

const pathStart = buildNodeMap<EffectPathAuthored>()

/** How a path is grouped, selected and where it starts, the same for every path editor. */
export const PATH_START_NODE_MAP: NodeMap<EffectPathAuthored> = pathStart.define(
  'pathStart',
  ({ map, nodes }) => {
    const { selectSingle } = nodes

    map
      .set(
        'groupType',
        selectSingle(['groupType'], 'Outcome Group', inlineOptions(PATH_GROUP_TYPE_OPTIONS), {
          ...SYSTEM_FIELD_AUTHORING,
          requiredIf: true
        })
      )
      .set(
        'selectionKind',
        selectSingle(
          ['selectionKind'],
          'Selection Model',
          inlineOptions(PATH_SELECTION_KIND_OPTIONS),
          { requiredIf: true }
        )
      )
      .set(
        'originKind',
        selectSingle(
          ['originKind'],
          'Starts From',
          inlineOptions(PATH_ORIGIN_KIND_OPTIONS),
          SYSTEM_FIELD_AUTHORING
        )
      )
  }
)

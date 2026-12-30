import type { PathChosenItemAuthored } from '#authored'
import { EQUIPMENT_CATEGORY_OPTIONS, EQUIPMENT_PROPERTY_OPTIONS } from '#core'
import { buildNodeMap, type NodeMap } from '#utils'
import { inlineOptions } from './inlineOptions.js'

const pathChosenItem = buildNodeMap<PathChosenItemAuthored>()

export const PATH_CHOSEN_ITEM_NODE_MAP: NodeMap<PathChosenItemAuthored> = pathChosenItem.define(
  'pathChosenItem',
  ({ map, nodes, data }) => {
    const { selectSingle, selectMulti } = nodes
    const { table } = data

    map
      .set(
        'category',
        selectSingle(['category'], 'Category', inlineOptions(EQUIPMENT_CATEGORY_OPTIONS))
      )
      .set(
        'requiredProperties',
        selectMulti(
          ['requiredProperties'],
          'Required Properties',
          inlineOptions(EQUIPMENT_PROPERTY_OPTIONS)
        )
      )
      .set(
        'excludedProperties',
        selectMulti(
          ['excludedProperties'],
          'Excluded Properties',
          inlineOptions(EQUIPMENT_PROPERTY_OPTIONS)
        )
      )
      .set(
        'equipmentIds',
        selectMulti(['equipmentIds'], 'Equipment', {
          kind: 'DATA',
          relationship: table('equipment', { selectColumns: ['id', 'label'] })
        })
      )
  }
)

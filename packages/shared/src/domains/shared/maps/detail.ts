import type { DetailAuthored } from '#authored'
import { buildNodeMap } from '#utils'
import { SYSTEM_FIELD_AUTHORING } from '../../../utils/authoringSchema.js'

const detailNode = buildNodeMap<DetailAuthored>()

export const DETAIL_NODE_MAP = detailNode.define('authoredDetail', ({ map, nodes }) => {
  const { text, richText, number } = nodes

  map
    .set('id', text(['id'], 'ID', SYSTEM_FIELD_AUTHORING))
    .set('label', text(['label'], 'Label'))
    .set('description', richText(['description'], 'Description'))
    .set('order', number(['order'], 'Order', SYSTEM_FIELD_AUTHORING))
})

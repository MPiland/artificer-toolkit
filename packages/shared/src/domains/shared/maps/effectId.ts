import { buildNodeMap } from '#utils'
import type { NodeDocumentObjectsSource } from '../../../utils/nodeDefinition.js'

/**
 * The effects of the record being authored and of its parent class, by their owner's name. A
 * reference to an effect of any other record is kept as authored.
 */
export const EFFECT_SELECT_SOURCE: NodeDocumentObjectsSource = {
  kind: 'DOCUMENT_OBJECTS',
  key: 'effects',
  parent: { idPath: ['parentClassId'], documentTable: 'classes' },
  preserveUnknownOptions: true
}

/** One row of an authored list of effect ids. */
export const EFFECT_ID_NODE_MAP = buildNodeMap<{ value: string }>().define(
  'effectId',
  ({ map, nodes }) => {
    map.set('value', nodes.selectSingle(['value'], 'Effect', EFFECT_SELECT_SOURCE))
  }
)

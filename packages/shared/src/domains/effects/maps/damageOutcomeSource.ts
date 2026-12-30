import { EFFECT_KIND } from '#core'
import type { NodeLocalCollectionSource } from '../../../utils/nodeDefinition.js'
import type { OutcomeNodeMapApi } from './path.js'

/** The damage outcomes of the result block `up` levels above, offered by their damage type. */
export function damageOutcomeSource(
  { table }: OutcomeNodeMapApi['data'],
  up: number
): NodeLocalCollectionSource {
  return {
    kind: 'LOCAL_COLLECTION',
    up,
    rootCollectionPath: ['outcomes'],
    valuePath: ['id'],
    labelPath: ['damageTypeId'],
    labelSource: {
      kind: 'DATA',
      relationship: table('damage_types', { selectColumns: ['id', 'label', 'description'] })
    },
    where: { path: ['effectKind'], equals: EFFECT_KIND.DAMAGE },
    unnamedLabel: 'Damage',
    preserveUnknownOptions: true
  }
}

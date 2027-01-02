import type {
  DegradeEquipmentDestroyWhenAuthored,
  HitPointMaximumReductionAuthored,
  ScalarReductionAuthored
} from '#authored'
import { buildNodeMap } from '#utils'
import { damageOutcomeSource } from './damageOutcomeSource.js'
const hitPointMaximumReductionAmountSource =
  buildNodeMap<HitPointMaximumReductionAuthored['amountSource']>()
const degradeEquipmentDestroyWhen = buildNodeMap<DegradeEquipmentDestroyWhenAuthored>()
const scalarReductionAmount = buildNodeMap<ScalarReductionAuthored['amount']>()

export const HIT_POINT_MAXIMUM_REDUCTION_AMOUNT_SOURCE_NODE_MAP =
  hitPointMaximumReductionAmountSource.define(
    'hitPointMaximumReductionAmountSource',
    ({ map, nodes, data }) => {
      const { selectSingle } = nodes
      map
        .set(
          'kind',
          selectSingle(
            ['kind'],
            'Amount Source',
            {
              kind: 'INLINE_OPTIONS',
              options: [{ code: 'DAMAGE_TAKEN', label: 'Damage Taken' }]
            },
            { requiredIf: true }
          )
        )
        .set(
          'damageOutcomeId',
          selectSingle(['damageOutcomeId'], 'Damage Outcome', damageOutcomeSource(data, 2), {
            requiredIf: true
          })
        )
    }
  )

export const DEGRADE_EQUIPMENT_DESTROY_WHEN_NODE_MAP = degradeEquipmentDestroyWhen.define(
  'degradeEquipmentDestroyWhen',
  ({ map, nodes }) => {
    const { number, selectSingle } = nodes
    map
      .set(
        'kind',
        selectSingle(
          ['kind'],
          'Destroyed When',
          {
            kind: 'INLINE_OPTIONS',
            options: [
              { code: 'ARMOR_CLASS_OFFERED_AT_MOST', label: 'Armor Class offered is at most' },
              { code: 'PENALTY_REACHES', label: 'Penalty reaches' }
            ]
          },
          { requiredIf: true }
        )
      )
      .set('value', number(['value'], 'Value', { constraints: { minimum: 0 }, requiredIf: true }))
  }
)

export const SCALAR_REDUCTION_AMOUNT_NODE_MAP = scalarReductionAmount.define(
  'scalarReductionAmount',
  ({ map, nodes }) => {
    const { text, selectSingle } = nodes
    map
      .set(
        'kind',
        selectSingle(
          ['kind'],
          'Amount Kind',
          {
            kind: 'INLINE_OPTIONS',
            options: [{ code: 'DICE', label: 'Dice' }]
          },
          { requiredIf: true }
        )
      )
      .set(
        'diceConfig',
        text(['diceConfig'], 'Dice', { constraints: { format: 'DICE' }, requiredIf: true })
      )
  }
)

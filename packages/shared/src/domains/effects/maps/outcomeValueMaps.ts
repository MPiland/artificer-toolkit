import type {
  DegradeEquipmentDestroyWhenAuthored,
  HitPointMaximumReductionAuthored,
  ScalarReductionAuthored,
  TelepathicLinkAbilityFloorAuthored
} from '#authored'
import { buildNodeMap } from '#utils'
import { damageOutcomeSource } from './damageOutcomeSource.js'
const hitPointMaximumReductionAmountSource =
  buildNodeMap<HitPointMaximumReductionAuthored['amountSource']>()
const degradeEquipmentDestroyWhen = buildNodeMap<DegradeEquipmentDestroyWhenAuthored>()
const scalarReductionAmount = buildNodeMap<ScalarReductionAuthored['amount']>()
const telepathicLinkAbilityFloor = buildNodeMap<TelepathicLinkAbilityFloorAuthored>()

/** The columns a select drawn from a System code list shows. */
const CODE_COLUMNS = ['id', 'label', 'description'] as const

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

export const TELEPATHIC_LINK_ABILITY_FLOOR_NODE_MAP = telepathicLinkAbilityFloor.define(
  'telepathicLinkAbilityFloor',
  ({ map, nodes, data }) => {
    const { number, selectSingle } = nodes

    map
      .set(
        'ability',
        selectSingle(
          ['ability'],
          'Ability',
          { kind: 'DATA', relationship: data.table('abilities', { selectColumns: CODE_COLUMNS }) },
          { requiredIf: true }
        )
      )
      .set(
        'score',
        number(['score'], 'At or Below', { constraints: { minimum: 0 }, requiredIf: true })
      )
  }
)
